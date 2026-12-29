import React, { useMemo } from 'react';
import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import { useDiaryTheme } from '../../context/DiaryThemeContext';
import { CalendarCoverStamp } from '../calendar/CalendarCoverStamp';
import { getBookStableId } from '../library/bookSpinePalette';
import { formatDurationMinutes, toLocalDateKey } from '../../domain/dates';

const EMPTY_METRIC = '—';

function formatHoursShort(minutes) {
  const hrs = Math.max(0, Number(minutes) || 0) / 60;
  const rounded = Math.round(hrs * 10) / 10;
  return `${rounded}h`;
}

function formatReadDuration(minutes) {
  const mins = Math.max(0, Number(minutes) || 0);
  if (mins >= 60) return formatHoursShort(mins);
  return formatDurationMinutes(mins);
}

function formatFinishDate(book) {
  const raw = book?.finishedOn || book?.completedOn || book?.dateFinished;
  const key = toLocalDateKey(raw);
  if (!key) return '';
  const dt = new Date(`${key}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return key;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

function getBookAuthor(book) {
  if (!book) return '';
  if (Array.isArray(book.authors) && book.authors.length > 0) {
    return book.authors.filter(Boolean).join(', ');
  }
  return String(book.author || '').trim();
}

function formatRating(rating) {
  const num = Number(rating);
  if (!Number.isFinite(num) || num <= 0) return '';
  return Number.isInteger(num) ? String(num) : num.toFixed(1);
}

function downsampleToStems(values, maxStems = 12) {
  if (!Array.isArray(values) || values.length === 0) return [];
  if (values.length <= maxStems) {
    return values.map((v) => Math.max(0, Number(v) || 0));
  }
  const bucketCount = maxStems;
  const buckets = new Array(bucketCount).fill(0);
  const ratio = values.length / bucketCount;
  for (let i = 0; i < bucketCount; i += 1) {
    const start = Math.floor(i * ratio);
    const end = Math.max(start + 1, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end && j < values.length; j += 1) {
      sum += Math.max(0, Number(values[j]) || 0);
    }
    buckets[i] = sum;
  }
  return buckets;
}

function buildMonthDelta(monthlyBooks) {
  const deltas = monthlyBooks?.deltas;
  if (!deltas) return null;
  const minsDelta = Math.round(Number(deltas.minutesDelta) || 0);
  if (minsDelta !== 0) {
    return {
      label: `${minsDelta > 0 ? '+' : '-'}${formatDurationMinutes(Math.abs(minsDelta))}`,
      positive: minsDelta > 0,
    };
  }
  const pagesDelta = Math.round(Number(deltas.pagesDelta) || 0);
  if (pagesDelta !== 0) {
    return {
      label: `${pagesDelta > 0 ? '+' : '-'}${Math.abs(pagesDelta)}p`,
      positive: pagesDelta > 0,
    };
  }
  return null;
}

function InkStemSparkline({ values = [], color = 'var(--t-chart-reading)' }) {
  const stems = useMemo(() => downsampleToStems(values, 12), [values]);
  const maxVal = useMemo(() => stems.reduce((m, v) => (v > m ? v : m), 0), [stems]);
  const count = stems.length;

  return (
    <svg
      viewBox="0 0 64 22"
      width="64"
      height="22"
      aria-hidden="true"
      className="shrink-0 overflow-visible"
    >
      <line
        x1="2"
        y1="19.5"
        x2="62"
        y2="19.5"
        stroke="var(--t-line-color)"
        strokeWidth="1"
      />
      {count > 0 &&
        stems.map((val, idx) => {
          const x = count === 1 ? 32 : 5 + (idx / (count - 1)) * 54;
          if (val <= 0 || maxVal <= 0) {
            return (
              <circle
                key={idx}
                cx={x}
                cy="19.5"
                r="0.9"
                fill="var(--t-line-color)"
              />
            );
          }
          const height = Math.max(3, (val / maxVal) * 14.5);
          const yTop = 19.5 - height;
          return (
            <g key={idx}>
              <line
                x1={x}
                y1="19.5"
                x2={x}
                y2={yTop}
                stroke={color}
                strokeWidth="1.25"
                strokeLinecap="round"
              />
              <circle cx={x} cy={yTop} r="1.6" fill={color} />
            </g>
          );
        })}
    </svg>
  );
}

InkStemSparkline.propTypes = {
  values: PropTypes.arrayOf(PropTypes.number),
  color: PropTypes.string,
};

function HairlineBar({ ratio, color = 'var(--t-accent)', trackColor }) {
  const clamped = Math.max(0, Math.min(1, Number(ratio) || 0));
  return (
    <div
      className="mt-2 h-[3px] w-full rounded-full overflow-hidden"
      style={{ background: trackColor }}
      aria-hidden="true"
    >
      <div
        className="h-full w-full rounded-full"
        style={{
          background: color,
          transform: `scaleX(${clamped})`,
          transformOrigin: 'left center',
        }}
      />
    </div>
  );
}

HairlineBar.propTypes = {
  ratio: PropTypes.number.isRequired,
  color: PropTypes.string,
  trackColor: PropTypes.string.isRequired,
};

export const HomeAlmanacSection = React.memo(function HomeAlmanacSection({
  weekDays = [],
  currentStreak = 0,
  bestStreak = 0,
  todayDisplay = EMPTY_METRIC,
  todayPagesLabel = '',
  todayMinutes = 0,
  dailyGoalMinutes = 0,
  weekSummary = null,
  paceEta = null,
  monthlyBooks = null,
  annualBooks = null,
  allTimeBooks = null,
  monthlyGames = null,
  annualGames = null,
  allTimeGames = null,
  hasGames = false,
  goals = null,
  lastFinished = null,
  sessionUnavailable = false,
  currentYear,
}) {
  const { diaryTheme } = useDiaryTheme();
  const isPop = diaryTheme === 'pop';
  const isNight = diaryTheme === 'night';
  const isPaper = diaryTheme === 'paper';

  const resolvedYear = currentYear || annualBooks?.year || new Date().getFullYear();
  const surfaceBorderStyle = isPop ? { border: '1.5px solid #1C1326' } : undefined;
  const dividerColor = isPop ? '#1C1326' : 'var(--t-line-color)';
  const trackColor = isPop ? 'rgba(28, 19, 38, 0.16)' : 'rgba(127, 110, 95, 0.24)';

  // Band 1 metrics
  const dailyGoalRatio = dailyGoalMinutes > 0 && !sessionUnavailable
    ? Math.max(0, Math.min(1, (Number(todayMinutes) || 0) / dailyGoalMinutes))
    : null;
  const weekMins = Math.max(0, Number(weekSummary?.minutes) || 0);
  const weekPages = Math.max(0, Math.round(Number(weekSummary?.pages) || 0));
  const weekActiveDays = Math.max(0, Math.min(7, Math.round(Number(weekSummary?.activeDays) || 0)));
  const weekValueDisplay = sessionUnavailable || weekMins <= 0
    ? EMPTY_METRIC
    : formatDurationMinutes(weekMins);

  // Band 2: Monthly
  const monthSummary = monthlyBooks?.summary || {};
  const monthReadingMinutes = Math.max(0, Number(monthSummary.readingMinutes) || 0);
  const monthPages = Math.max(0, Math.round(Number(monthSummary.totalPages) || 0));
  const monthActiveDays = Math.max(0, Math.round(Number(monthSummary.activeDays) || 0));
  const monthElapsedDays = Math.max(0, Math.round(Number(monthSummary.elapsedDays) || 0));
  const monthLeadValue = sessionUnavailable
    ? EMPTY_METRIC
    : monthReadingMinutes > 0
      ? formatDurationMinutes(monthReadingMinutes)
      : monthPages > 0
        ? `${monthPages}p`
        : '0m';
  const monthDelta = useMemo(() => buildMonthDelta(monthlyBooks), [monthlyBooks]);
  const monthSparkValues = useMemo(() => {
    const series = Array.isArray(monthlyBooks?.dailySeries) ? monthlyBooks.dailySeries : [];
    const sliceLen = monthElapsedDays > 0 ? Math.min(series.length, monthElapsedDays) : series.length;
    const activeSlice = series.slice(0, sliceLen);
    const hasMins = activeSlice.some((d) => (Number(d.readingMinutes) || 0) > 0);
    return activeSlice.map((d) => (hasMins ? Number(d.readingMinutes) || 0 : Number(d.pages) || 0));
  }, [monthlyBooks, monthElapsedDays]);
  const monthLink = monthlyBooks?.monthKey
    ? `/app/insights?period=month&month=${encodeURIComponent(monthlyBooks.monthKey)}&scope=books`
    : '/app/insights?period=month&scope=books';

  // Band 2: Annual
  const annualSummary = annualBooks?.summary || {};
  const annualBooksFinished = Math.max(0, Math.round(Number(annualSummary.booksFinished) || 0));
  const yearlyBookGoal = Math.max(0, Math.round(Number(goals?.yearlyBooks ?? annualSummary.yearlyBookGoal) || 0));
  const annualReadingMinutes = Math.max(0, Number(annualSummary.readingMinutes) || 0);
  const annualHistMinutes = Math.max(0, Number(annualSummary.historicalMinutes) || 0);
  const annualSparkValues = useMemo(() => {
    const months = Array.isArray(annualBooks?.months) ? annualBooks.months : [];
    if (!months.length) return [];
    const hasFinished = months.some((m) => (Number(m.booksFinished) || 0) > 0);
    if (hasFinished) return months.map((m) => Number(m.booksFinished) || 0);
    return months.map((m) => Number(m.readingMinutes) || Number(m.pages) || 0);
  }, [annualBooks]);
  const yearLink = `/app/insights?period=year&year=${resolvedYear}&scope=books`;

  // Band 2: All-Time
  const allTimeTotals = allTimeBooks?.totals || {};
  const allTimeFinishedBooks = Math.max(0, Math.round(Number(allTimeTotals.finishedBooks) || 0));
  const trackedReadingMinutes = Math.max(0, Number(allTimeTotals.trackedReadingMinutes) || 0);
  const historicalReadingMinutes = Math.max(0, Number(allTimeTotals.historicalReadingMinutes) || 0);
  const totalKnownReadingMinutes = Math.max(
    0,
    Number(allTimeTotals.totalKnownReadingMinutes) || (trackedReadingMinutes + historicalReadingMinutes),
  );
  const allTimePages = Math.max(
    0,
    Math.round(Number(allTimeTotals.trackedPages) || Number(allTimeTotals.knownCompletedPages) || 0),
  );
  const allTimeLeadValue = allTimeFinishedBooks > 0
    ? `${allTimeFinishedBooks} ${allTimeFinishedBooks === 1 ? 'book' : 'books'}`
    : totalKnownReadingMinutes > 0
      ? formatHoursShort(totalKnownReadingMinutes)
      : '0 books';
  const allTimeSparkValues = useMemo(() => {
    const byYear = Array.isArray(allTimeBooks?.booksByYear) ? allTimeBooks.booksByYear : [];
    const tail = byYear.slice(-12);
    if (!tail.length) return [];
    const hasFinished = tail.some((y) => (Number(y.booksFinished) || 0) > 0);
    if (hasFinished) return tail.map((y) => Number(y.booksFinished) || 0);
    return tail.map((y) => Number(y.minutes) || Number(y.pages) || 0);
  }, [allTimeBooks]);
  const sinceYear = allTimeBooks?.readingSinceYear;

  // Band 3: Last Finished + Rewind Keepsake
  const lastFinishedId = lastFinished
    ? String(lastFinished.id ?? getBookStableId(lastFinished))
    : null;
  const lastFinishedLink = lastFinishedId
    ? `/app/books/${encodeURIComponent(lastFinishedId)}`
    : '/app/library/books';
  const lastFinishedDate = useMemo(() => formatFinishDate(lastFinished), [lastFinished]);
  const lastFinishedAuthor = useMemo(() => getBookAuthor(lastFinished), [lastFinished]);
  const lastFinishedRating = formatRating(lastFinished?.rating);

  const rewindTotalHours = formatHoursShort(annualReadingMinutes + annualHistMinutes);
  const priorRewindYears = useMemo(() => {
    const byYear = Array.isArray(allTimeBooks?.booksByYear) ? allTimeBooks.booksByYear : [];
    return byYear
      .filter(
        (row) =>
          row &&
          Number(row.year) < resolvedYear &&
          ((Number(row.booksFinished) || 0) > 0 ||
            (Number(row.minutes) || 0) > 0 ||
            (Number(row.pages) || 0) > 0),
      )
      .sort((a, b) => Number(b.year) - Number(a.year))
      .slice(0, 2);
  }, [allTimeBooks, resolvedYear]);

  // Band 4: Shelf Index Strip
  const shelfIndexItems = useMemo(() => {
    const shelfSummary = allTimeBooks?.shelfSummary || {};
    return [
      {
        label: 'Favorites',
        count: Math.max(0, Number(shelfSummary.favoritesCount) || 0),
        to: '/app/library/books?filter=favorites',
      },
      {
        label: 'Series',
        count: Math.max(0, Number(shelfSummary.seriesCount) || 0),
        to: '/app/library/books?sort=series-rows',
      },
      {
        label: 'Wishlist',
        count: Math.max(0, Number(shelfSummary.wishlistCount) || 0),
        to: '/app/library/books?filter=wishlist',
      },
      {
        label: 'Paused',
        count: Math.max(0, Number(shelfSummary.pausedCount) || 0),
        to: '/app/library/books?filter=paused',
      },
      {
        label: 'Dropped',
        count: Math.max(0, Number(shelfSummary.droppedCount) || 0),
        to: '/app/library/books?filter=dropped',
      },
    ];
  }, [allTimeBooks]);

  // Band 5: Conditional Gaming Pulse
  const monthGameMins = Math.max(0, Number(monthlyGames?.summary?.gamingMinutes) || 0);
  const monthGameDays = Math.max(0, Math.round(Number(monthlyGames?.summary?.activeDays) || 0));
  const annualGamesFinished = Math.max(0, Math.round(Number(annualGames?.summary?.gamesFinished) || 0));
  const yearlyGameGoal = Math.max(
    0,
    Math.round(Number(goals?.yearlyGames ?? annualGames?.summary?.yearlyGameGoal) || 0),
  );
  const annualGameMins = Math.max(0, Number(annualGames?.summary?.gamingMinutes) || 0);
  const allTimeGameVerifiedMins = Math.max(0, Number(allTimeGames?.totals?.verifiedGameMinutes) || 0);
  const allTimeGameBaselineHrs = Math.max(0, Number(allTimeGames?.totals?.baselineGameHours) || 0);
  const allTimeGameTotalHrs = Math.round(((allTimeGameVerifiedMins / 60) + allTimeGameBaselineHrs) * 10) / 10;
  const allTimeGamesFinished = Math.max(0, Math.round(Number(allTimeGames?.totals?.finishedGames) || 0));

  return (
    <div className="space-y-4 sm:space-y-5 mb-5">
      {/* Band 1: Unified Today & Weekly Rhythm Ribbon */}
      <section aria-labelledby="reading-pulse-heading">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-baseline flex-wrap gap-x-2.5 gap-y-0.5 min-w-0">
            <h2 id="reading-pulse-heading" className="diary-font-head text-xl font-semibold">
              Reading pulse
            </h2>
            {!sessionUnavailable && (
              <span
                className="diary-font-label text-base sm:text-lg font-semibold leading-none"
                style={{
                  color: currentStreak > 0 ? 'var(--t-accent)' : 'var(--t-muted)',
                }}
              >
                {currentStreak > 0 ? `${currentStreak}d streak` : 'Start a streak'}
              </span>
            )}
            {!sessionUnavailable && bestStreak > currentStreak && bestStreak > 1 && (
              <span
                className="text-[11px] font-medium diary-tabular"
                style={{ color: 'var(--t-muted)' }}
              >
                Best {bestStreak}d
              </span>
            )}
          </div>
          <Link
            to="/app/insights?period=month"
            state={{ from: '/app/home' }}
            className="diary-press text-xs font-bold inline-flex items-center gap-1 min-h-[44px] shrink-0"
            style={{ color: 'var(--t-accent)' }}
          >
            Reading Chronicle <span aria-hidden="true">↗</span>
          </Link>
        </div>

        <div
          className="diary-surface p-3.5 sm:px-5 sm:py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3.5 md:gap-5"
          style={surfaceBorderStyle}
        >
          {/* 7-day connected highlighter strip */}
          <Link
            to="/app/calendar"
            className="diary-press block flex-1 min-w-0 min-h-[44px]"
            aria-label="Open reading calendar"
          >
            <div className="flex items-center justify-between gap-2 mb-2">
              <span
                className="text-[10px] font-bold uppercase tracking-[0.12em]"
                style={{ color: 'var(--t-muted)' }}
              >
                7-day rhythm
              </span>
              <span
                className="text-[11px] font-semibold inline-flex items-center gap-0.5"
                style={{ color: 'var(--t-muted)' }}
              >
                Calendar <span aria-hidden="true">↗</span>
              </span>
            </div>
            <div className="grid grid-cols-7">
              {weekDays.map((day, idx) => {
                const label = day.label || day.name || '';
                const connectLeft = Boolean(day.active && (day.connectLeft ?? day.prevActive));
                const connectRight = Boolean(day.active && (day.connectRight ?? day.nextActive));
                const hasRibbon = connectLeft || connectRight;

                return (
                  <div
                    key={day.key || label || idx}
                    className="relative flex flex-col items-center gap-1.5 min-w-0"
                  >
                    <div className="relative w-full h-9 flex items-center justify-center">
                      {hasRibbon && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute top-1/2 -translate-y-1/2 h-[22px]"
                          style={{
                            left: connectLeft ? 0 : '50%',
                            right: connectRight ? 0 : '50%',
                            background: 'var(--t-pulse-ribbon-bg)',
                            borderTop: '1px solid var(--t-pulse-ribbon-line)',
                            borderBottom: '1px solid var(--t-pulse-ribbon-line)',
                          }}
                        />
                      )}
                      <span
                        aria-label={`${label}: ${day.active ? 'logged activity' : 'no activity yet'}`}
                        className="relative z-10 w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center"
                        style={{
                          background: day.active ? 'var(--t-accent)' : 'var(--t-bg)',
                          color: day.active ? 'var(--t-on-accent)' : 'var(--t-muted)',
                          border: day.isToday
                            ? '2px solid var(--t-surface)'
                            : day.active
                              ? '1px solid var(--t-accent)'
                              : `1px solid ${isPop ? 'rgba(28, 19, 38, 0.28)' : 'var(--t-line-color)'}`,
                          boxShadow: day.isToday ? '0 0 0 2px var(--t-accent)' : undefined,
                        }}
                      >
                        {day.active && (
                          <svg
                            width="10"
                            height="10"
                            viewBox="0 0 12 12"
                            fill="none"
                            aria-hidden="true"
                          >
                            <path
                              d="M2.2 6.3L4.8 8.9L9.8 3.3"
                              stroke="currentColor"
                              strokeWidth="2.1"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        )}
                      </span>
                    </div>
                    <span
                      className={`text-[11px] leading-none truncate ${day.isToday ? 'font-bold' : 'font-medium'}`}
                      style={{ color: day.isToday ? 'var(--t-ink)' : 'var(--t-muted)' }}
                    >
                      {label}
                    </span>
                  </div>
                );
              })}
            </div>
          </Link>

          {/* Hairline-split 3-column readout */}
          <div
            className="grid grid-cols-3 gap-2.5 pt-3 md:pt-0 md:pl-5 md:w-[360px] lg:w-[390px] shrink-0 border-t md:border-t-0 md:border-l"
            style={{ borderColor: dividerColor }}
          >
            <div className="min-w-0">
              <p
                className="text-[10px] font-bold uppercase tracking-[0.1em] truncate"
                style={{ color: 'var(--t-muted)' }}
              >
                TODAY
              </p>
              <p className="diary-font-head diary-tabular text-base sm:text-lg font-semibold leading-tight mt-1 truncate">
                {todayDisplay || EMPTY_METRIC}
              </p>
              <p
                className="text-[11px] leading-snug mt-0.5 truncate"
                style={{ color: 'var(--t-muted)' }}
              >
                {todayPagesLabel || (sessionUnavailable ? 'Unavailable' : 'No session yet')}
              </p>
              {dailyGoalRatio !== null && (
                <HairlineBar
                  ratio={dailyGoalRatio}
                  color="var(--t-accent)"
                  trackColor={trackColor}
                />
              )}
            </div>

            <div className="min-w-0">
              <p
                className="text-[10px] font-bold uppercase tracking-[0.1em] truncate"
                style={{ color: 'var(--t-muted)' }}
              >
                THIS WEEK
              </p>
              <p className="diary-font-head diary-tabular text-base sm:text-lg font-semibold leading-tight mt-1 truncate">
                {weekValueDisplay}
              </p>
              <p
                className="text-[11px] leading-snug mt-0.5 diary-tabular truncate"
                style={{ color: 'var(--t-muted)' }}
              >
                {sessionUnavailable ? 'Unavailable' : `${weekPages}p · ${weekActiveDays}/7d`}
              </p>
            </div>

            <div className="min-w-0">
              <p
                className="text-[10px] font-bold uppercase tracking-[0.1em] truncate"
                style={{ color: 'var(--t-muted)' }}
              >
                EST. FINISH
              </p>
              <p className="diary-font-head diary-tabular text-base sm:text-lg font-semibold leading-tight mt-1 truncate">
                {paceEta?.label || EMPTY_METRIC}
              </p>
              <p
                className="text-[11px] leading-snug mt-0.5 diary-tabular truncate"
                style={{ color: 'var(--t-muted)' }}
              >
                {paceEta?.pagesPerDay ? `~${Math.round(paceEta.pagesPerDay)}p/d` : 'Log pages'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Band 2: Stacked Editorial Almanac Ledger (Month · Year · All-Time) */}
      <section aria-label="Reading almanac ledger">
        <div
          className="diary-surface overflow-hidden grid grid-cols-1 md:grid-cols-3"
          style={{
            contain: 'layout paint',
            ...surfaceBorderStyle,
          }}
        >
          {/* Row 1: Monthly */}
          <Link
            to={monthLink}
            state={{ from: '/app/home' }}
            className="diary-press min-h-[44px] p-4 sm:p-5 flex md:flex-col items-center md:items-stretch justify-between gap-3 min-w-0"
          >
            <div className="min-w-0 flex-1">
              <p
                className="text-[10px] font-bold uppercase tracking-[0.12em] truncate"
                style={{ color: 'var(--t-muted)' }}
              >
                {monthlyBooks?.monthLabel || 'This month'}
              </p>
              <div className="mt-1 flex items-baseline flex-wrap gap-x-2 gap-y-0.5">
                <span className="diary-font-head diary-tabular text-xl sm:text-2xl font-semibold leading-tight">
                  {monthLeadValue}
                </span>
                {!sessionUnavailable && monthDelta && (
                  <span
                    className="diary-font-label text-sm sm:text-base font-semibold leading-none"
                    style={{
                      color: monthDelta.positive ? 'var(--t-delta-up)' : 'var(--t-muted)',
                    }}
                  >
                    {monthDelta.label}
                  </span>
                )}
              </div>
              <p
                className="text-xs diary-tabular mt-1 truncate"
                style={{ color: 'var(--t-muted)' }}
              >
                {sessionUnavailable
                  ? 'Monthly totals unavailable'
                  : `${monthPages}p · ${monthActiveDays}/${monthElapsedDays}d`}
              </p>
            </div>
            <div className="shrink-0 md:mt-2 md:flex md:justify-end">
              <InkStemSparkline values={monthSparkValues} color="var(--t-chart-reading)" />
            </div>
          </Link>

          {/* Row 2: Annual */}
          <Link
            to={yearLink}
            state={{ from: '/app/home' }}
            className="diary-press min-h-[44px] p-4 sm:p-5 flex md:flex-col items-center md:items-stretch justify-between gap-3 min-w-0 border-t md:border-t-0 md:border-l"
            style={{ borderColor: dividerColor }}
          >
            <div className="min-w-0 flex-1">
              <p
                className="text-[10px] font-bold uppercase tracking-[0.12em] truncate"
                style={{ color: 'var(--t-muted)' }}
              >
                {yearlyBookGoal > 0 ? `${resolvedYear} GOAL` : String(resolvedYear)}
              </p>
              <div className="mt-1 flex items-baseline gap-1">
                <span className="diary-font-head diary-tabular text-xl sm:text-2xl font-semibold leading-tight">
                  {yearlyBookGoal > 0
                    ? annualBooksFinished
                    : `${annualBooksFinished} ${annualBooksFinished === 1 ? 'book' : 'books'}`}
                </span>
                {yearlyBookGoal > 0 && (
                  <span
                    className="diary-tabular text-sm font-semibold"
                    style={{ color: 'var(--t-muted)' }}
                  >
                    / {yearlyBookGoal}
                  </span>
                )}
              </div>
              {yearlyBookGoal > 0 && (
                <HairlineBar
                  ratio={annualBooksFinished / yearlyBookGoal}
                  color="var(--t-chart-pages)"
                  trackColor={trackColor}
                />
              )}
              <p
                className="text-xs diary-tabular mt-1.5 truncate"
                style={{ color: 'var(--t-muted)' }}
              >
                {`${formatReadDuration(annualReadingMinutes)} read${annualHistMinutes > 0 ? ` + ${formatHoursShort(annualHistMinutes)} hist.` : ''}`}
              </p>
            </div>
            <div className="shrink-0 md:mt-2 md:flex md:justify-end">
              <InkStemSparkline values={annualSparkValues} color="var(--t-chart-pages)" />
            </div>
          </Link>

          {/* Row 3: All-Time */}
          <Link
            to="/app/insights?period=all&scope=books"
            state={{ from: '/app/home' }}
            className="diary-press min-h-[44px] p-4 sm:p-5 flex md:flex-col items-center md:items-stretch justify-between gap-3 min-w-0 border-t md:border-t-0 md:border-l"
            style={{ borderColor: dividerColor }}
          >
            <div className="min-w-0 flex-1">
              <p
                className="text-[10px] font-bold uppercase tracking-[0.12em] truncate"
                style={{ color: 'var(--t-muted)' }}
              >
                {sinceYear ? `SINCE ${sinceYear}` : 'ALL-TIME'}
              </p>
              <p className="diary-font-head diary-tabular text-xl sm:text-2xl font-semibold leading-tight mt-1 truncate">
                {allTimeLeadValue}
              </p>
              <p
                className="text-xs diary-tabular mt-1 truncate"
                style={{ color: 'var(--t-muted)' }}
              >
                {historicalReadingMinutes > 0
                  ? `${formatHoursShort(totalKnownReadingMinutes)} (${formatHoursShort(trackedReadingMinutes)} + ${formatHoursShort(historicalReadingMinutes)} hist.)`
                  : `${formatHoursShort(trackedReadingMinutes)} · ${allTimePages.toLocaleString()}p`}
              </p>
            </div>
            <div className="shrink-0 md:mt-2 md:flex md:justify-end">
              <InkStemSparkline values={allTimeSparkValues} color="var(--t-chart-gaming)" />
            </div>
          </Link>
        </div>
      </section>

      {/* Band 3: Cover-Led Last Finished + Atmospheric YYYY Rewind Keepsake */}
      <section aria-label="Last finished and annual rewind" className="grid grid-cols-1 md:grid-cols-[2fr_1fr] gap-3">
        {/* Left: Last Finished */}
        <Link
          to={lastFinishedLink}
          className="diary-surface diary-press p-4 sm:p-5 flex items-center gap-3.5 sm:gap-4 min-h-[44px] min-w-0"
          style={{
            background: isNight ? 'var(--t-surface-elevated)' : 'var(--t-surface)',
            ...surfaceBorderStyle,
          }}
        >
          {lastFinished ? (
            <>
              <CalendarCoverStamp
                item={lastFinished}
                mediaType="book"
                isFinished
                rating={typeof lastFinished.rating === 'number' ? lastFinished.rating : null}
                className="w-[46px] h-[68px] sm:w-[52px] sm:h-[76px] shrink-0"
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[10px] font-bold uppercase tracking-[0.12em]"
                    style={{ color: 'var(--t-muted)' }}
                  >
                    LAST FINISHED
                  </span>
                  {lastFinishedDate && (
                    <span
                      className="text-[11px] font-medium diary-tabular shrink-0"
                      style={{ color: 'var(--t-muted)' }}
                    >
                      {lastFinishedDate}
                    </span>
                  )}
                </div>
                <p className="diary-font-head text-base sm:text-lg font-semibold leading-snug line-clamp-2 mt-1">
                  {lastFinished.title || 'Untitled Book'}
                </p>
                {lastFinishedAuthor && (
                  <p
                    className="text-xs sm:text-sm truncate mt-0.5"
                    style={{ color: 'var(--t-muted)' }}
                  >
                    {lastFinishedAuthor}
                  </p>
                )}
              </div>
              {lastFinishedRating && (
                <span
                  aria-label={`Rated ${lastFinishedRating} out of 5`}
                  className="diary-wax-seal-mini shrink-0 w-9 h-9 rounded-full flex flex-col items-center justify-center leading-none"
                >
                  <span className="text-[8px]" aria-hidden="true">★</span>
                  <span className="text-[11px] font-bold diary-tabular">{lastFinishedRating}</span>
                </span>
              )}
            </>
          ) : (
            <div className="flex-1 min-w-0 py-1">
              <p
                className="text-[10px] font-bold uppercase tracking-[0.12em]"
                style={{ color: 'var(--t-muted)' }}
              >
                LAST FINISHED
              </p>
              <p className="diary-font-head text-base sm:text-lg font-semibold leading-snug mt-1">
                Your first finished book awaits
              </p>
              <p className="text-xs mt-0.5" style={{ color: 'var(--t-muted)' }}>
                Complete a book to seal it on your almanac.
              </p>
            </div>
          )}
        </Link>

        {/* Right: Atmospheric YYYY Rewind Keepsake */}
        <div
          className="p-4 sm:p-5 flex flex-col justify-between gap-2 min-w-0"
          style={{
            background: 'var(--t-timer-bg)',
            color: 'var(--t-timer-ink)',
            border: isPop ? '1.5px solid #1C1326' : 'var(--t-line)',
            borderRadius: 'var(--t-radius)',
          }}
        >
          <Link
            to={`/app/insights?period=year&year=${resolvedYear}`}
            state={{ from: '/app/home' }}
            className="diary-press flex items-start justify-between gap-3 min-h-[44px]"
          >
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] opacity-75">
                ANNUAL KEEPSAKE
              </p>
              <p className="diary-font-head text-lg sm:text-xl font-semibold leading-tight mt-0.5">
                {resolvedYear} Rewind
              </p>
              <p className="text-xs diary-tabular opacity-80 mt-1">
                {annualBooksFinished} {annualBooksFinished === 1 ? 'book' : 'books'} · {rewindTotalHours}
              </p>
            </div>
            <span
              aria-hidden="true"
              className="diary-wax-seal-mini shrink-0 w-10 h-10 rounded-full flex items-center justify-center diary-font-head diary-tabular text-xs font-bold tracking-tight"
            >
              {String(resolvedYear).slice(-2)}
            </span>
          </Link>

          {priorRewindYears.length > 0 && (
            <div className="flex items-center flex-wrap gap-1.5 -mb-1.5">
              {priorRewindYears.map((row) => (
                <Link
                  key={row.year}
                  to={`/app/insights?period=year&year=${row.year}`}
                  state={{ from: '/app/home' }}
                  className="diary-press min-h-[44px] inline-flex items-center"
                  aria-label={`Open ${row.year} Rewind`}
                >
                  <span
                    className="px-2.5 py-1 rounded-full text-[11px] font-semibold diary-tabular inline-flex items-center gap-1"
                    style={{
                      background: isPaper
                        ? 'rgba(46, 36, 32, 0.08)'
                        : 'rgba(255, 255, 255, 0.12)',
                      border: `1px solid ${
                        isPaper ? 'rgba(46, 36, 32, 0.24)' : 'rgba(255, 255, 255, 0.22)'
                      }`,
                      color: 'var(--t-timer-ink)',
                    }}
                  >
                    {row.year} <span aria-hidden="true">↗</span>
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Band 4: Unboxed Hairline Shelf Index Strip */}
      <nav
        aria-label="Shelf index"
        className="flex overflow-x-auto sm:grid sm:grid-cols-5"
        style={{
          contain: 'layout paint',
          scrollbarWidth: 'none',
          borderTop: isPop ? '1.5px solid #1C1326' : '1px solid var(--t-line-color)',
          borderBottom: isPop ? '1.5px solid #1C1326' : '1px solid var(--t-line-color)',
        }}
      >
        {shelfIndexItems.map((entry, idx) => (
          <Link
            key={entry.label}
            to={entry.to}
            className={`diary-press min-w-[78px] flex-1 sm:min-w-0 min-h-[44px] py-2.5 px-2.5 flex flex-col items-start sm:items-center justify-center text-left sm:text-center ${
              idx > 0 ? 'border-l' : ''
            }`}
            style={idx > 0 ? { borderColor: dividerColor } : undefined}
          >
            <span className="diary-font-head diary-tabular text-base sm:text-lg font-semibold leading-tight">
              {entry.count}
            </span>
            <span
              className="text-[11px] font-medium mt-0.5 truncate max-w-full"
              style={{ color: 'var(--t-muted)' }}
            >
              {entry.label}
            </span>
          </Link>
        ))}
      </nav>

      {/* Band 5: Conditional Gaming Pulse */}
      {hasGames && (
        <section aria-labelledby="gaming-pulse-heading">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h3 id="gaming-pulse-heading" className="diary-font-head text-base sm:text-lg font-semibold">
              Gaming pulse
            </h3>
            <Link
              to="/app/insights?period=month&scope=games"
              state={{ from: '/app/home' }}
              className="diary-press text-xs font-bold inline-flex items-center gap-1 min-h-[44px] shrink-0"
              style={{ color: 'var(--t-chart-gaming)' }}
            >
              Game stats <span aria-hidden="true">↗</span>
            </Link>
          </div>

          <div
            className="diary-surface overflow-hidden grid grid-cols-3"
            style={surfaceBorderStyle}
          >
            <div className="min-w-0 p-3 sm:px-4 sm:py-3.5">
              <p
                className="text-[10px] font-bold uppercase tracking-[0.1em] truncate"
                style={{ color: 'var(--t-muted)' }}
              >
                This month
              </p>
              <p className="diary-font-head diary-tabular text-base sm:text-lg font-semibold leading-tight mt-1 truncate">
                {sessionUnavailable ? EMPTY_METRIC : formatDurationMinutes(monthGameMins)}
              </p>
              <p
                className="text-[11px] diary-tabular mt-0.5 truncate"
                style={{ color: 'var(--t-muted)' }}
              >
                {sessionUnavailable
                  ? 'Unavailable'
                  : `${monthGameDays} ${monthGameDays === 1 ? 'day' : 'days'}`}
              </p>
            </div>

            <div
              className="min-w-0 p-3 sm:px-4 sm:py-3.5 border-l"
              style={{ borderColor: dividerColor }}
            >
              <p
                className="text-[10px] font-bold uppercase tracking-[0.1em] truncate"
                style={{ color: 'var(--t-muted)' }}
              >
                In {resolvedYear}
              </p>
              <p className="diary-font-head diary-tabular text-base sm:text-lg font-semibold leading-tight mt-1 truncate">
                {yearlyGameGoal > 0
                  ? `${annualGamesFinished} / ${yearlyGameGoal}`
                  : `${annualGamesFinished} finished`}
              </p>
              {yearlyGameGoal > 0 && (
                <HairlineBar
                  ratio={annualGamesFinished / yearlyGameGoal}
                  color="var(--t-chart-gaming)"
                  trackColor={trackColor}
                />
              )}
              <p
                className="text-[11px] diary-tabular mt-0.5 truncate"
                style={{ color: 'var(--t-muted)' }}
              >
                {yearlyGameGoal > 0
                  ? `${Math.min(100, Math.round((annualGamesFinished / yearlyGameGoal) * 100))}% of goal`
                  : `${formatHoursShort(annualGameMins)} played`}
              </p>
            </div>

            <div
              className="min-w-0 p-3 sm:px-4 sm:py-3.5 border-l"
              style={{ borderColor: dividerColor }}
            >
              <p
                className="text-[10px] font-bold uppercase tracking-[0.1em] truncate"
                style={{ color: 'var(--t-muted)' }}
              >
                All-time
              </p>
              <p className="diary-font-head diary-tabular text-base sm:text-lg font-semibold leading-tight mt-1 truncate">
                {allTimeGameTotalHrs}h
              </p>
              <p
                className="text-[11px] diary-tabular mt-0.5 truncate"
                style={{ color: 'var(--t-muted)' }}
              >
                {allTimeGameBaselineHrs > 0 && allTimeGameVerifiedMins > 0
                  ? `${formatHoursShort(allTimeGameVerifiedMins)} + ${allTimeGameBaselineHrs}h base`
                  : allTimeGameBaselineHrs > 0
                    ? `${allTimeGameBaselineHrs}h baseline`
                    : `${allTimeGamesFinished} finished`}
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
});

HomeAlmanacSection.propTypes = {
  weekDays: PropTypes.arrayOf(
    PropTypes.shape({
      key: PropTypes.string,
      label: PropTypes.string,
      name: PropTypes.string,
      active: PropTypes.bool,
      isToday: PropTypes.bool,
      connectLeft: PropTypes.bool,
      connectRight: PropTypes.bool,
      prevActive: PropTypes.bool,
      nextActive: PropTypes.bool,
    }),
  ),
  currentStreak: PropTypes.number,
  bestStreak: PropTypes.number,
  todayDisplay: PropTypes.string,
  todayPagesLabel: PropTypes.string,
  todayMinutes: PropTypes.number,
  dailyGoalMinutes: PropTypes.number,
  weekSummary: PropTypes.shape({
    minutes: PropTypes.number,
    pages: PropTypes.number,
    activeDays: PropTypes.number,
  }),
  paceEta: PropTypes.shape({
    label: PropTypes.string,
    pagesPerDay: PropTypes.number,
  }),
  monthlyBooks: PropTypes.object,
  annualBooks: PropTypes.object,
  allTimeBooks: PropTypes.object,
  monthlyGames: PropTypes.object,
  annualGames: PropTypes.object,
  allTimeGames: PropTypes.object,
  hasGames: PropTypes.bool,
  goals: PropTypes.object,
  lastFinished: PropTypes.object,
  sessionUnavailable: PropTypes.bool,
  currentYear: PropTypes.number,
};

export default HomeAlmanacSection;
