import React, { useCallback, useState, useEffect, useMemo } from 'react';
import PropTypes from 'prop-types';
import { useNavigate } from 'react-router-dom';
import { BsCloudArrowUp } from 'react-icons/bs';
import { DiaryShell, useDiaryToast } from '../../components/diary/DiaryShell';
import HomeHighlights, { HomeRecentActivity } from '../../components/home/HomeHighlights';
import HomeAlmanacSection from '../../components/home/HomeAlmanacSection';
import { BookQuickPeekSheet } from '../../components/library/BookQuickPeekSheet';
import { DiaryConfirmSheet } from '../../components/ui/DiarySheetModal';
import { useAuth } from '../../context/AuthContext';
import { useTimer } from '../../context/TimerContext';
import {
  watchPublicBooks,
  watchPublicGames,
  getAllSessions,
  deleteBook,
  filterDeletedSessions,
  getCachedPrivateBooks,
  getCachedPrivateGames,
} from '../../lib/db';
import { useDiarySessions } from '../../hooks/useDiarySessions';
import { useBookmoryHistory } from '../../hooks/useBookmoryHistory';
import { useReadingGoals } from '../../hooks/useReadingGoals';
import { DEFAULT_TIMEZONE, toLocalDateKey, getCurrentLocalDateKey } from '../../domain/dates';
import {
  prepareChronicleContext,
  buildMonthlyChronicle,
  buildAnnualChronicle,
  buildAllTimeChronicle,
} from '../../domain/selectors/chronicleSelectors';
import { getBookCoverUrl, getBookStableId } from '../../components/library/bookSpinePalette';
import { recordClientError } from '../../lib/errorTelemetry';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MS_PER_DAY = 86_400_000;

