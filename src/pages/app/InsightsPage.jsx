import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import { Link, useSearchParams } from 'react-router-dom';
import {
  BsBarChart,
  BsBook,
  BsChevronLeft,
  BsChevronRight,
  BsCloudArrowUp,
  BsController,
  BsGrid1X2,
} from 'react-icons/bs';
import { DiaryShell, useDiaryToast } from '../../components/diary/DiaryShell';
import { ChronicleLedger } from '../../components/chronicle/ChronicleLedger';
import { InkRhythmChart } from '../../components/chronicle/InkRhythmChart';
import { BookSpineRatingShelf } from '../../components/chronicle/BookSpineRatingShelf';
import { LibraryCatalogIndex } from '../../components/chronicle/LibraryCatalogIndex';
import { MonthBooksShelf } from '../../components/chronicle/MonthBooksShelf';
import { AlmanacRewindCard } from '../../components/chronicle/AlmanacRewindCard';
import { CompactGoalsStrip } from '../../components/chronicle/CompactGoalsStrip';
import { CalendarCoverStamp } from '../../components/calendar/CalendarCoverStamp';
import { getBookSpineStyle } from '../../components/library/bookSpinePalette';
import { useAuth } from '../../context/AuthContext';
import { useBookmoryHistory } from '../../hooks/useBookmoryHistory';
import { useDiarySessions } from '../../hooks/useDiarySessions';
import { useReadingGoals } from '../../hooks/useReadingGoals';
import { recordClientError } from '../../lib/errorTelemetry';
import {
  watchPublicBooks,
  watchPublicGames,
  watchJournalEntries,
  getAllSessions,
  getCachedPrivateBooks,
  getCachedPrivateGames,
  getCachedJournalEntries,
} from '../../lib/db';
import {
  DEFAULT_TIMEZONE,
  formatDurationMinutes,
  getCurrentLocalDateKey,
  toLocalDateKey,
} from '../../domain/dates';
import {
  filterSessionsByTimeRange,
  calculateBookInsights,
  calculateGameInsights,
} from '../../domain/selectors/insightsSelectors';
import {
  buildAllTimeChronicle,
  buildAnnualChronicle,
  buildMonthlyChronicle,
} from '../../domain/selectors/chronicleSelectors';

const AdvancedInsights = lazy(() => import('../../components/diary/AdvancedInsights'));

const VALID_PERIODS = ['month', 'year', 'all', 'patterns'];
const VALID_SCOPES = ['combined', 'books', 'games'];
const MONTH_KEY_PATTERN = /^\d{4}-\d{2}$/;

function parseChronicleParams(params, fallbackMonth, fallbackYear) {
  const rawPeriod = params.get('period');
  const period = VALID_PERIODS.includes(rawPeriod) ? rawPeriod : 'month';

  const rawScope = params.get('scope');
  const scope = VALID_SCOPES.includes(rawScope) ? rawScope : 'combined';

  const rawMonth = params.get('month');
  const monthKey = rawMonth && MONTH_KEY_PATTERN.test(rawMonth) ? rawMonth : fallbackMonth;

  const rawYear = Number(params.get('year'));
  const selectedYear =
    Number.isInteger(rawYear) && rawYear >= 1900 && rawYear <= fallbackYear + 1
      ? rawYear
      : fallbackYear;

  return { period, scope, monthKey, selectedYear };
}

