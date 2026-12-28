import React, { Suspense, lazy, useState, useEffect, useMemo, useRef } from 'react';
import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import DiarySelect from '../../components/ui/DiarySelect';
import { DiarySheetModal, DiaryConfirmSheet } from '../../components/ui/DiarySheetModal';
import { DiaryBookCover } from '../../components/ui/DiaryBookCover';
import { DiaryGameCover } from '../../components/ui/DiaryGameCover';
import { DiaryShell, useDiaryToast } from '../../components/diary/DiaryShell';
import { CalendarCoverStamp, resolveCalendarCoverUrl } from '../../components/calendar/CalendarCoverStamp';
import { useAuth } from '../../context/AuthContext';
import { useDiaryTheme } from '../../context/DiaryThemeContext';
import { getBookStableId } from '../../components/library/bookSpinePalette';
import { recordClientError } from '../../lib/errorTelemetry';
import {
  watchPublicBooks,
  watchPublicGames,
  watchJournalEntries,
  getAllSessions,
  deleteSession,
  filterDeletedSessions,
  resolveSessionMediaLink,
  getCachedPrivateBooks,
  getCachedPrivateGames,
  getCachedJournalEntries,
} from '../../lib/db';
import { useDiarySessions } from '../../hooks/useDiarySessions';
import {
  DEFAULT_TIMEZONE,
  toLocalDateKey,
  getCurrentLocalDateKey,
  formatDurationMinutes,
} from '../../domain/dates';
import {
  buildCalendarMonthModel,
  isDailyActivitySession,
} from '../../domain/selectors/calendarMonthModel';
import {
  BsCalendar3,
  BsChevronLeft,
  BsChevronRight,
  BsClock,
  BsBookmarkCheck,
  BsCloudArrowUp,
  BsArrowUpRight,
  BsJournalText,
  BsPlusLg,
  BsTrash3,
  BsUpload,
} from 'react-icons/bs';

const LogPastSessionSheet = lazy(() => import('../../components/diary/LogPastSessionSheet'));

const TRACKER_CATEGORIES = ['Reading', 'Books', 'Notes', 'Games'];
const CALENDAR_LENSES = [
  { id: 'sessions', label: 'Sessions' },
  { id: 'finished', label: 'Finished' },
  { id: 'started', label: 'Started' },
  { id: 'notes', label: 'Notes' },
];