function shiftDateKey(dateKey, deltaDays) {
  const dt = new Date(`${dateKey}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return null;
  return new Date(dt.getTime() + deltaDays * MS_PER_DAY).toISOString().slice(0, 10);
}

function getTimeGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export default function HomePage({ darkMode, setDarkMode }) {
  const { user } = useAuth();
  const { startTimer } = useTimer();
  const navigate = useNavigate();
  const notify = useDiaryToast();

  const uid = user?.uid || null;
  const [allBooks, setAllBooks] = useState(() => (uid ? getCachedPrivateBooks(uid) || [] : []));
  const [allGames, setAllGames] = useState(() => (uid ? getCachedPrivateGames(uid) || [] : []));
  const [legacySessions, setLegacySessions] = useState([]);
  const [loading, setLoading] = useState(() =>
    !(uid && getCachedPrivateBooks(uid) && getCachedPrivateGames(uid)),
  );
  const [peekBook, setPeekBook] = useState(null);
  const [pendingDeleteId, setPendingDeleteId] = useState(null);

  const activeBooks = useMemo(
    () => allBooks.filter((b) => b.status === 'reading' || b.status === 'rereading'),
    [allBooks],
  );
  const activeGames = useMemo(
    () =>
      allGames.filter((g) => {
        const s = g.status || (g.finishedOn ? 'finished' : 'playing');
        return s === 'playing' || s === 'replaying';
      }),
    [allGames],
  );

  const { sessions: canonicalSessions, loading: sessionLoading, metadata: sessionMetadata, error: sessionError } = useDiarySessions();
  const { aggregates: historicalAggregates } = useBookmoryHistory();
  const { goals } = useReadingGoals(uid);

  const [todayDateKey, setTodayDateKey] = useState(getCurrentLocalDateKey);
  useEffect(() => {
    const refreshToday = () => setTodayDateKey(getCurrentLocalDateKey());
    document.addEventListener('visibilitychange', refreshToday);
    const id = setInterval(refreshToday, 60_000);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', refreshToday);
    };
  }, []);

  useEffect(() => {
    if (!uid) return undefined;
    let booksLoaded = false;
    let gamesLoaded = false;

    const unsubBooks = watchPublicBooks(uid, (books) => {
      setAllBooks((prev) => (prev === books ? prev : books));
      booksLoaded = true;
      if (gamesLoaded) setLoading(false);
    });

    const unsubGames = watchPublicGames(uid, (games) => {
      setAllGames((prev) => (prev === games ? prev : games));
      gamesLoaded = true;
      if (booksLoaded) setLoading(false);
    });

    let active = true;
    getAllSessions(uid, { legacyOnly: true })
      .then((all) => {
        if (active && Array.isArray(all)) {
          setLegacySessions((prev) => (prev === all ? prev : all));
        }
      })
      .catch((err) => {
        recordClientError('HomePage.getAllSessions', err);
      });

    return () => {
      active = false;
      unsubBooks();
      unsubGames();
    };
  }, [uid]);

  const liveSessions = useMemo(() => {
    const map = new Map();
    (legacySessions || []).forEach((s) => {
      if (s && s.id) map.set(String(s.id), s);
    });
    (canonicalSessions || []).forEach((s) => {
      if (s && s.id) map.set(String(s.id), s);
    });
    return filterDeletedSessions(Array.from(map.values()));
  }, [legacySessions, canonicalSessions]);

  const {
    todayStats,
    weekDays,
    weekSummary,
    currentStreak,
    paceEta,
    lastFinished,
    hasGamingActivity,
  } = useMemo(() => {
    let readingMinutes = 0;
    let pagesLogged = 0;
    let gamingMinutes = 0;
    let sessionCount = 0;
    let anyGameSessions = false;
    const activeDates = new Set();
    const weekReadingMinutesByDate = new Map();
    const weekPagesByDate = new Map();
    let totalBookPagesRecent = 0;
    const bookDaysRecent = new Set();

    // Current week (Sun..Sat) date keys
    const now = new Date();
    const startOfWeek = new Date(now);
    startOfWeek.setDate(now.getDate() - now.getDay());
    const rawDays = WEEKDAYS.map((label, i) => {
      const d = new Date(startOfWeek);
      d.setDate(startOfWeek.getDate() + i);
      const key = toLocalDateKey(d);
      return {
        label,
        key,
        isToday: key === todayDateKey,
      };
    });
    const weekKeySet = new Set(rawDays.map((d) => d.key));

    (liveSessions || []).forEach((s) => {
      if (s.isDailySession === false) return;
      if (/^bookmory_/i.test(s.id || '') || s.source === 'bookmory') return;
      const dateStr = toLocalDateKey(s.date || s.startedAt);
      if (!dateStr) return;
      activeDates.add(dateStr);

      const isBook = s.mediaType
        ? s.mediaType === 'book'
        : s.fromPage !== undefined || s.pagesRead !== undefined;
      if (!isBook) anyGameSessions = true;

      const durationMins = s.durationMinutes ?? s.minutes ?? (s.activeSeconds ? Math.round(s.activeSeconds / 60) : 0);
      const pages = typeof s.pagesRead === 'number'
        ? s.pagesRead
        : s.endPage !== undefined && s.startPage !== undefined
          ? Math.max(0, Number(s.endPage) - Number(s.startPage))
          : s.toPage !== undefined && s.fromPage !== undefined
            ? Math.max(0, Number(s.toPage) - Number(s.fromPage))
            : 0;

      if (isBook && pages > 0) {
        totalBookPagesRecent += pages;
        bookDaysRecent.add(dateStr);
      }

      if (isBook && weekKeySet.has(dateStr)) {
        weekReadingMinutesByDate.set(dateStr, (weekReadingMinutesByDate.get(dateStr) || 0) + durationMins);
        weekPagesByDate.set(dateStr, (weekPagesByDate.get(dateStr) || 0) + pages);
      }

      if (dateStr === todayDateKey) {
        sessionCount += 1;
        if (isBook) {
          readingMinutes += durationMins;
          pagesLogged += pages;
        } else {
          gamingMinutes += durationMins;
        }
      }
    });

    const daysWithActive = rawDays.map((day) => ({
      ...day,
      active: activeDates.has(day.key),
    }));
    const days = daysWithActive.map((day, idx) => ({
      ...day,
      connectLeft: idx > 0 && daysWithActive[idx - 1].active,
      connectRight: idx < daysWithActive.length - 1 && daysWithActive[idx + 1].active,
    }));

    let weekMinutes = 0;
    let weekPages = 0;
    let weekActiveDays = 0;
    rawDays.forEach((day) => {
      const m = weekReadingMinutesByDate.get(day.key) || 0;
      const p = weekPagesByDate.get(day.key) || 0;
      weekMinutes += m;
      weekPages += p;
      if (m > 0 || p > 0) weekActiveDays += 1;
    });

    // Live current streak computed strictly from daily sessions
    let streak = 0;
    if (todayDateKey && activeDates.size > 0) {
      let cursor = activeDates.has(todayDateKey) ? todayDateKey : shiftDateKey(todayDateKey, -1);
      while (cursor && activeDates.has(cursor)) {
        streak += 1;
        cursor = shiftDateKey(cursor, -1);
        if (streak > 10_000) break;
      }
    }

    // Estimated finish date for first active book
    let eta = null;
    const firstActive = activeBooks[0];
    if (firstActive && Number(firstActive.pages) > 0 && bookDaysRecent.size > 0) {
      const remaining = Math.max(0, Number(firstActive.pages) - (Number(firstActive.currentPage) || 0));
      const pagesPerDay = totalBookPagesRecent / Math.max(1, bookDaysRecent.size);
      if (pagesPerDay > 0 && remaining > 0) {
        const daysLeft = Math.ceil(remaining / pagesPerDay);
        const target = new Date();
        target.setDate(target.getDate() + daysLeft);
        eta = {
          label: new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(target),
          pagesPerDay: Math.round(pagesPerDay),
        };
      }
    }

    const completed = allBooks.filter((b) => b.status === 'completed');
    const sortedFinished = completed
      .slice()
      .sort(
        (a, b) =>
          Date.parse(b.dateFinished || b.finishedOn || 0) - Date.parse(a.dateFinished || a.finishedOn || 0),
      );

    return {
      todayStats: { readingMinutes, pagesLogged, gamingMinutes, sessionCount },
      weekDays: days,
      weekSummary: { minutes: weekMinutes, pages: weekPages, activeDays: weekActiveDays },
      currentStreak: streak,
      paceEta: eta,
      lastFinished: sortedFinished[0] || null,
      hasGamingActivity: anyGameSessions,
    };
  }, [liveSessions, todayDateKey, activeBooks, allBooks]);

  const currentYear = Number(String(todayDateKey || '').slice(0, 4)) || new Date().getFullYear();
  const currentMonthKey = String(todayDateKey || '').slice(0, 7) || `${currentYear}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
  const hasGames = allGames.length > 0 || hasGamingActivity;

  const {
    monthlyBooks,
    annualBooks,
    allTimeBooks,
    monthlyGames,
    annualGames,
    allTimeGames,
  } = useMemo(() => {
    const preparedContext = prepareChronicleContext({
      books: allBooks,
      games: allGames,
      sessions: liveSessions,
      timezone: DEFAULT_TIMEZONE,
    });
    const mBooks = buildMonthlyChronicle({
      books: allBooks,
      games: allGames,
      sessions: liveSessions,
      goals,
      monthKey: currentMonthKey,
      scope: 'books',
      timezone: DEFAULT_TIMEZONE,
      todayKey: todayDateKey,
      preparedContext,
    });
    const aBooks = buildAnnualChronicle({
      books: allBooks,
      games: allGames,
      sessions: liveSessions,
      historicalAggregates,
      goals,
      year: currentYear,
      scope: 'books',
      timezone: DEFAULT_TIMEZONE,
      todayKey: todayDateKey,
      preparedContext,
    });
    const tBooks = buildAllTimeChronicle({
      books: allBooks,
      games: allGames,
      sessions: liveSessions,
      historicalAggregates,
      scope: 'books',
      timezone: DEFAULT_TIMEZONE,
      todayKey: todayDateKey,
      preparedContext,
    });

    if (!hasGames) {
      return {
        monthlyBooks: mBooks,
        annualBooks: aBooks,
        allTimeBooks: tBooks,
        monthlyGames: null,
        annualGames: null,
        allTimeGames: null,
      };
    }

    return {
      monthlyBooks: mBooks,
      annualBooks: aBooks,
      allTimeBooks: tBooks,
      monthlyGames: buildMonthlyChronicle({
        books: allBooks,
        games: allGames,
        sessions: liveSessions,
        goals,
        monthKey: currentMonthKey,
        scope: 'games',
        timezone: DEFAULT_TIMEZONE,
        todayKey: todayDateKey,
        preparedContext,
      }),
      annualGames: buildAnnualChronicle({
        books: allBooks,
        games: allGames,
        sessions: liveSessions,
        historicalAggregates,
        goals,
        year: currentYear,
        scope: 'games',
        timezone: DEFAULT_TIMEZONE,
        todayKey: todayDateKey,
        preparedContext,
      }),
      allTimeGames: buildAllTimeChronicle({
        books: allBooks,
        games: allGames,
        sessions: liveSessions,
        historicalAggregates,
        scope: 'games',
        timezone: DEFAULT_TIMEZONE,
        todayKey: todayDateKey,
        preparedContext,
      }),
    };
  }, [allBooks, allGames, liveSessions, historicalAggregates, goals, currentMonthKey, currentYear, todayDateKey, hasGames]);

  const handleContinueBook = useCallback((book) => {
    startTimer({
      mediaType: 'book',
      itemId: getBookStableId(book),
      itemTitle: book.title,
      itemAuthor: book.author || '',
      itemCover: getBookCoverUrl(book, 'M'),
      fromPage: book.currentPage || 0,
      totalPages: book.pages || null,
    });
  }, [startTimer]);

  const handleContinueGame = useCallback((game) => {
    startTimer({
      mediaType: 'game',
      itemId: String(game.id || game.rawgId || game.title),
      itemTitle: game.title,
      itemCover: game.cover || '',
      fromHours: game.hoursPlayed || 0,
    });
  }, [startTimer]);

  const handleConfirmDeleteBook = async () => {
    if (!pendingDeleteId || !user?.uid) return;
    const id = pendingDeleteId;
    setPendingDeleteId(null);
    try {
      await deleteBook(user.uid, id);
      notify('Book removed from your shelves.');
    } catch (err) {
      recordClientError('HomePage.deleteBook', err, { bookId: id });
      notify(`Could not delete book: ${err?.message || 'Try again.'}`);
    }
  };

  const displayName = user?.displayName || (user?.email ? user.email.split('@')[0] : 'Reader');
  const todayDisplay = sessionError || sessionLoading ? '—' : `${todayStats.readingMinutes} min`;
  const todayPagesLabel = sessionError || sessionLoading
    ? '—'
    : todayStats.pagesLogged > 0
      ? `${todayStats.pagesLogged} pages`
      : todayStats.readingMinutes > 0
        ? 'Timed session'
        : 'No session yet';
  const bestStreak = Math.max(currentStreak, Number(allTimeBooks?.totals?.bestStreak?.length) || 0);

  return (
    <DiaryShell title="My Library" darkMode={darkMode} setDarkMode={setDarkMode}>
      {/* Greeting Header */}
      <div className="mb-4">
        <div className="flex items-center justify-between gap-2">
          <div className="text-sm font-medium" style={{ color: 'var(--t-muted)' }}>
            {getTimeGreeting()}, {displayName}
          </div>
          {sessionError ? (
            <span role="alert" className="text-xs font-semibold" style={{ color: 'var(--t-danger)' }}>
              Sessions unavailable
            </span>
          ) : sessionMetadata?.hasPendingWrites ? (
            <span className="text-xs font-semibold" style={{ color: 'var(--t-accent)' }} role="status">
              <BsCloudArrowUp className="inline-block mr-1" />
              Syncing
            </span>
          ) : null}
        </div>
        <h1 className="diary-font-head text-[30px] sm:text-[34px] leading-[1.15] font-semibold mt-0.5">
          Continue reading
        </h1>
      </div>

      {/* Tier 1: Continue Reading Carousel + Interactive Preview Bookshelf + Active Games */}
      <HomeHighlights
        books={activeBooks}
        allBooks={allBooks}
        allGames={allGames}
        games={activeGames}
        sessions={liveSessions}
        loading={loading}
        onRead={handleContinueBook}
        onPlay={handleContinueGame}
        onPeekBook={setPeekBook}
        activeBookId={peekBook ? getBookStableId(peekBook) : null}
        showRecentActivity={false}
      />

      {/* Tier 2 & Tier 3: Reading Pulse, Editorial Almanac, Last Finished & Rewind, Shelf Index, Gaming Pulse */}
      <HomeAlmanacSection
        weekDays={weekDays}
        currentStreak={currentStreak}
        bestStreak={bestStreak}
        todayDisplay={todayDisplay}
        todayPagesLabel={todayPagesLabel}
        todayMinutes={todayStats.readingMinutes}
        dailyGoalMinutes={goals.dailyMinutes}
        weekSummary={weekSummary}
        paceEta={paceEta}
        monthlyBooks={monthlyBooks}
        annualBooks={annualBooks}
        allTimeBooks={allTimeBooks}
        monthlyGames={monthlyGames}
        annualGames={annualGames}
        allTimeGames={allTimeGames}
        hasGames={hasGames}
        goals={goals}
        lastFinished={lastFinished}
        sessionUnavailable={Boolean(sessionError || sessionLoading)}
        currentYear={currentYear}
      />

      {/* Tier 4: Continuity & Recent Log */}
      <HomeRecentActivity
        books={allBooks}
        games={allGames}
        sessions={liveSessions}
        loading={loading}
      />

      <BookQuickPeekSheet
        book={peekBook}
        isOpen={Boolean(peekBook)}
        onClose={() => setPeekBook(null)}
        onStartReading={handleContinueBook}
        onEdit={(book) => navigate(`/app/library/books?edit=${encodeURIComponent(getBookStableId(book))}`)}
        onDelete={(id) => setPendingDeleteId(id)}
      />

      <DiaryConfirmSheet
        isOpen={Boolean(pendingDeleteId)}
        title="Delete this book?"
        message="This will remove the book from your personal shelves."
        confirmLabel="Delete book"
        destructive
        onConfirm={handleConfirmDeleteBook}
        onCancel={() => setPendingDeleteId(null)}
      />
    </DiaryShell>
  );
}

HomePage.propTypes = {
  darkMode: PropTypes.bool.isRequired,
  setDarkMode: PropTypes.func.isRequired,
};