function shiftMonthKey(monthKey, deltaMonths) {
  const year = Number(monthKey.slice(0, 4));
  const monthIdx = Number(monthKey.slice(5, 7)) - 1;
  const d = new Date(Date.UTC(year, monthIdx + deltaMonths, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatShortDate(dateKey) {
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return '';
  const dt = new Date(`${dateKey}T12:00:00`);
  if (Number.isNaN(dt.getTime())) return dateKey;
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatDateSpan(startKey, endKey) {
  const s = formatShortDate(startKey);
  const e = formatShortDate(endKey);
  if (s && e && s !== e) return `${s} to ${e}`;
  return e || s || '';
}

function formatSignedDurationDelta(deltaMinutes, prevLabel) {
  const rounded = Math.round(Number(deltaMinutes) || 0);
  if (rounded === 0) return `Same as ${prevLabel}`;
  const sign = rounded > 0 ? '+' : '-';
  return `${sign}${formatDurationMinutes(Math.abs(rounded))} vs ${prevLabel}`;
}

export default function InsightsPage({ darkMode, setDarkMode }) {
  const { user } = useAuth();
  const notify = useDiaryToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const { aggregates, error: historyError } = useBookmoryHistory();
  const {
    goals,
    saving: savingGoals,
    error: goalsError,
    updateGoals,
    togglePlannedBook,
  } = useReadingGoals(user?.uid);

  const [books, setBooks] = useState(() => (user?.uid ? getCachedPrivateBooks(user.uid) : null) || []);
  const [games, setGames] = useState(() => (user?.uid ? getCachedPrivateGames(user.uid) : null) || []);
  const [journal, setJournal] = useState(() => (user?.uid ? getCachedJournalEntries(user.uid) : null) || []);
  const [legacySessions, setLegacySessions] = useState([]);

  const { sessions: canonicalSessions, metadata: sessionMetadata, error: sessionError } = useDiarySessions();

  const todayKey = useMemo(() => getCurrentLocalDateKey(DEFAULT_TIMEZONE), []);
  const currentMonthKey = todayKey.slice(0, 7);
  const currentYear = Number(todayKey.slice(0, 4));

  // Derive Chronicle URL state cleanly with safe fallbacks
  const { period, scope, monthKey, selectedYear } = parseChronicleParams(
    searchParams,
    currentMonthKey,
    currentYear,
  );

  // Chart metric toggles per period
  const [monthMetric, setMonthMetric] = useState('pages'); // 'pages' | 'time'
  const [yearMetric, setYearMetric] = useState('books'); // 'books' | 'time'
  const [allTimeMetric, setAllTimeMetric] = useState('books'); // 'books' | 'hours'

  // Patterns custom filter controls
  const [patternsRange, setPatternsRange] = useState('all'); // 'month' | 'year' | 'all' | 'custom'
  const [customRange, setCustomRange] = useState({ from: '', to: '' });

  const updateQuery = (updates) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        Object.entries(updates).forEach(([key, val]) => {
          if (val === null || val === undefined || val === '') next.delete(key);
          else next.set(key, String(val));
        });
        return next;
      },
      { replace: true },
    );
  };

  const setPeriod = (nextPeriod) => {
    const patch = { period: nextPeriod };
    if (nextPeriod === 'month') patch.month = monthKey;
    if (nextPeriod === 'year') patch.year = selectedYear;
    updateQuery(patch);
  };

  const setScope = (nextScope) => {
    updateQuery({ scope: nextScope });
  };

  const setMonthKey = (nextMonth) => {
    updateQuery({ period: 'month', month: nextMonth });
  };

  const setSelectedYear = (nextYear) => {
    updateQuery({ period: 'year', year: nextYear });
  };

  useEffect(() => {
    if (!user) return undefined;
    const unsubBooks = watchPublicBooks(user.uid, setBooks);
    const unsubGames = watchPublicGames(user.uid, setGames);
    const unsubJournal = watchJournalEntries(user.uid, setJournal);

    return () => {
      unsubBooks();
      unsubGames();
      unsubJournal();
    };
  }, [user]);

  useEffect(() => {
    if (!user) return undefined;
    let active = true;

    (async () => {
      try {
        const all = await getAllSessions(user.uid, { legacyOnly: true });
        if (active) setLegacySessions(Array.isArray(all) ? all : []);
      } catch (err) {
        recordClientError('InsightsPage.loadLegacySessions', err);
      }
    })();

    return () => {
      active = false;
    };
  }, [user]);

  const sessions = useMemo(() => {
    const sessionMap = new Map();
    (legacySessions || []).forEach((s) => {
      if (s && s.id) sessionMap.set(String(s.id), s);
    });
    (canonicalSessions || []).forEach((s) => {
      if (s && s.id) sessionMap.set(String(s.id), s);
    });
    return Array.from(sessionMap.values());
  }, [legacySessions, canonicalSessions]);

  // Domain insight selectors kept aligned with canonical provenance & baselineHours transparency
  const insightTimeRange = period === 'patterns' ? patternsRange : period;
  const filteredSessions = useMemo(
    () => filterSessionsByTimeRange(sessions, insightTimeRange, DEFAULT_TIMEZONE, customRange),
    [sessions, insightTimeRange, customRange],
  );

  const bookMetrics = useMemo(
    () => calculateBookInsights(books, sessions, insightTimeRange, DEFAULT_TIMEZONE, customRange, filteredSessions),
    [books, sessions, insightTimeRange, customRange, filteredSessions],
  );

  const gameMetrics = useMemo(
    () => calculateGameInsights(games, sessions, insightTimeRange, DEFAULT_TIMEZONE, customRange, filteredSessions),
    [games, sessions, insightTimeRange, customRange, filteredSessions],
  );

  const latestSessionDateKey = useMemo(() => {
    let latest = null;
    for (const s of filteredSessions) {
      const key = toLocalDateKey(s?.startedAt || s?.date, DEFAULT_TIMEZONE);
      if (key && (!latest || key > latest)) latest = key;
    }
    return latest;
  }, [filteredSessions]);

  // Unified Chronicle View Models
  const monthly = useMemo(
    () =>
      buildMonthlyChronicle({
        books,
        games,
        sessions,
        goals,
        monthKey,
        scope,
        timezone: DEFAULT_TIMEZONE,
        todayKey,
      }),
    [books, games, sessions, goals, monthKey, scope, todayKey],
  );

  const annual = useMemo(
    () =>
      buildAnnualChronicle({
        books,
        games,
        sessions,
        historicalAggregates: aggregates,
        goals,
        year: selectedYear,
        scope,
        timezone: DEFAULT_TIMEZONE,
        todayKey,
      }),
    [books, games, sessions, aggregates, goals, selectedYear, scope, todayKey],
  );

  const currentYearAnnual = useMemo(
    () =>
      selectedYear === currentYear
        ? annual
        : buildAnnualChronicle({
            books,
            games,
            sessions,
            historicalAggregates: aggregates,
            goals,
            year: currentYear,
            scope,
            timezone: DEFAULT_TIMEZONE,
            todayKey,
          }),
    [selectedYear, currentYear, annual, books, games, sessions, aggregates, goals, scope, todayKey],
  );

  const allTime = useMemo(
    () =>
      buildAllTimeChronicle({
        books,
        games,
        sessions,
        historicalAggregates: aggregates,
        journalEntries: journal,
        scope,
        timezone: DEFAULT_TIMEZONE,
        todayKey,
      }),
    [books, games, sessions, aggregates, journal, scope, todayKey],
  );

  const handleTogglePlannedBook = async (targetMonthKey, bookId) => {
    try {
      await togglePlannedBook(targetMonthKey, bookId);
    } catch (err) {
      recordClientError('InsightsPage.togglePlannedBook', err);
      notify(`Could not update planned books: ${err?.message || 'Try again.'}`);
    }
  };

  // Monthly chart points & streak brackets
  const effectiveMonthMetric = scope === 'games' ? 'time' : monthMetric;
  const monthChartPoints = useMemo(() => {
    const shortMonth = monthly.monthLabel.slice(0, 3);
    return monthly.dailySeries.map((row) => {
      const value = effectiveMonthMetric === 'pages' ? row.pages : row.totalMinutes;
      const readout =
        scope === 'games'
          ? `${shortMonth} ${row.day} · ${formatDurationMinutes(row.gamingMinutes)} gaming`
          : scope === 'books'
            ? `${shortMonth} ${row.day} · ${row.pages} pages · ${formatDurationMinutes(row.readingMinutes)}`
            : `${shortMonth} ${row.day} · ${row.pages} pages · ${formatDurationMinutes(row.totalMinutes)}`;
      return {
        key: row.dateKey,
        shortLabel: String(row.day),
        value,
        readout,
        ariaLabel: readout,
      };
    });
  }, [monthly, effectiveMonthMetric, scope]);

  const monthStreakBrackets = useMemo(
    () =>
      monthly.streakBrackets.map((br) => ({
        startIndex: br.startDay - 1,
        endIndex: br.endDay - 1,
        length: br.length,
      })),
    [monthly.streakBrackets],
  );

  // Annual Jan-Dec chart points
  const annualChartPoints = useMemo(() => {
    return annual.months.map((m) => {
      const titlesFinished =
        scope === 'games'
          ? m.gamesFinished
          : scope === 'books'
            ? m.booksFinished
            : m.booksFinished + m.gamesFinished;
      const value = yearMetric === 'time' ? m.totalMinutes : titlesFinished;
      const titleLabel =
        scope === 'games'
          ? `${m.gamesFinished} ${m.gamesFinished === 1 ? 'game' : 'games'}`
          : scope === 'books'
            ? `${m.booksFinished} ${m.booksFinished === 1 ? 'book' : 'books'}`
            : `${m.booksFinished} books · ${m.gamesFinished} games`;
      const readout = `${m.label} ${annual.year} · ${titleLabel} · ${formatDurationMinutes(m.totalMinutes)}`;
      return {
        key: m.monthKey,
        shortLabel: m.label,
        value,
        readout,
        ariaLabel: readout,
      };
    });
  }, [annual, yearMetric, scope]);

  // All-Time by-year chart points
  const allTimeChartPoints = useMemo(() => {
    return allTime.booksByYear.map((row) => {
      const titlesFinished =
        scope === 'games'
          ? row.gamesFinished
          : scope === 'books'
            ? row.booksFinished
            : row.booksFinished + row.gamesFinished;
      const hours = Math.round((row.minutes / 60) * 10) / 10;
      const value = allTimeMetric === 'hours' ? hours : titlesFinished;
      const titlePart =
        scope === 'games'
          ? `${row.gamesFinished} games`
          : scope === 'books'
            ? `${row.booksFinished} books`
            : `${row.booksFinished} books · ${row.gamesFinished} games`;
      const readout = `${row.year} · ${titlePart} · ${hours}h tracked`;
      return {
        key: String(row.year),
        shortLabel: String(row.year),
        value,
        readout,
        ariaLabel: readout,
      };
    });
  }, [allTime.booksByYear, allTimeMetric, scope]);

  // Top-rated finished items for the Almanac Rewind Card
  const yearTopRatedItems = useMemo(() => {
    const items = [];
    for (const group of annual.finishedByMonth) {
      for (const entry of group.items) {
        items.push(entry);
      }
    }
    return items
      .sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0) || (b.finishedOn || '').localeCompare(a.finishedOn || ''))
      .slice(0, 5);
  }, [annual.finishedByMonth]);

  // Month Ledger copy
  const monthLeadValue =
    scope === 'games'
      ? formatDurationMinutes(monthly.summary.gamingMinutes)
      : scope === 'books'
        ? formatDurationMinutes(monthly.summary.readingMinutes)
        : formatDurationMinutes(monthly.summary.totalMinutes);

  const monthLeadUnit =
    scope === 'games' ? 'played' : scope === 'books' ? 'read' : 'logged';

  const monthSubNote =
    scope === 'games'
      ? `${monthly.summary.sessionCount} gaming ${monthly.summary.sessionCount === 1 ? 'session' : 'sessions'} · ${monthly.summary.finishedGamesCount} finished`
      : scope === 'books'
        ? `${monthly.summary.totalPages.toLocaleString()} pages across ${monthly.summary.sessionCount} ${monthly.summary.sessionCount === 1 ? 'session' : 'sessions'}`
        : `${formatDurationMinutes(monthly.summary.readingMinutes)} reading (${monthly.summary.totalPages.toLocaleString()}p) · ${formatDurationMinutes(monthly.summary.gamingMinutes)} gaming`;

  const monthElapsed = monthly.summary.elapsedDays || monthly.summary.daysInMonth;
  const monthStreakHeadline =
    monthKey === currentMonthKey && monthly.summary.currentStreak > 0
      ? `${monthly.summary.currentStreak}d live`
      : `${monthly.summary.bestStreak.length}d best`;
  const monthStreakDetail =
    monthly.summary.bestStreak.length > 0
      ? formatDateSpan(monthly.summary.bestStreak.start, monthly.summary.bestStreak.end)
      : 'No streak yet';

  // Year Ledger copy
  const yearLeadValue =
    scope === 'games'
      ? String(annual.summary.gamesFinished)
      : scope === 'books'
        ? String(annual.summary.booksFinished)
        : String(annual.summary.booksFinished + annual.summary.gamesFinished);
  const yearLeadUnit =
    scope === 'games'
      ? annual.summary.gamesFinished === 1
        ? 'game finished'
        : 'games finished'
      : scope === 'books'
        ? annual.summary.booksFinished === 1
          ? 'book finished'
          : 'books finished'
        : 'titles finished';
  const yearDeltaLabel =
    scope === 'games'
      ? annual.summary.bestTimeMonth
        ? `Peak month: ${annual.summary.bestTimeMonth.label}`
        : `${annual.summary.activeDays} active days`
      : annual.summary.bestBooksMonth
        ? `${annual.summary.avgBooksPerMonth}/mo avg · Best: ${annual.summary.bestBooksMonth.label}`
        : `${annual.summary.avgBooksPerMonth} books/mo avg`;

  // All-Time Ledger copy (strictly reconciled, never double-counted, never mixing pages + hours)
  const verifiedGameHours = Math.round((allTime.totals.verifiedGameMinutes / 60) * 10) / 10;
  const baselineHoursTotal = allTime.totals.baselineGameHours;
  const totalGameHours = Math.round((verifiedGameHours + baselineHoursTotal) * 10) / 10;
  const trackedReadingHours = Math.round((allTime.totals.trackedReadingMinutes / 60) * 10) / 10;
  const historicalReadingHours = Math.round((allTime.totals.historicalReadingMinutes / 60) * 10) / 10;
  const totalKnownReadingHours = Math.round((allTime.totals.totalKnownReadingMinutes / 60) * 10) / 10;

  const allTimeFootnote =
    scope === 'games'
      ? `Includes ${verifiedGameHours}h from verified timer sessions plus ${baselineHoursTotal}h manual baseline hours (baselineHours / hoursPlayed: ${gameMetrics.baselineHours}h in library).`
      : scope === 'books'
        ? `Reading time combines ${trackedReadingHours}h tracked sessions with ${historicalReadingHours}h reconciled Bookmory historical logs (no double-counting). Library average rating: ${bookMetrics.avgRating}.`
        : `Reading combines ${trackedReadingHours}h tracked + ${historicalReadingHours}h reconciled Bookmory history; gaming separates ${verifiedGameHours}h verified sessions + ${baselineHoursTotal}h baselineHours (${gameMetrics.baselineHours}h). Pages and game hours are never combined.`;

  const monthStepperDisabledNext = monthKey >= currentMonthKey;
  const yearStepperDisabledNext = selectedYear >= currentYear;

  return (
    <DiaryShell title="Reading Chronicle" darkMode={darkMode} setDarkMode={setDarkMode}>
      {/* Page Header */}
      <div className="mb-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h1 className="diary-font-head text-3xl font-semibold flex items-center gap-2">
              <BsBarChart className="w-5 h-5" style={{ color: 'var(--t-accent)' }} aria-hidden="true" />
              Reading Chronicle
            </h1>
            <p className="text-xs mt-1" style={{ color: 'var(--t-muted)' }}>
              {period === 'all' && allTime.readingSinceYear
                ? `${scope === 'games' ? 'Tracking' : 'Reading'} since ${allTime.readingSinceYear} · Verified activity and reconciled history`
                : latestSessionDateKey
                  ? `Editorial ledger of your reading and gaming · Latest entry ${formatShortDate(latestSessionDateKey)}`
                  : 'Editorial ledger of your reading pace, playtime records, and library shelves.'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {sessionError ? (
              <span role="alert" className="text-xs font-semibold" style={{ color: 'var(--t-danger)' }}>
                Sessions unavailable: {sessionError.code || sessionError.message}
              </span>
            ) : sessionMetadata?.hasPendingWrites ? (
              <span className="text-xs font-semibold" style={{ color: 'var(--t-accent)' }} role="status">
                <BsCloudArrowUp className="inline-block mr-1" aria-hidden="true" />
                Unsynced changes
              </span>
            ) : null}
            {historyError && (
              <span role="alert" className="text-xs font-semibold" style={{ color: 'var(--t-muted)' }}>
                History sync notice
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Period Tabs: Month | Year | All-Time | Patterns */}
      <div
        className="inline-flex flex-wrap rounded-full p-1 mb-3"
        style={{ background: 'var(--t-surface)', border: 'var(--t-line)' }}
        role="tablist"
        aria-label="Chronicle time period"
      >
        {[
          { id: 'month', label: 'Month' },
          { id: 'year', label: 'Year' },
          { id: 'all', label: 'All-Time' },
          { id: 'patterns', label: 'Patterns' },
        ].map((opt) => {
          const active = period === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setPeriod(opt.id)}
              className="diary-press px-3.5 sm:px-4 min-h-[42px] rounded-full text-xs font-bold transition-colors"
              style={{
                background: active ? 'var(--t-accent)' : 'transparent',
                color: active ? 'var(--t-on-accent)' : 'var(--t-ink)',
              }}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Period Stepper directly below when in Month or Year */}
      {period === 'month' && (
        <div className="mb-4 flex items-center justify-between gap-2">
          <div
            className="inline-flex items-center gap-1 rounded-full px-1 py-1"
            style={{ background: 'var(--t-surface)', border: 'var(--t-line)' }}
          >
            <button
              type="button"
              onClick={() => setMonthKey(shiftMonthKey(monthKey, -1))}
              aria-label="Previous month"
              className="diary-press w-9 h-9 rounded-full inline-flex items-center justify-center"
              style={{ color: 'var(--t-ink)' }}
            >
              <BsChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <span className="diary-font-head text-sm sm:text-base font-semibold px-2.5 min-w-[132px] text-center">
              {monthly.monthLabel}
            </span>
            <button
              type="button"
              disabled={monthStepperDisabledNext}
              onClick={() => setMonthKey(shiftMonthKey(monthKey, 1))}
              aria-label="Next month"
              className="diary-press w-9 h-9 rounded-full inline-flex items-center justify-center disabled:opacity-35"
              style={{ color: 'var(--t-ink)' }}
            >
              <BsChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {monthKey !== currentMonthKey && (
            <button
              type="button"
              onClick={() => setMonthKey(currentMonthKey)}
              className="diary-press text-xs font-bold px-3 min-h-[36px] rounded-full"
              style={{
                background: 'var(--t-chip-bg)',
                color: 'var(--t-accent)',
                border: '1px solid var(--t-line-color)',
              }}
            >
              This month
            </button>
          )}
        </div>
      )}

      {period === 'year' && (
        <div className="mb-4 flex items-center justify-between gap-2">
          <div
            className="inline-flex items-center gap-1 rounded-full px-1 py-1"
            style={{ background: 'var(--t-surface)', border: 'var(--t-line)' }}
          >
            <button
              type="button"
              onClick={() => setSelectedYear(selectedYear - 1)}
              aria-label={`Previous year ${selectedYear - 1}`}
              className="diary-press w-9 h-9 rounded-full inline-flex items-center justify-center"
              style={{ color: 'var(--t-ink)' }}
            >
              <BsChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <span className="diary-font-head diary-tabular text-sm sm:text-base font-semibold px-3 min-w-[80px] text-center">
              {selectedYear}
            </span>
            <button
              type="button"
              disabled={yearStepperDisabledNext}
              onClick={() => setSelectedYear(selectedYear + 1)}
              aria-label={`Next year ${selectedYear + 1}`}
              className="diary-press w-9 h-9 rounded-full inline-flex items-center justify-center disabled:opacity-35"
              style={{ color: 'var(--t-ink)' }}
            >
              <BsChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {selectedYear !== currentYear && (
            <button
              type="button"
              onClick={() => setSelectedYear(currentYear)}
              className="diary-press text-xs font-bold px-3 min-h-[36px] rounded-full"
              style={{
                background: 'var(--t-chip-bg)',
                color: 'var(--t-accent)',
                border: '1px solid var(--t-line-color)',
              }}
            >
              {currentYear}
            </button>
          )}
        </div>
      )}

      {/* Media Scope Underline Tabs: Combined | Books | Games */}
      <div
        className="flex overflow-x-auto mb-5 gap-5"
        role="tablist"
        aria-label="Media scope"
        style={{ borderBottom: '1px solid var(--t-line-color)', scrollbarWidth: 'none' }}
      >
        {[
          { id: 'combined', label: 'Combined', Icon: BsGrid1X2 },
          { id: 'books', label: 'Books', Icon: BsBook },
          { id: 'games', label: 'Games', Icon: BsController },
        ].map((item) => {
          const SegIcon = item.Icon;
          const active = scope === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setScope(item.id)}
              className="pb-3 px-1 min-h-[44px] text-sm font-bold flex items-center gap-2 shrink-0 transition-colors"
              style={{
                borderBottom: active ? '2.5px solid var(--t-accent)' : '2.5px solid transparent',
                color: active ? 'var(--t-ink)' : 'var(--t-muted)',
              }}
            >
              <SegIcon className="w-4 h-4" aria-hidden="true" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* ==================== MONTH VIEW ==================== */}
      {period === 'month' && (
        <div className="space-y-4">
          <ChronicleLedger
            eyebrow={`${monthly.monthLabel} ledger`}
            leadValue={monthLeadValue}
            leadUnit={monthLeadUnit}
            deltaLabel={formatSignedDurationDelta(monthly.deltas.minutesDelta, monthly.deltas.prevLabel)}
            deltaPositive={monthly.deltas.minutesDelta > 0}
            subNote={monthSubNote}
            columns={[
              {
                label: scope === 'books' ? 'Reading days' : 'Active days',
                value: `${monthly.summary.activeDays} / ${monthElapsed}`,
                detail: `${monthly.summary.daysInMonth}d month`,
                progressRatio: monthElapsed > 0 ? monthly.summary.activeDays / monthElapsed : 0,
              },
              scope === 'games'
                ? {
                    label: 'Daily pace',
                    value: formatDurationMinutes(monthly.summary.dailyAvgMinutes),
                    detail: `${monthly.summary.sessionCount} sessions`,
                  }
                : {
                    label: 'Pages & pace',
                    value: `${monthly.summary.totalPages.toLocaleString()}p`,
                    detail: `${monthly.summary.dailyAvgPages}p / day`,
                  },
              {
                label: 'Streak',
                value: monthStreakHeadline,
                detail: monthStreakDetail,
              },
            ]}
          />

          <CompactGoalsStrip
            period="month"
            scope={scope}
            goals={goals}
            progress={{
              monthlyBooks: monthly.summary.finishedBooksCount,
              dailyMinutes: monthly.summary.dailyAvgMinutes,
              weeklyMinutes: monthly.summary.dailyAvgMinutes * 7,
            }}
            onUpdateGoals={updateGoals}
            saving={savingGoals}
            error={goalsError}
          />

          <InkRhythmChart
            title="Daily rhythm"
            subtitle={`Every logged day in ${monthly.monthLabel} with connected streak brackets`}
            modes={
              scope === 'games'
                ? [{ id: 'time', label: 'Time' }]
                : [
                    { id: 'pages', label: 'Pages' },
                    { id: 'time', label: 'Time' },
                  ]
            }
            activeMode={effectiveMonthMetric}
            onModeChange={setMonthMetric}
            points={monthChartPoints}
            streakBrackets={monthStreakBrackets}
            accentColor={
              scope === 'games'
                ? 'var(--t-chart-gaming)'
                : effectiveMonthMetric === 'pages'
                  ? 'var(--t-chart-pages)'
                  : 'var(--t-chart-reading)'
            }
            emptyMessage={`No dated ${scope === 'games' ? 'gaming' : 'reading'} sessions logged in ${monthly.monthLabel} yet.`}
          />

          {/* Per-book/game horizontal spine share strip */}
          {monthly.mediaShare.length > 0 && (
            <section className="diary-surface p-4 sm:p-5">
              <div className="flex items-baseline justify-between gap-2 mb-3">
                <h3 className="diary-font-head text-base font-semibold">Where your time went</h3>
                <span className="text-xs font-semibold diary-tabular" style={{ color: 'var(--t-muted)' }}>
                  {monthly.mediaShare.length} {monthly.mediaShare.length === 1 ? 'title' : 'titles'}
                </span>
              </div>
              <div className="space-y-3">
                {monthly.mediaShare.slice(0, 8).map((entry) => {
                  const pct = Math.max(8, Math.min(100, entry.pctMinutes || entry.pctPages || 8));
                  const barBg =
                    entry.mediaType === 'game'
                      ? 'var(--t-chart-gaming)'
                      : getBookSpineStyle(entry.item || { title: entry.title }).bg;
                  const href =
                    entry.mediaType === 'game'
                      ? `/app/games/${encodeURIComponent(entry.id)}`
                      : `/app/books/${encodeURIComponent(entry.id)}`;

                  return (
                    <div key={`${entry.mediaType}-${entry.id}`} className="space-y-1">
                      <div className="flex items-baseline justify-between gap-3 text-xs">
                        <Link to={href} className="font-semibold truncate hover:underline">
                          {entry.title}
                        </Link>
                        <span className="shrink-0 diary-tabular" style={{ color: 'var(--t-muted)' }}>
                          {entry.pctMinutes > 0 ? `${entry.pctMinutes}% · ` : ''}
                          {formatDurationMinutes(entry.minutes)}
                          {entry.mediaType === 'book' && entry.pages > 0 ? ` · ${entry.pages}p` : ''}
                        </span>
                      </div>
                      <div className="relative h-[13px] flex items-center">
                        <span
                          aria-hidden="true"
                          className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[1px]"
                          style={{ background: 'var(--t-line-color)' }}
                        />
                        <div
                          className="diary-spine-bar relative z-10 h-[11px]"
                          style={{ width: `${pct}%`, backgroundColor: barBg }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <MonthBooksShelf
            monthKey={monthly.monthKey}
            monthLabel={monthly.monthLabel}
            scope={scope}
            finishedInMonth={monthly.finishedInMonth}
            inProgressInMonth={monthly.inProgressInMonth}
            plannedBooks={monthly.plannedBooks}
            plannedBookIds={monthly.plannedBookIds}
            allBooks={books}
            onTogglePlannedBook={handleTogglePlannedBook}
            savingPlan={savingGoals}
          />
        </div>
      )}

      {/* ==================== YEAR VIEW ==================== */}
      {period === 'year' && (
        <div className="space-y-4">
          <ChronicleLedger
            eyebrow={`${annual.year} almanac`}
            leadValue={yearLeadValue}
            leadUnit={yearLeadUnit}
            deltaLabel={yearDeltaLabel}
            deltaPositive={annual.summary.booksFinished > 0 || annual.summary.gamesFinished > 0}
            subNote={
              scope === 'combined'
                ? `${annual.summary.booksFinished} books · ${annual.summary.gamesFinished} games · ${formatDurationMinutes(annual.summary.totalMinutes)} logged`
                : `${annual.summary.activeDays} active days in ${annual.year}`
            }
            columns={[
              {
                label: 'Active days',
                value: String(annual.summary.activeDays),
                detail: `dated in ${annual.year}`,
              },
              {
                label: 'Logged time',
                value: formatDurationMinutes(annual.summary.totalMinutes),
                detail:
                  annual.summary.historicalMinutes > 0
                    ? `+ ${formatDurationMinutes(annual.summary.historicalMinutes)} historical`
                    : 'verified sessions',
              },
              scope === 'games'
                ? {
                    label: 'Games finished',
                    value: String(annual.summary.gamesFinished),
                    detail: formatDurationMinutes(annual.summary.gamingMinutes),
                  }
                : {
                    label: 'Pages logged',
                    value: `${annual.summary.totalPages.toLocaleString()}p`,
                    detail:
                      annual.summary.avgRating !== null
                        ? `${annual.summary.avgRating.toFixed(1)} ★ avg`
                        : 'timed sessions',
                  },
            ]}
          />

          <CompactGoalsStrip
            period="year"
            scope={scope}
            goals={goals}
            progress={{
              yearlyBooks: annual.summary.booksFinished,
              yearlyGames: annual.summary.gamesFinished,
            }}
            onUpdateGoals={updateGoals}
            saving={savingGoals}
            error={goalsError}
          />

          <InkRhythmChart
            title={`${annual.year} month by month`}
            subtitle="Tap any month to inspect finished titles and logged hours"
            modes={
              scope === 'games'
                ? [
                    { id: 'books', label: 'Games' },
                    { id: 'time', label: 'Time' },
                  ]
                : [
                    { id: 'books', label: scope === 'combined' ? 'Titles' : 'Books' },
                    { id: 'time', label: 'Time' },
                  ]
            }
            activeMode={yearMetric}
            onModeChange={setYearMetric}
            points={annualChartPoints}
            accentColor={
              scope === 'games'
                ? 'var(--t-chart-gaming)'
                : yearMetric === 'time'
                  ? 'var(--t-chart-reading)'
                  : 'var(--t-accent)'
            }
            emptyMessage={`No dated completions or sessions recorded in ${annual.year} yet.`}
          />

          {scope !== 'games' && (
            <BookSpineRatingShelf
              distribution={annual.ratingDistribution}
              avgRating={annual.summary.avgRating}
              ratedCount={annual.summary.ratedCount}
              title={`${annual.year} ratings shelf`}
              subtitle="Books finished or rated this year, ordered 5.0 down to 0.5"
            />
          )}

          {scope !== 'games' && annual.topBooksByPages.length > 0 && (
            <section className="diary-surface p-4 sm:p-5">
              <div className="flex items-baseline justify-between gap-2 mb-3">
                <h3 className="diary-font-head text-base font-semibold">Longest books finished</h3>
                <span className="text-xs font-semibold" style={{ color: 'var(--t-muted)' }}>
                  By page count
                </span>
              </div>
              <ol className="divide-y" style={{ borderColor: 'var(--t-line-color)' }}>
                {annual.topBooksByPages.map((entry, idx) => (
                  <li
                    key={entry.id}
                    className="py-2.5 first:pt-0 last:pb-0"
                    style={{ borderColor: 'var(--t-line-color)' }}
                  >
                    <Link
                      to={`/app/books/${encodeURIComponent(entry.id)}`}
                      className="flex items-center gap-3 group"
                    >
                      <span
                        className="diary-font-head italic text-xs w-5 shrink-0 diary-tabular"
                        style={{ color: 'var(--t-muted)' }}
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <CalendarCoverStamp
                        item={entry.item}
                        mediaType="book"
                        src={entry.coverUrl}
                        title={entry.title}
                        isFinished
                        rating={entry.rating}
                        className="w-[34px] h-[50px]"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold truncate group-hover:underline">
                          {entry.title}
                        </p>
                        {entry.author && (
                          <p className="text-xs truncate" style={{ color: 'var(--t-muted)' }}>
                            {entry.author}
                          </p>
                        )}
                      </div>
                      <span className="shrink-0 text-xs font-bold diary-tabular" style={{ color: 'var(--t-accent)' }}>
                        {entry.pages.toLocaleString()}p
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <AlmanacRewindCard
            year={annual.year}
            onYearChange={setSelectedYear}
            booksFinished={annual.summary.booksFinished}
            gamesFinished={annual.summary.gamesFinished}
            readingMinutes={annual.summary.readingMinutes}
            gamingMinutes={annual.summary.gamingMinutes}
            totalPages={annual.summary.totalPages}
            topRatedItems={yearTopRatedItems}
            topGenre={annual.topGenres[0]?.name || ''}
          />

          {/* Month-by-month Finished Log */}
          <section className="diary-surface p-4 sm:p-5">
            <div className="flex items-baseline justify-between gap-2 mb-3">
              <h3 className="diary-font-head text-base font-semibold">
                {annual.year} finished log
              </h3>
              <span className="text-xs font-semibold diary-tabular" style={{ color: 'var(--t-muted)' }}>
                {annual.finishedByMonth.reduce((sum, g) => sum + g.items.length, 0)} entries
              </span>
            </div>

            {annual.finishedByMonth.length === 0 ? (
              <p className="text-xs leading-5" style={{ color: 'var(--t-muted)' }}>
                No dated completions in {annual.year} yet.
              </p>
            ) : (
              <div className="space-y-4">
                {annual.finishedByMonth.map((group) => (
                  <div key={group.monthKey}>
                    <div
                      className="pb-1.5 mb-2 flex items-baseline justify-between gap-2"
                      style={{ borderBottom: '1px solid var(--t-line-color)' }}
                    >
                      <Link
                        to={`/app/insights?period=month&month=${group.monthKey}&scope=${scope}`}
                        className="text-xs font-bold uppercase tracking-wider hover:underline"
                        style={{ color: 'var(--t-accent)' }}
                      >
                        {group.label}
                      </Link>
                      <span className="text-[11px] diary-tabular" style={{ color: 'var(--t-muted)' }}>
                        {group.items.length} {group.items.length === 1 ? 'title' : 'titles'}
                      </span>
                    </div>
                    <ul className="space-y-2.5">
                      {group.items.map((entry) => {
                        const href =
                          entry.mediaType === 'game'
                            ? `/app/games/${encodeURIComponent(entry.id)}`
                            : `/app/books/${encodeURIComponent(entry.id)}`;
                        const spanText = entry.startedOn && entry.finishedOn
                          ? `${formatShortDate(entry.startedOn)} → ${formatShortDate(entry.finishedOn)}`
                          : formatShortDate(entry.finishedOn);
                        return (
                          <li key={`${entry.mediaType}-${entry.id}`}>
                            <Link to={href} className="flex items-center gap-3 group">
                              <CalendarCoverStamp
                                item={entry.item}
                                mediaType={entry.mediaType}
                                src={entry.coverUrl}
                                title={entry.title}
                                isFinished
                                rating={entry.rating}
                                className="w-[34px] h-[50px]"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-semibold truncate group-hover:underline">
                                  {entry.title}
                                </p>
                                <p className="text-xs truncate" style={{ color: 'var(--t-muted)' }}>
                                  {entry.author ? `${entry.author} · ` : ''}{spanText}
                                </p>
                              </div>
                              {entry.rating !== null && (
                                <span
                                  className="shrink-0 text-xs font-bold diary-tabular"
                                  style={{ color: 'var(--t-accent)' }}
                                >
                                  <span style={{ color: 'var(--t-star)' }} aria-hidden="true">★</span>{' '}
                                  {Number.isInteger(entry.rating) ? entry.rating : entry.rating.toFixed(1)}
                                </span>
                              )}
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================== ALL-TIME VIEW ==================== */}
      {period === 'all' && (
        <div className="space-y-4">
          <ChronicleLedger
            eyebrow={
              allTime.readingSinceYear
                ? `Lifetime archive · Since ${allTime.readingSinceYear}`
                : 'Lifetime archive'
            }
            leadValue={
              scope === 'games'
                ? `${totalGameHours}h`
                : scope === 'books'
                  ? `${totalKnownReadingHours}h`
                  : `${allTime.totals.finishedBooks} books`
            }
            leadUnit={
              scope === 'games'
                ? 'total playtime'
                : scope === 'books'
                  ? 'known reading time'
                  : `· ${allTime.totals.finishedGames} games`
            }
            deltaLabel={
              allTime.totals.bestStreak.length > 0
                ? `Best streak: ${allTime.totals.bestStreak.length}d`
                : `${allTime.totals.activeDays} active days`
            }
            deltaPositive={allTime.totals.currentStreak > 0}
            subNote={
              scope === 'games'
                ? `${allTime.totals.finishedGames} completed of ${allTime.totals.totalLibraryGames} games in library`
                : scope === 'books'
                  ? `${allTime.totals.finishedBooks} finished of ${allTime.totals.totalLibraryBooks} books · ${allTime.totals.knownCompletedPages.toLocaleString()} completed pages`
                  : `${totalKnownReadingHours}h reading · ${totalGameHours}h gaming · ${allTime.totals.notesCount} journal entries`
            }
            columns={
              scope === 'games'
                ? [
                    {
                      label: 'Verified sessions',
                      value: `${verifiedGameHours}h`,
                      detail: `${allTime.totals.activeDays} play days`,
                    },
                    {
                      label: 'Baseline hours',
                      value: `${baselineHoursTotal}h`,
                      detail: 'manual history',
                    },
                    {
                      label: 'Finished',
                      value: String(allTime.totals.finishedGames),
                      detail: `${allTime.totals.totalLibraryGames} total games`,
                    },
                  ]
                : scope === 'books'
                  ? [
                      {
                        label: 'Tracked reading',
                        value: `${trackedReadingHours}h`,
                        detail: `${allTime.totals.trackedPages.toLocaleString()}p timed`,
                      },
                      {
                        label: 'Bookmory history',
                        value: `${historicalReadingHours}h`,
                        detail: 'reconciled total',
                      },
                      {
                        label: 'Notes & quotes',
                        value: String(allTime.totals.notesCount),
                        detail: `${allTime.totals.quotesCount} quotes saved`,
                      },
                    ]
                  : [
                      {
                        label: 'Reading time',
                        value: `${totalKnownReadingHours}h`,
                        detail: `${trackedReadingHours}h live + ${historicalReadingHours}h hist.`,
                      },
                      {
                        label: 'Gaming time',
                        value: `${totalGameHours}h`,
                        detail: `${verifiedGameHours}h live + ${baselineHoursTotal}h base`,
                      },
                      {
                        label: 'Active days',
                        value: String(allTime.totals.activeDays),
                        detail: `${allTime.totals.currentStreak}d live streak`,
                      },
                    ]
            }
            footnote={allTimeFootnote}
          />

          <CompactGoalsStrip
            period="all"
            scope={scope}
            goals={goals}
            progress={{
              yearlyBooks: currentYearAnnual.summary.booksFinished,
              yearlyGames: currentYearAnnual.summary.gamesFinished,
              dailyMinutes: monthly.summary.dailyAvgMinutes,
            }}
            onUpdateGoals={updateGoals}
            saving={savingGoals}
            error={goalsError}
          />

          <InkRhythmChart
            title="By year"
            subtitle="Yearly archive across dated completions and tracked sessions"
            modes={
              scope === 'games'
                ? [
                    { id: 'books', label: 'Games' },
                    { id: 'hours', label: 'Hours' },
                  ]
                : [
                    { id: 'books', label: scope === 'combined' ? 'Titles' : 'Books' },
                    { id: 'hours', label: 'Hours' },
                  ]
            }
            activeMode={allTimeMetric}
            onModeChange={setAllTimeMetric}
            points={allTimeChartPoints}
            accentColor={scope === 'games' ? 'var(--t-chart-gaming)' : 'var(--t-chart-reading)'}
            emptyMessage="Add finish dates or log sessions to see your year-by-year archive."
            footerNote={
              allTime.bestYear
                ? `Yearly average: ${allTime.yearlyAvgBooks} books · Best year: ${allTime.bestYear.year} (${allTime.bestYear.booksFinished} books)`
                : undefined
            }
          />

          {scope !== 'games' && (
            <>
              <BookSpineRatingShelf
                distribution={allTime.ratingDistribution}
                avgRating={allTime.avgRating}
                ratedCount={allTime.ratedCount}
                title="All-time ratings shelf"
                subtitle="Every rated book in your library, ordered 5.0 down to 0.5"
              />

              <LibraryCatalogIndex
                topAuthors={allTime.topAuthors}
                topGenres={allTime.topGenres}
                topPublishers={allTime.topPublishers}
              />

              {/* Compact Shelf Ledger */}
              <section className="diary-surface overflow-hidden">
                <div className="px-4 py-3.5 sm:px-5">
                  <h3 className="diary-font-head text-base font-semibold">Shelf ledger</h3>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--t-muted)' }}>
                    Library inventory across series, collections, and reading shelves
                  </p>
                </div>
                <div
                  className="grid grid-cols-3 sm:grid-cols-6"
                  style={{ borderTop: '1px solid var(--t-line-color)' }}
                >
                  {[
                    { label: 'Series', value: allTime.shelfSummary.seriesCount },
                    { label: 'Collections', value: allTime.shelfSummary.collectionsCount },
                    { label: 'Favorites', value: allTime.shelfSummary.favoritesCount },
                    { label: 'Wishlist', value: allTime.shelfSummary.wishlistCount },
                    { label: 'Paused', value: allTime.shelfSummary.pausedCount },
                    { label: 'Dropped', value: allTime.shelfSummary.droppedCount },
                  ].map((cell, idx) => (
                    <div
                      key={cell.label}
                      className="px-3 py-3 text-center"
                      style={{
                        borderLeft: idx % 3 !== 0 ? '1px solid var(--t-line-color)' : 'none',
                        borderTop: idx >= 3 ? '1px solid var(--t-line-color)' : 'none',
                      }}
                    >
                      <p className="diary-font-head diary-tabular text-lg font-semibold">
                        {cell.value}
                      </p>
                      <p
                        className="text-[10px] font-bold uppercase tracking-wider mt-0.5"
                        style={{ color: 'var(--t-muted)' }}
                      >
                        {cell.label}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}
        </div>
      )}

      {/* ==================== PATTERNS VIEW ==================== */}
      {period === 'patterns' && (
        <div className="space-y-4">
          {/* Period & Custom Date Range Filter for Deep Analytics */}
          <div className="diary-surface p-4 space-y-3" aria-label="Patterns date range">
            <div className="flex flex-wrap items-center gap-2">
              {[
                { id: 'all', label: 'All Time' },
                { id: 'year', label: 'This Year' },
                { id: 'month', label: 'This Month' },
                { id: 'custom', label: 'Custom range' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPatternsRange(opt.id)}
                  aria-pressed={patternsRange === opt.id}
                  className="diary-press rounded-full px-3.5 min-h-[40px] text-xs font-bold"
                  style={{
                    background: patternsRange === opt.id ? 'var(--t-accent)' : 'var(--t-chip-bg)',
                    color: patternsRange === opt.id ? 'var(--t-on-accent)' : 'var(--t-ink)',
                    border: patternsRange === opt.id ? '1px solid transparent' : '1px solid var(--t-line-color)',
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {patternsRange === 'custom' && (
              <div className="flex flex-wrap gap-2.5">
                <label className="min-w-[140px] flex-1 text-xs font-semibold" style={{ color: 'var(--t-muted)' }}>
                  From
                  <input
                    type="date"
                    aria-label="Patterns start date"
                    value={customRange.from}
                    onChange={(e) => setCustomRange((prev) => ({ ...prev, from: e.target.value }))}
                    className="mt-1 block w-full min-w-0 rounded-xl px-2.5 py-2 text-xs"
                    style={{ background: 'var(--t-chip-bg)', color: 'var(--t-ink)', border: 'var(--t-line)' }}
                  />
                </label>
                <label className="min-w-[140px] flex-1 text-xs font-semibold" style={{ color: 'var(--t-muted)' }}>
                  To
                  <input
                    type="date"
                    aria-label="Patterns end date"
                    value={customRange.to}
                    onChange={(e) => setCustomRange((prev) => ({ ...prev, to: e.target.value }))}
                    className="mt-1 block w-full min-w-0 rounded-xl px-2.5 py-2 text-xs"
                    style={{ background: 'var(--t-chip-bg)', color: 'var(--t-ink)', border: 'var(--t-line)' }}
                  />
                </label>
              </div>
            )}

            {patternsRange === 'custom' && (!customRange.from || !customRange.to || customRange.from > customRange.to) && (
              <p role="alert" className="text-xs font-semibold" style={{ color: 'var(--t-accent)' }}>
                Select a valid start and end date to inspect custom patterns.
              </p>
            )}
          </div>

          <Suspense
            fallback={
              <div className="diary-surface p-6 text-center text-xs" style={{ color: 'var(--t-muted)' }}>
                Loading reading and gaming patterns...
              </div>
            }
          >
            <AdvancedInsights
              books={books}
              games={games}
              sessions={sessions}
              aggregates={aggregates}
              journal={journal}
              timeRange={patternsRange}
              customRange={customRange}
              segment={scope}
            />
          </Suspense>
        </div>
      )}
    </DiaryShell>
  );
}

InsightsPage.propTypes = {
  darkMode: PropTypes.bool.isRequired,
  setDarkMode: PropTypes.func.isRequired,
};