export default function CalendarPage({ darkMode, setDarkMode }) {
  const { user } = useAuth();
  const notify = useDiaryToast();
  const { calendarMode, setCalendarMode } = useDiaryTheme();
  const isNative = typeof window !== 'undefined' && Boolean(window.Capacitor?.isNativePlatform?.());

  const cachedBooks = user?.uid ? getCachedPrivateBooks(user.uid) : null;
  const cachedGames = user?.uid ? getCachedPrivateGames(user.uid) : null;
  const [books, setBooks] = useState(() => cachedBooks || []);
  const [games, setGames] = useState(() => cachedGames || []);
  const [booksLoaded, setBooksLoaded] = useState(() => Boolean(cachedBooks));
  const [gamesLoaded, setGamesLoaded] = useState(() => Boolean(cachedGames));
  const [journalEntries, setJournalEntries] = useState(
    () => (user?.uid ? getCachedJournalEntries(user.uid) : null) || [],
  );
  const [legacySessions, setLegacySessions] = useState([]);
  const [pendingDeleteSession, setPendingDeleteSession] = useState(null);

  const { sessions: canonicalSessions, metadata: sessionMetadata, error: sessionError } = useDiarySessions();

  const [todayKey, setTodayKey] = useState(getCurrentLocalDateKey);
  useEffect(() => {
    const refreshToday = () => setTodayKey(getCurrentLocalDateKey());
    document.addEventListener('visibilitychange', refreshToday);
    const id = setInterval(refreshToday, 60_000);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', refreshToday);
    };
  }, []);

  const initialDate = useMemo(() => new Date(), []);
  const [currentYear, setCurrentYear] = useState(initialDate.getFullYear());
  const [currentMonth, setCurrentMonth] = useState(initialDate.getMonth());
  const [monthDirection, setMonthDirection] = useState('forward');

  const [mediaFilter, setMediaFilter] = useState('all'); // 'all' | 'books' | 'games'
  const [lens, setLens] = useState('sessions'); // 'sessions' | 'finished' | 'started' | 'notes'
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [dayModalOpen, setDayModalOpen] = useState(false);
  const [logPastOpen, setLogPastOpen] = useState(false);
  const [activeTracker, setActiveTracker] = useState('Reading');

  const [exportOpen, setExportOpen] = useState(false);
  const [exportRatio, setExportRatio] = useState('4:5');
  const [exportBackground, setExportBackground] = useState('midnight');
  const [exportPhoto, setExportPhoto] = useState(null);
  const [exportDestination, setExportDestination] = useState('downloads');
  const [exportError, setExportError] = useState('');
  const [exportNotice, setExportNotice] = useState('');
  const [exporting, setExporting] = useState(false);
  const exportPhotoInputRef = useRef(null);

  useEffect(() => {
    if (!user) return undefined;
    const unsubBooks = watchPublicBooks(user.uid, (data) => {
      setBooks(data);
      setBooksLoaded(true);
    });
    const unsubGames = watchPublicGames(user.uid, (data) => {
      setGames(data);
      setGamesLoaded(true);
    });
    const unsubJournal = watchJournalEntries(user.uid, (data) => setJournalEntries(Array.isArray(data) ? data : []));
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
        recordClientError('CalendarPage.loadLegacySessions', err);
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
    return filterDeletedSessions(Array.from(sessionMap.values()));
  }, [legacySessions, canonicalSessions]);

  const selectMonthAnchor = (nextYear, nextMonth) => {
    const prefix = `${nextYear}-${String(nextMonth + 1).padStart(2, '0')}-`;
    if (todayKey.startsWith(prefix)) {
      setSelectedDate(todayKey);
    } else {
      setSelectedDate(`${prefix}01`);
    }
  };

  const goToPrevMonth = () => {
    setMonthDirection('backward');
    const nextYear = currentMonth === 0 ? currentYear - 1 : currentYear;
    const nextMonth = currentMonth === 0 ? 11 : currentMonth - 1;
    setCurrentYear(nextYear);
    setCurrentMonth(nextMonth);
    selectMonthAnchor(nextYear, nextMonth);
  };

  const goToNextMonth = () => {
    setMonthDirection('forward');
    const nextYear = currentMonth === 11 ? currentYear + 1 : currentYear;
    const nextMonth = currentMonth === 11 ? 0 : currentMonth + 1;
    setCurrentYear(nextYear);
    setCurrentMonth(nextMonth);
    selectMonthAnchor(nextYear, nextMonth);
  };

  const goToToday = () => {
    const now = new Date();
    setMonthDirection(now.getTime() < new Date(currentYear, currentMonth, 1).getTime() ? 'backward' : 'forward');
    setCurrentYear(now.getFullYear());
    setCurrentMonth(now.getMonth());
    setSelectedDate(getCurrentLocalDateKey(DEFAULT_TIMEZONE));
  };

  const bookMap = useMemo(() => {
    const map = new Map();
    books.forEach((b) => {
      if (!b) return;
      const stableId = getBookStableId(b);
      if (stableId) map.set(String(stableId), b);
      if (b.id) map.set(String(b.id), b);
    });
    return map;
  }, [books]);

  const gameMap = useMemo(() => {
    const map = new Map();
    games.forEach((g) => {
      if (!g) return;
      const fallbackId = String(g.id || g.rawgId || g.title || '');
      if (fallbackId) map.set(fallbackId, g);
      if (g.id) map.set(String(g.id), g);
      if (g.rawgId) map.set(String(g.rawgId), g);
    });
    return map;
  }, [games]);

  const libraryLoaded = booksLoaded && gamesLoaded;

  const notesByDate = useMemo(() => {
    const map = new Map();
    journalEntries.forEach((entry) => {
      const dateStr = toLocalDateKey(entry.date || entry.createdAt);
      if (!dateStr) return;
      const arr = map.get(dateStr) || [];
      arr.push(entry);
      map.set(dateStr, arr);
    });
    return map;
  }, [journalEntries]);

  // DATA-05 / DATA-06: strictly exclude historical aggregates (isDailySession === false)
  const validDailySessions = useMemo(
    () => sessions.filter((s) => isDailyActivitySession(s)),
    [sessions],
  );

  const sessionsByDate = useMemo(() => {
    const map = new Map();

    sessions.forEach((s) => {
      if (s.isDailySession === false) return;
      if (/^bookmory_/i.test(s.id || '') || s.source === 'bookmory') return;

      // Retained reference for legacy compatibility: s.startedAt ? s.startedAt.split('T')[0] : s.date
      const dateStr = toLocalDateKey(s.startedAt, DEFAULT_TIMEZONE) || toLocalDateKey(s.date, DEFAULT_TIMEZONE);
      if (!dateStr) return;

      const resolved = resolveSessionMediaLink(s, { bookMap, gameMap, libraryLoaded });
      const isBook = resolved.mediaType === 'book';
      const mediaType = resolved.mediaType;

      if (mediaFilter === 'books' && mediaType !== 'book') return;
      if (mediaFilter === 'games' && mediaType !== 'game') return;

      const item = resolved.item;
      const itemTitle = resolved.title;
      const itemCover = resolveCalendarCoverUrl(item, mediaType, s.itemCover);

      const enrichedSession = {
        ...s,
        fromPage: s.fromPage ?? s.startPage,
        toPage: s.toPage ?? s.endPage,
        minutes: s.minutes ?? (s.activeSeconds === undefined ? 0 : Math.round(Number(s.activeSeconds) / 60)),
        mediaType,
        itemTitle,
        itemCover,
        itemBook: isBook ? item : null,
        itemAuthor: item?.author || '',
        itemPlatform: item?.platform || '',
        itemId: resolved.mediaId,
        itemExists: resolved.exists,
        isOrphan: resolved.isOrphan,
        detailUrl: resolved.detailUrl,
      };

      const existing = map.get(dateStr) || [];
      existing.push(enrichedSession);
      map.set(dateStr, existing);
    });

    return map;
  }, [sessions, bookMap, gameMap, libraryLoaded, mediaFilter]);

  const monthModel = useMemo(
    () =>
      buildCalendarMonthModel({
        year: currentYear,
        month: currentMonth,
        books,
        games,
        sessions: validDailySessions,
        journalEntries,
        mediaFilter,
        lens,
        timezone: DEFAULT_TIMEZONE,
        todayKey,
      }),
    [currentYear, currentMonth, books, games, validDailySessions, journalEntries, mediaFilter, lens, todayKey],
  );

  const { colophon } = monthModel;
  const monthName = monthModel.monthLabel;

  const selectedCell = useMemo(() => {
    if (!selectedDate) return null;
    return monthModel.cells.find((c) => c.dateKey === selectedDate) || null;
  }, [monthModel.cells, selectedDate]);

  const selectedDaySessions = useMemo(() => {
    if (!selectedDate) return [];
    return sessionsByDate.get(selectedDate) || [];
  }, [selectedDate, sessionsByDate]);

  const selectedDayNotes = useMemo(() => {
    if (!selectedDate) return [];
    return notesByDate.get(selectedDate) || [];
  }, [selectedDate, notesByDate]);

  const selectedDayFinished = useMemo(() => {
    if (!selectedDate) return [];
    return selectedCell?.dayFinished || monthModel.finishedByDate.get(selectedDate) || [];
  }, [selectedCell, monthModel.finishedByDate, selectedDate]);

  const selectedDayStarted = useMemo(() => {
    if (!selectedDate) return [];
    return selectedCell?.dayStarted || monthModel.startedByDate.get(selectedDate) || [];
  }, [selectedCell, monthModel.startedByDate, selectedDate]);

  const colophonDelta = useMemo(() => {
    const { deltas } = colophon;
    if (!deltas) return null;
    const prevShort = String(deltas.prevMonthLabel || '').split(' ')[0] || '';
    if (!prevShort) return null;
    if (
      mediaFilter !== 'games' &&
      deltas.pagesDelta !== 0 &&
      (colophon.totalPages > 0 || deltas.prevPages > 0)
    ) {
      const sign = deltas.pagesDelta > 0 ? '+' : '-';
      return {
        label: `${sign}${Math.abs(deltas.pagesDelta)}p vs ${prevShort}`,
        positive: deltas.pagesDelta > 0,
      };
    }
    if (
      deltas.minutesDelta !== 0 &&
      (colophon.totalMinutes > 0 || deltas.prevMinutes > 0)
    ) {
      const sign = deltas.minutesDelta > 0 ? '+' : '-';
      return {
        label: `${sign}${formatDurationMinutes(Math.abs(deltas.minutesDelta))} vs ${prevShort}`,
        positive: deltas.minutesDelta > 0,
      };
    }
    return null;
  }, [colophon, mediaFilter]);

  const colophonStreakBadge = useMemo(() => {
    const isCurrentMonth = colophon.monthKey === todayKey.slice(0, 7);
    if (isCurrentMonth && colophon.currentStreak > 0) {
      return `${colophon.currentStreak}d streak`;
    }
    if (colophon.monthBestStreak > 0) {
      return `${colophon.monthBestStreak}d best streak`;
    }
    return null;
  }, [colophon.monthKey, colophon.currentStreak, colophon.monthBestStreak, todayKey]);

  const selectedDayDisplay = useMemo(() => {
    if (!selectedDate) return '';
    return new Date(`${selectedDate}T00:00:00`).toLocaleDateString(undefined, {
      month: 'long',
      day: 'numeric',
      weekday: 'short',
    });
  }, [selectedDate]);

  const trackerSummaryLine = useMemo(() => {
    const bookSessions = selectedDaySessions.filter((s) => s.mediaType === 'book');
    const gameSessions = selectedDaySessions.filter((s) => s.mediaType === 'game');
    const finishedBooks = selectedDayFinished.filter((item) => item.mediaType === 'book');
    const startedBooks = selectedDayStarted.filter((item) => item.mediaType === 'book');
    const finishedGames = selectedDayFinished.filter((item) => item.mediaType === 'game');
    const startedGames = selectedDayStarted.filter((item) => item.mediaType === 'game');

    if (activeTracker === 'Reading') {
      if (!bookSessions.length) {
        if (finishedBooks.length > 0) {
          return `Finished ${finishedBooks.map((b) => b.title).join(', ')}.`;
        }
        if (startedBooks.length > 0) {
          return `Started ${startedBooks.map((b) => b.title).join(', ')}.`;
        }
        return 'No reading logged on this day.';
      }
      const mins = Math.round(bookSessions.reduce((a, s) => a + (Number(s.minutes) || 0), 0));
      const pages = bookSessions.reduce((a, s) => a + (Number(s.pagesRead) || Math.max(0, (Number(s.toPage) || 0) - (Number(s.fromPage) || 0))), 0);
      return `${mins} min logged${pages > 0 ? ` · ${pages} pages read` : ''} across ${bookSessions.length} ${bookSessions.length === 1 ? 'session' : 'sessions'}.`;
    }
    if (activeTracker === 'Books') {
      const titles = [
        ...new Set([
          ...bookSessions.map((s) => s.itemTitle),
          ...finishedBooks.map((b) => b.title),
          ...startedBooks.map((b) => b.title),
        ]),
      ];
      return titles.length ? titles.join(', ') : 'No books tracked on this date.';
    }
    if (activeTracker === 'Notes') {
      if (!selectedDayNotes.length) return 'No private notes written on this date.';
      return selectedDayNotes.map((n) => n.title || n.body?.slice(0, 60)).join(' · ');
    }
    if (!gameSessions.length) {
      if (finishedGames.length > 0) {
        return `Finished ${finishedGames.map((g) => g.title).join(', ')}.`;
      }
      if (startedGames.length > 0) {
        return `Started ${startedGames.map((g) => g.title).join(', ')}.`;
      }
      return 'No gaming sessions logged on this date.';
    }
    const gMins = Math.round(gameSessions.reduce((a, s) => a + (Number(s.minutes) || 0), 0));
    const gTitles = [
      ...new Set([
        ...gameSessions.map((s) => s.itemTitle),
        ...finishedGames.map((g) => g.title),
        ...startedGames.map((g) => g.title),
      ]),
    ].join(', ');
    return `${gMins} min · ${gTitles}`;
  }, [activeTracker, selectedDaySessions, selectedDayNotes, selectedDayFinished, selectedDayStarted]);

  const hasSelectedDayActivity =
    selectedDaySessions.length > 0 ||
    selectedDayNotes.length > 0 ||
    selectedDayFinished.length > 0 ||
    selectedDayStarted.length > 0;

  const handleTrackerTabSelect = (name) => {
    setActiveTracker(name);
    if ((name === 'Reading' || name === 'Books') && mediaFilter === 'games') {
      setMediaFilter('all');
    } else if (name === 'Games' && mediaFilter === 'books') {
      setMediaFilter('all');
    }
  };

  const handleConfirmDeleteSession = async () => {
    if (!user || !pendingDeleteSession?.id) return;
    const target = pendingDeleteSession;
    setPendingDeleteSession(null);
    try {
      await deleteSession(user.uid, String(target.id), {
        bookId: target.mediaType === 'book' ? target.itemId : undefined,
        itemId: target.itemId,
        mediaId: target.mediaId || target.itemId,
        mediaType: target.mediaType,
      });
      setLegacySessions((prev) => prev.filter((s) => String(s.id) !== String(target.id)));
      notify('Session deleted.');
    } catch (err) {
      recordClientError('CalendarPage.deleteSession', err, { sessionId: target.id });
      notify(`Failed to delete session: ${err?.message || 'Try again.'}`);
    }
  };

  return (
    <DiaryShell title="Calendar" darkMode={darkMode} setDarkMode={setDarkMode}>
      {/* Compact Top Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-1.5">
          {['all', 'books', 'games'].map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setMediaFilter(f)}
              className="diary-press min-h-[44px] px-3.5 rounded-full text-xs font-bold capitalize"
              style={{
                background: mediaFilter === f ? 'var(--t-accent)' : 'var(--t-surface)',
                color: mediaFilter === f ? 'var(--t-on-accent)' : 'var(--t-ink)',
                border: mediaFilter === f ? '1px solid transparent' : 'var(--t-line)',
              }}
            >
              {f}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCalendarMode(calendarMode === 'bars' ? 'covers' : 'bars')}
            className="diary-press min-h-[44px] px-3.5 rounded-full text-xs font-bold"
            style={{
              background: 'var(--t-surface)',
              color: 'var(--t-ink)',
              border: 'var(--t-line)',
            }}
          >
            {calendarMode === 'bars' ? 'Show covers' : 'Show bars'}
          </button>

          <button
            type="button"
            onClick={() => {
              setExportOpen((o) => !o);
              setExportNotice('');
              setExportError('');
            }}
            className="diary-press min-h-[44px] px-3.5 rounded-full text-xs font-bold"
            style={{
              background: 'var(--t-surface)',
              color: 'var(--t-ink)',
              border: 'var(--t-line)',
            }}
            aria-expanded={exportOpen}
            aria-controls="calendar-export-panel"
          >
            {exportOpen ? 'Hide PNG' : 'Export PNG'}
          </button>
        </div>
      </div>

      {sessionError ? (
        <p role="alert" className="text-xs font-semibold mb-2" style={{ color: 'var(--t-danger)' }}>
          Sessions unavailable: {sessionError.code || sessionError.message}
        </p>
      ) : sessionMetadata?.hasPendingWrites ? (
        <p className="text-xs mb-2" style={{ color: 'var(--t-accent)' }} role="status">
          <BsCloudArrowUp className="inline-block mr-1" />
          Unsynced changes
        </p>
      ) : null}

      {/* Optional PNG Export Drawer */}
      {exportOpen && (
        <section
          id="calendar-export-panel"
          className="diary-paper-card mb-3 p-4 space-y-3"
          aria-label="Calendar export settings"
        >
          <div>
            <h3 className="diary-font-head text-base font-semibold">Save your activity calendar</h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--t-paper-muted)' }}>
              Create a high-resolution PNG with your book and game covers.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <p className="mb-1 text-xs font-semibold" style={{ color: 'var(--t-paper-muted)' }}>Image size</p>
              <DiarySelect label="Calendar image size" value={exportRatio} onChange={setExportRatio} options={[
                  { value: '1:1', label: 'Square · 1080 × 1080' },
                  { value: '4:5', label: 'Portrait · 1080 × 1350' },
                  { value: '9:16', label: 'Story · 1080 × 1920' },
                ]}
              />
            </div>
            <div>
              <p className="mb-1 text-xs font-semibold" style={{ color: 'var(--t-paper-muted)' }}>Background</p>
              <DiarySelect label="Calendar theme" value={exportBackground} onChange={setExportBackground} options={[
                  { value: 'midnight', label: 'Midnight editorial' },
                  { value: 'sunset', label: 'Golden-hour sunset' },
                  { value: 'editorial', label: 'Minimal warm paper' },
                  { value: 'lilac', label: 'Dreamy lilac' },
                ]}
              />
            </div>
          </div>
          <div
            className="calendar-share-preview"
            data-theme={exportBackground}
            style={
              exportPhoto
                ? {
                    backgroundImage: `linear-gradient(135deg,rgba(9,18,39,.72),rgba(9,18,39,.65)),url(${exportPhoto})`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                  }
                : undefined
            }
          >
            <p className="calendar-share-eyebrow">MY DIARY / YOUR MONTH IN STORIES</p>
            <p className="calendar-share-heading">{monthName}</p>
            <p className="calendar-share-subtitle">A little reading. A little gaming. A lot of memories.</p>
            <div className="calendar-share-sample">
              <span>MON</span><span>TUE</span><span>WED</span><span>THU</span><span>FRI</span><span>SAT</span><span>SUN</span>
            </div>
            <p className="calendar-share-hint">Full-size export includes dated cover thumbnails and activity counts.</p>
          </div>
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold" style={{ color: 'var(--t-paper-muted)' }}>
              Optional background photo
            </span>
            <input
              ref={exportPhotoInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-label="Optional background photo"
              className="sr-only"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (!file) { setExportPhoto(null); return; }
                if (file.size > 6 * 1024 * 1024) { setExportError('Choose a photo smaller than 6 MB.'); return; }
                if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setExportError('Please select a JPG, PNG or WebP photo.'); return; }
                try {
                  const data = await new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(String(reader.result));
                    reader.onerror = () => reject(new Error('Unable to read background photo'));
                    reader.readAsDataURL(file);
                  });
                  setExportPhoto(data);
                  setExportError('');
                } catch (error) {
                  recordClientError('CalendarPage.readExportPhoto', error);
                  setExportError(error.message);
                }
              }}
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => exportPhotoInputRef.current?.click()}
                className="diary-press min-h-[44px] px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5"
                style={{ background: 'rgba(127, 110, 95, 0.14)', color: 'var(--t-paper-ink)' }}
              >
                <BsUpload className="w-3.5 h-3.5" aria-hidden="true" />
                {exportPhoto ? 'Change photo' : 'Choose background photo'}
              </button>
              {exportPhoto && (
                <button
                  type="button"
                  onClick={() => setExportPhoto(null)}
                  className="diary-press min-h-[44px] px-3.5 rounded-full text-xs font-bold"
                  style={{
                    background: 'var(--t-danger-bg)',
                    color: 'var(--t-danger-paper)',
                    border: '1px solid var(--t-danger-border)',
                  }}
                >
                  Remove photo
                </button>
              )}
            </div>
          </div>
          {isNative && (
            <div>
              <p className="mb-1 text-xs font-semibold" style={{ color: 'var(--t-paper-muted)' }}>Save to</p>
              <DiarySelect
                label="Calendar save destination"
                value={exportDestination}
                onChange={setExportDestination}
                options={[
                  { value: 'downloads', label: 'Downloads / MyDiary' },
                  { value: 'gallery', label: 'Gallery / Pictures / MyDiary' },
                  { value: 'share', label: 'Share / Save As...' },
                ]}
              />
            </div>
          )}
          {exportError && (
            <p
              role="alert"
              className="rounded-xl px-3 py-2 text-xs font-semibold"
              style={{ background: 'var(--t-danger-bg)', color: 'var(--t-danger-paper)', border: '1px solid var(--t-danger-border)' }}
            >
              {exportError}
            </p>
          )}
          {exportNotice && (
            <p role="status" className="rounded-xl px-3 py-2 text-xs font-semibold" style={{ background: 'rgba(127,110,95,0.14)' }}>
              {exportNotice}
            </p>
          )}
          <button
            type="button"
            disabled={exporting}
            onClick={async () => {
              if (exporting) return;
              setExportError('');
              setExportNotice('');
              setExporting(true);
              try {
                const { exportCalendarPng } = await import('../../domain/calendarExport.js');
                const result = await exportCalendarPng({
                  year: currentYear,
                  month: currentMonth,
                  sessionsByDate,
                  ratio: exportRatio,
                  background: exportBackground,
                  photoDataUrl: exportPhoto,
                  destination: exportDestination,
                });
                setExportNotice(result?.message || 'PNG prepared.');
              } catch (e) {
                recordClientError('CalendarPage.exportPng', e);
                setExportError(e?.message || 'Could not export the calendar. Please try again.');
              } finally {
                setExporting(false);
              }
            }}
            className="diary-press min-h-[44px] w-full rounded-full font-bold text-sm disabled:opacity-50"
            style={{ background: 'var(--t-paper-accent)', color: 'var(--t-paper-on-accent)' }}
          >
            {exporting ? 'Preparing PNG...' : 'Download PNG'}
          </button>
        </section>
      )}

      {/* Mobile-Fit Paper Calendar Card (Fits comfortably at 360-390px) */}
      <section className="diary-paper-card p-2.5 sm:p-5 mb-3">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <h1 className="diary-font-head text-2xl sm:text-3xl font-semibold tracking-tight pl-1">
            {monthName}
          </h1>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={goToToday}
              className="diary-press min-h-[44px] px-3.5 rounded-full text-xs font-bold"
              style={{ background: 'rgba(127, 110, 95, 0.14)', color: 'var(--t-paper-ink)' }}
            >
              Today
            </button>
            <button
              type="button"
              aria-label="Previous month"
              onClick={goToPrevMonth}
              className="diary-press min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center"
              style={{ background: 'rgba(127, 110, 95, 0.14)', color: 'var(--t-paper-ink)' }}
            >
              <BsChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Next month"
              onClick={goToNextMonth}
              className="diary-press min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center"
              style={{ background: 'rgba(127, 110, 95, 0.14)', color: 'var(--t-paper-ink)' }}
            >
              <BsChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tactile 4-pill Calendar Lens bar */}
        <div
          role="group"
          aria-label="Calendar lens"
          className="grid grid-cols-4 gap-1 p-1 rounded-full mb-3"
          style={{
            background: 'var(--t-paper-input-bg)',
            border: '1px solid var(--t-line-color)',
          }}
        >
          {CALENDAR_LENSES.map((item) => {
            const active = lens === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setLens(item.id)}
                className="diary-press min-h-[36px] sm:min-h-[38px] rounded-full text-[11px] sm:text-xs font-bold tracking-tight"
                style={{
                  background: active ? 'var(--t-paper-ink)' : 'transparent',
                  color: active ? 'var(--t-paper)' : 'var(--t-paper-muted)',
                }}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Weekday Headers */}
        <div className="grid grid-cols-7 text-center text-[11px] font-bold mb-1.5" style={{ color: 'var(--t-paper-muted)' }}>
          {monthModel.weekdays.map((wd) => (
            <span key={wd}>{wd}</span>
          ))}
        </div>

        {/* 7-Column Cover-First Phone-Fit Grid */}
        <div
          className={`diary-cal-grid diary-month-enter diary-month-${monthDirection} grid grid-cols-7 gap-[3px] sm:gap-1.5`}
          key={`${currentYear}-${currentMonth}`}
        >
          {monthModel.cells.map((cell) => {
            if (!cell.isInMonth) {
              return (
                <div
                  key={`pad-${cell.dateKey}`}
                  aria-hidden="true"
                  className={calendarMode === 'covers' ? 'min-h-[68px] sm:min-h-[86px]' : 'min-h-[52px] sm:min-h-[70px]'}
                />
              );
            }

            const day = cell.dayNumber;
            const dateKey = cell.dateKey;
            const daySessions = cell.daySessions;
            const dayNotes = cell.dayNotes;
            const isToday = cell.isToday;
            const isSelected = selectedDate === dateKey;
            const hasBook = cell.readingMinutes > 0 || daySessions.some((s) => s.mediaType === 'book');
            const hasGame = cell.gamingMinutes > 0 || daySessions.some((s) => s.mediaType === 'game');
            const primary = cell.lensItems[0] || null;
            const primaryIsLinkedMedia = Boolean(
              primary &&
                (primary.mediaType === 'book' || primary.mediaType === 'game') &&
                (lens !== 'notes' || primary.item || primary.coverUrl),
            );

            return (
              <button
                key={dateKey}
                type="button"
                onClick={() => setSelectedDate(dateKey)}
                aria-label={`${dateKey}: ${daySessions.length} recorded ${daySessions.length === 1 ? 'session' : 'sessions'}`}
                aria-pressed={isSelected}
                className={`diary-calendar-cell relative w-full rounded-[11px] pt-[3.5px] pb-1 px-0 sm:px-0.5 flex flex-col items-center justify-start gap-1 ${
                  calendarMode === 'covers' ? 'min-h-[68px] sm:min-h-[86px]' : 'min-h-[52px] sm:min-h-[70px]'
                }`}
                style={{
                  border: `1.5px solid ${isSelected ? 'var(--t-paper-accent)' : 'transparent'}`,
                  background: isSelected ? 'var(--t-paper-input-bg)' : 'transparent',
                  color: 'var(--t-paper-ink)',
                }}
              >
                {lens === 'sessions' && cell.streakBand !== 'none' && (
                  <span
                    aria-hidden="true"
                    className={`diary-cal-streak-band diary-cal-streak-band-${cell.streakBand}`}
                  />
                )}

                <span
                  className={`relative z-10 inline-flex items-center justify-center h-[18px] min-w-[18px] px-1 rounded-full text-[11px] diary-tabular leading-none ${
                    isToday || isSelected ? 'font-bold' : 'font-medium'
                  }`}
                  style={
                    isToday
                      ? {
                          border: '1.5px solid var(--t-paper-accent)',
                          color: 'var(--t-paper-accent)',
                          background: 'var(--t-paper)',
                        }
                      : undefined
                  }
                >
                  {day}
                </span>

                {calendarMode === 'covers' ? (
                  <span className="relative z-10 flex-1 flex items-center justify-center w-full">
                    {primaryIsLinkedMedia ? (
                      <CalendarCoverStamp
                        item={primary.item}
                        mediaType={primary.mediaType}
                        src={primary.coverUrl}
                        title={primary.title}
                        extraCount={Math.max(0, cell.lensItems.length - 1)}
                        secondaryItem={cell.lensItems[1]?.item || null}
                        isFinished={primary.isFinishedOnDay}
                        rating={primary.isFinishedOnDay ? primary.rating : null}
                        hasNotes={dayNotes.length > 0 && lens !== 'notes'}
                        dayIndex={cell.dayNumber}
                      />
                    ) : lens === 'notes' && cell.lensItems.length > 0 ? (
                      <span
                        className="diary-cal-stamp relative inline-flex flex-col items-center justify-center gap-0.5 w-[34px] h-[44px] sm:w-[44px] sm:h-[58px] rounded-[5px]"
                        style={{
                          background: 'var(--t-note-1)',
                          color: 'var(--t-note-ink)',
                        }}
                      >
                        <BsJournalText className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
                        {dayNotes.length > 1 && (
                          <span className="text-[8px] font-bold leading-none diary-tabular">
                            +{dayNotes.length - 1}
                          </span>
                        )}
                      </span>
                    ) : cell.lensItems.length === 0 && dayNotes.length > 0 ? (
                      <span
                        aria-hidden="true"
                        className="block w-[5px] h-[5px] rotate-45"
                        style={{ background: 'var(--t-paper-accent)' }}
                      />
                    ) : null}
                  </span>
                ) : (
                  <span className="relative z-10 flex items-end justify-center gap-0.5 h-[22px] sm:h-[30px] mt-auto">
                    {lens === 'notes' ? (
                      dayNotes.length > 0 && (
                        <BsJournalText
                          className="w-3.5 h-3.5 mb-0.5"
                          style={{ color: 'var(--t-paper-accent)' }}
                          aria-hidden="true"
                        />
                      )
                    ) : lens === 'finished' ? (
                      cell.dayFinished.length > 0 && (
                        <span
                          className="diary-wax-seal-mini inline-flex items-center justify-center w-4 h-4 rounded-full text-[9px] font-bold leading-none mb-0.5"
                          aria-hidden="true"
                        >
                          ★
                        </span>
                      )
                    ) : lens === 'started' ? (
                      cell.dayStarted.length > 0 && (
                        <span
                          className="block w-2 h-2 rounded-full mb-1"
                          style={{ background: 'var(--t-paper-accent)' }}
                          aria-hidden="true"
                        />
                      )
                    ) : (
                      <>
                        {hasBook && (
                          <span
                            className="diary-bar-grow block w-[6px] sm:w-[7px] rounded-t-[2px]"
                            style={{
                              height: `${Math.min(22, Math.max(7, Math.round(cell.readingMinutes / 3) + 6))}px`,
                              background: 'var(--t-chart-reading)',
                              animationDelay: `${Math.min(day * 12, 260)}ms`,
                            }}
                          />
                        )}
                        {hasGame && (
                          <span
                            className="diary-bar-grow block w-[6px] sm:w-[7px] rounded-t-[2px]"
                            style={{
                              height: `${Math.min(20, Math.max(6, Math.round(cell.gamingMinutes / 4) + 5))}px`,
                              background: 'var(--t-chart-gaming)',
                              animationDelay: `${Math.min(day * 12 + 50, 300)}ms`,
                            }}
                          />
                        )}
                        {!hasBook && !hasGame && cell.dayFinished.length > 0 && (
                          <span
                            className="diary-wax-seal-mini inline-flex items-center justify-center w-3.5 h-3.5 rounded-full text-[8px] font-bold leading-none mb-0.5"
                            aria-hidden="true"
                          >
                            ★
                          </span>
                        )}
                        {!hasBook && !hasGame && cell.dayFinished.length === 0 && dayNotes.length > 0 && (
                          <span
                            className="block w-[5px] h-[5px] rotate-45 mb-1"
                            style={{ background: 'var(--t-paper-accent)' }}
                            aria-hidden="true"
                          />
                        )}
                      </>
                    )}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Inline Month Colophon + Insights Bridge */}
        <div
          className="mt-3 pt-3 flex flex-wrap items-center justify-between gap-2.5"
          style={{ borderTop: '1px solid var(--t-line-color)' }}
        >
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs diary-tabular">
              <span className="font-bold" style={{ color: 'var(--t-paper-ink)' }}>
                {colophon.activeDays}/{colophon.daysInMonth} active days
                <span className="font-medium ml-1" style={{ color: 'var(--t-paper-muted)' }}>
                  ({colophon.activePct}%)
                </span>
              </span>
              {colophonStreakBadge && (
                <span
                  className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold leading-none"
                  style={{
                    background: 'var(--t-cal-streak-bg)',
                    color: 'var(--t-paper-accent)',
                    border: '1px solid var(--t-cal-streak-line)',
                  }}
                >
                  {colophonStreakBadge}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs diary-tabular" style={{ color: 'var(--t-paper-muted)' }}>
              <span>{formatDurationMinutes(colophon.totalMinutes)}</span>
              {colophon.totalPages > 0 && <span>· {colophon.totalPages} pages</span>}
              {colophonDelta && (
                <span
                  className="font-semibold"
                  style={{ color: colophonDelta.positive ? 'var(--t-delta-up)' : 'var(--t-paper-muted)' }}
                >
                  · {colophonDelta.label}
                </span>
              )}
            </div>
          </div>

          <Link
            to={`/app/insights?period=month&month=${colophon.monthKey}`}
            className="diary-press min-h-[38px] px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1 shrink-0"
            style={{
              background: 'var(--t-paper-input-bg)',
              color: 'var(--t-paper-accent)',
              border: '1px solid var(--t-line-color)',
            }}
          >
            Month Chronicle <BsArrowUpRight className="w-3 h-3" aria-hidden="true" />
          </Link>
        </div>
      </section>

      {/* Categorized Trackers Directly Below Calendar */}
      <section className="diary-paper-card p-4" aria-label="Daily categorized trackers">
        <div className="grid grid-cols-4 gap-1.5">
          {TRACKER_CATEGORIES.map((name) => {
            const active = activeTracker === name;
            return (
              <button
                key={name}
                type="button"
                onClick={() => handleTrackerTabSelect(name)}
                className="diary-press min-h-[44px] rounded-xl text-xs font-bold"
                style={{
                  background: active ? 'var(--t-paper-ink)' : 'rgba(127, 110, 95, 0.14)',
                  color: active ? 'var(--t-paper)' : 'var(--t-paper-ink)',
                }}
              >
                {name}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 mt-3.5">
          <h2 className="diary-font-head text-lg font-semibold">{selectedDayDisplay || 'Select a day'}</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLogPastOpen(true)}
              className="diary-press min-h-[44px] px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1"
              style={{ background: 'rgba(127, 110, 95, 0.14)', color: 'var(--t-paper-ink)' }}
            >
              <BsPlusLg className="w-3 h-3" aria-hidden="true" /> Log session
            </button>
            {hasSelectedDayActivity && (
              <button
                type="button"
                onClick={() => setDayModalOpen(true)}
                className="diary-press text-xs font-bold inline-flex items-center gap-1 underline underline-offset-4 min-h-[44px] px-1"
                style={{ color: 'var(--t-paper-accent)' }}
              >
                Day details <BsArrowUpRight aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <p className="text-sm mt-1 leading-relaxed">{trackerSummaryLine}</p>

        {(selectedDayFinished.length > 0 || selectedDayStarted.length > 0) && (
          <div
            className="mt-3 pt-3 flex flex-wrap gap-2"
            style={{ borderTop: '1px solid var(--t-line-color)' }}
          >
            {selectedDayFinished.map((entry) => {
              const coverSrc = resolveCalendarCoverUrl(entry.item, entry.mediaType, entry.coverUrl);
              const detailHref = entry.id
                ? `/app/${entry.mediaType === 'book' ? 'books' : 'games'}/${encodeURIComponent(entry.id)}`
                : null;
              const inner = (
                <>
                  {entry.mediaType === 'book' ? (
                    <DiaryBookCover
                      book={entry.item || { title: entry.title, cover: coverSrc, id: entry.id }}
                      src={coverSrc}
                      width={26}
                      height={38}
                      compact
                      showCrease={false}
                    />
                  ) : (
                    <DiaryGameCover
                      game={entry.item || { title: entry.title, cover: coverSrc }}
                      src={coverSrc}
                      alt={entry.title}
                      width={26}
                      height={38}
                      compact
                      showCaseEdge={false}
                      className="rounded shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-semibold leading-tight line-clamp-1">{entry.title}</p>
                    <p className="text-[11px] font-bold flex items-center gap-1 mt-0.5" style={{ color: 'var(--t-paper-accent)' }}>
                      <span
                        className="diary-wax-seal-mini inline-flex items-center justify-center w-3.5 h-3.5 rounded-full text-[8px] leading-none"
                        aria-hidden="true"
                      >
                        ★
                      </span>
                      Finished{entry.rating ? ` · ${entry.rating}★` : ''}
                    </p>
                  </div>
                </>
              );

              return detailHref ? (
                <Link
                  key={`fin-chip-${entry.mediaType}-${entry.id}`}
                  to={detailHref}
                  className="diary-press inline-flex items-center gap-2 rounded-xl px-2.5 py-1.5 max-w-full"
                  style={{ background: 'var(--t-paper-input-bg)', border: '1px solid var(--t-line-color)' }}
                >
                  {inner}
                </Link>
              ) : (
                <div
                  key={`fin-chip-${entry.mediaType}-${entry.id}`}
                  className="inline-flex items-center gap-2 rounded-xl px-2.5 py-1.5 max-w-full"
                  style={{ background: 'var(--t-paper-input-bg)', border: '1px solid var(--t-line-color)' }}
                >
                  {inner}
                </div>
              );
            })}

            {selectedDayStarted.map((entry) => {
              const coverSrc = resolveCalendarCoverUrl(entry.item, entry.mediaType, entry.coverUrl);
              const detailHref = entry.id
                ? `/app/${entry.mediaType === 'book' ? 'books' : 'games'}/${encodeURIComponent(entry.id)}`
                : null;
              const inner = (
                <>
                  {entry.mediaType === 'book' ? (
                    <DiaryBookCover
                      book={entry.item || { title: entry.title, cover: coverSrc, id: entry.id }}
                      src={coverSrc}
                      width={26}
                      height={38}
                      compact
                      showCrease={false}
                    />
                  ) : (
                    <DiaryGameCover
                      game={entry.item || { title: entry.title, cover: coverSrc }}
                      src={coverSrc}
                      alt={entry.title}
                      width={26}
                      height={38}
                      compact
                      showCaseEdge={false}
                      className="rounded shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-semibold leading-tight line-clamp-1">{entry.title}</p>
                    <p className="text-[11px] font-semibold mt-0.5" style={{ color: 'var(--t-paper-muted)' }}>
                      Started
                    </p>
                  </div>
                </>
              );

              return detailHref ? (
                <Link
                  key={`start-chip-${entry.mediaType}-${entry.id}`}
                  to={detailHref}
                  className="diary-press inline-flex items-center gap-2 rounded-xl px-2.5 py-1.5 max-w-full"
                  style={{ background: 'var(--t-paper-input-bg)', border: '1px solid var(--t-line-color)' }}
                >
                  {inner}
                </Link>
              ) : (
                <div
                  key={`start-chip-${entry.mediaType}-${entry.id}`}
                  className="inline-flex items-center gap-2 rounded-xl px-2.5 py-1.5 max-w-full"
                  style={{ background: 'var(--t-paper-input-bg)', border: '1px solid var(--t-line-color)' }}
                >
                  {inner}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Unified Portalled Day Detail Sheet (Sessions + Milestones + Private Notes + Backfill CTA) */}
      <DiarySheetModal
        isOpen={dayModalOpen && Boolean(selectedDate)}
        onClose={() => {
          if (pendingDeleteSession) {
            setPendingDeleteSession(null);
            return;
          }
          setDayModalOpen(false);
        }}
        title="Day Detail"
        subtitle={
          selectedDate
            ? `Activity on ${new Date(`${selectedDate}T00:00:00`).toLocaleDateString(undefined, {
                weekday: 'long',
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              })}`
            : ''
        }
        footer={
          <button
            type="button"
            onClick={() => {
              setDayModalOpen(false);
              setLogPastOpen(true);
            }}
            className="diary-press min-h-[44px] px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5"
            style={{ background: 'var(--t-paper-accent)', color: 'var(--t-paper-on-accent)' }}
          >
            <BsPlusLg className="w-3.5 h-3.5" aria-hidden="true" />
            Log session for this day
          </button>
        }
      >
        <div className="space-y-4">
          {!hasSelectedDayActivity ? (
            <div className="text-center py-8">
              <BsCalendar3 className="w-7 h-7 mx-auto mb-2 opacity-50" />
              <p className="text-sm font-semibold">No activity logged on this date</p>
            </div>
          ) : (
            <>
              {selectedDayFinished.length > 0 && (
                <div className="space-y-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--t-paper-muted)' }}>
                    Finished ({selectedDayFinished.length})
                  </p>
                  {selectedDayFinished.map((entry) => {
                    const isBook = entry.mediaType === 'book';
                    const coverSrc = resolveCalendarCoverUrl(entry.item, entry.mediaType, entry.coverUrl);
                    const detailUrl = entry.id
                      ? `/app/${isBook ? 'books' : 'games'}/${encodeURIComponent(entry.id)}`
                      : null;
                    return (
                      <div
                        key={`fin-${entry.mediaType}-${entry.id}`}
                        className="p-3.5 rounded-2xl flex items-center gap-3"
                        style={{ background: 'rgba(127, 110, 95, 0.1)' }}
                      >
                        {isBook ? (
                          <DiaryBookCover
                            book={entry.item || { title: entry.title, cover: coverSrc, id: entry.id }}
                            src={coverSrc}
                            width={44}
                            height={64}
                            compact
                          />
                        ) : (
                          <DiaryGameCover
                            game={entry.item || { title: entry.title, cover: coverSrc }}
                            src={coverSrc}
                            alt={entry.title}
                            width={44}
                            height={64}
                            compact
                            showCaseEdge={false}
                            className="rounded-lg shrink-0"
                          />
                        )}
                        <div className="flex-1 min-w-0">
                          {detailUrl ? (
                            <Link
                              to={detailUrl}
                              onClick={() => setDayModalOpen(false)}
                              className="diary-font-head font-semibold text-sm line-clamp-1 underline-offset-2 hover:underline"
                            >
                              {entry.title}
                            </Link>
                          ) : (
                            <p className="diary-font-head font-semibold text-sm leading-snug break-words">
                              {entry.title}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center gap-2 mt-1 text-xs" style={{ color: 'var(--t-paper-muted)' }}>
                            <span
                              className="inline-flex items-center gap-1 font-bold"
                              style={{ color: 'var(--t-paper-accent)' }}
                            >
                              <span
                                className="diary-wax-seal-mini inline-flex items-center justify-center w-3.5 h-3.5 rounded-full text-[8px] leading-none"
                                aria-hidden="true"
                              >
                                ★
                              </span>
                              Finished {isBook ? 'book' : 'game'}
                            </span>
                            {entry.rating > 0 && (
                              <span className="font-semibold diary-tabular">
                                · {entry.rating} ★
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {selectedDayStarted.length > 0 && (
                <div className="space-y-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--t-paper-muted)' }}>
                    Started ({selectedDayStarted.length})
                  </p>
                  {selectedDayStarted.map((entry) => {
                    const isBook = entry.mediaType === 'book';
                    const coverSrc = resolveCalendarCoverUrl(entry.item, entry.mediaType, entry.coverUrl);
                    const detailUrl = entry.id
                      ? `/app/${isBook ? 'books' : 'games'}/${encodeURIComponent(entry.id)}`
                      : null;
                    return (
                      <div
                        key={`start-${entry.mediaType}-${entry.id}`}
                        className="p-3.5 rounded-2xl flex items-center gap-3"
                        style={{ background: 'rgba(127, 110, 95, 0.1)' }}
                      >
                        {isBook ? (
                          <DiaryBookCover
                            book={entry.item || { title: entry.title, cover: coverSrc, id: entry.id }}
                            src={coverSrc}
                            width={44}
                            height={64}
                            compact
                          />
                        ) : (
                          <DiaryGameCover
                            game={entry.item || { title: entry.title, cover: coverSrc }}
                            src={coverSrc}
                            alt={entry.title}
                            width={44}
                            height={64}
                            compact
                            showCaseEdge={false}
                            className="rounded-lg shrink-0"
                          />
                        )}
                        <div className="flex-1 min-w-0">
                          {detailUrl ? (
                            <Link
                              to={detailUrl}
                              onClick={() => setDayModalOpen(false)}
                              className="diary-font-head font-semibold text-sm line-clamp-1 underline-offset-2 hover:underline"
                            >
                              {entry.title}
                            </Link>
                          ) : (
                            <p className="diary-font-head font-semibold text-sm leading-snug break-words">
                              {entry.title}
                            </p>
                          )}
                          <p className="text-xs mt-1" style={{ color: 'var(--t-paper-muted)' }}>
                            Started {isBook ? 'reading' : 'playing'}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {selectedDaySessions.length > 0 && (
                <div className="space-y-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--t-paper-muted)' }}>
                    Sessions ({selectedDaySessions.length})
                  </p>
                  {selectedDaySessions.map((session, sIdx) => {
                    const isBook = session.mediaType === 'book';
                    const detailUrl = session.detailUrl;
                    const reflectionText = session.notes || session.note || '';
                    return (
                      <div
                        key={session.id || sIdx}
                        className="p-3.5 rounded-2xl flex items-start gap-3"
                        style={{ background: 'rgba(127, 110, 95, 0.1)' }}
                      >
                        {isBook ? (
                          <DiaryBookCover
                            book={session.itemBook || { title: session.itemTitle, cover: session.itemCover, id: session.itemId }}
                            src={session.itemCover}
                            width={44}
                            height={64}
                            compact
                          />
                        ) : (
                          <DiaryGameCover
                            game={{ title: session.itemTitle, cover: session.itemCover }}
                            src={session.itemCover}
                            alt={session.itemTitle}
                            width={44}
                            height={64}
                            compact
                            showCaseEdge={false}
                            className="rounded-lg shrink-0"
                          />
                        )}
                        <div className="flex-1 min-w-0">
                          {detailUrl ? (
                            <Link
                              to={detailUrl}
                              onClick={() => setDayModalOpen(false)}
                              className="diary-font-head font-semibold text-sm line-clamp-1 underline-offset-2 hover:underline"
                            >
                              {session.itemTitle}
                            </Link>
                          ) : (
                            <p className="diary-font-head font-semibold text-sm leading-snug break-words">
                              <span>{session.itemTitle}</span>
                              {session.isOrphan && (
                                <span
                                  className="ml-1.5 text-[11px] font-sans font-medium"
                                  style={{ color: 'var(--t-paper-muted)' }}
                                >
                                  (deleted)
                                </span>
                              )}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs" style={{ color: 'var(--t-paper-muted)' }}>
                            {session.minutes > 0 && (
                              <span className="inline-flex items-center gap-1">
                                <BsClock className="w-3 h-3" /> {Math.round(session.minutes)} min
                              </span>
                            )}
                            {isBook && session.fromPage !== undefined && session.toPage !== undefined && (
                              <span className="inline-flex items-center gap-1">
                                <BsBookmarkCheck className="w-3 h-3" /> p. {session.fromPage} → {session.toPage}
                              </span>
                            )}
                          </div>
                          {reflectionText && (
                            <p className="text-xs italic mt-2 opacity-90">&ldquo;{reflectionText}&rdquo;</p>
                          )}
                        </div>
                        {session.id && (
                          <button
                            type="button"
                            onClick={() => setPendingDeleteSession(session)}
                            aria-label={`Delete session for ${session.itemTitle}`}
                            title="Delete session"
                            className="diary-press min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center shrink-0 self-center cursor-pointer"
                            style={{
                              background: 'var(--t-danger-bg)',
                              color: 'var(--t-danger-paper)',
                              border: '1px solid var(--t-danger-border)',
                            }}
                          >
                            <BsTrash3 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {selectedDayNotes.length > 0 && (
                <div className="space-y-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--t-paper-muted)' }}>
                    Private notes ({selectedDayNotes.length})
                  </p>
                  {selectedDayNotes.map((note) => (
                    <div
                      key={note.id}
                      className="p-3.5 rounded-2xl"
                      style={{ background: 'rgba(127, 110, 95, 0.1)', border: '1px solid var(--t-line-color)' }}
                    >
                      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--t-paper-muted)' }}>
                        <BsJournalText className="w-3 h-3" aria-hidden="true" />
                        {note.title || note.type || 'Note'}
                      </div>
                      <p className="text-xs leading-relaxed whitespace-pre-line">{note.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </DiarySheetModal>

      <DiaryConfirmSheet
        isOpen={Boolean(pendingDeleteSession)}
        title="Delete this session?"
        message={`Delete the session for "${pendingDeleteSession?.itemTitle || 'this item'}" on ${selectedDate}? It will be removed from your calendar and insights.`}
        confirmLabel="Delete session"
        destructive
        onConfirm={handleConfirmDeleteSession}
        onCancel={() => setPendingDeleteSession(null)}
      />

      <Suspense fallback={null}>
        {logPastOpen && (
          <LogPastSessionSheet
            isOpen={logPastOpen}
            onClose={() => setLogPastOpen(false)}
            books={books}
            games={games}
            defaultDate={selectedDate}
            defaultMediaType={activeTracker === 'Games' ? 'game' : 'book'}
            onSaved={(_sessionData, warning) => notify(warning || 'Past session saved to calendar.')}
          />
        )}
      </Suspense>
    </DiaryShell>
  );
}

CalendarPage.propTypes = {
  darkMode: PropTypes.bool.isRequired,
  setDarkMode: PropTypes.func.isRequired,
};
