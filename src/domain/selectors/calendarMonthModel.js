/**
 * Pure domain model builder for the monthly Reading & Gaming Calendar.
 * Strictly excludes historical aggregates and multi-day imports from daily cells and streaks.
 */

import { DEFAULT_TIMEZONE, getCurrentLocalDateKey, toLocalDateKey } from '../dates.js';
import { normalizeBookStatus, normalizeGameStatus } from '../status.js';
import { recordedPages } from './readingPages.js';
import { getBookCoverUrl, getBookStableId } from '../../components/library/bookSpinePalette.js';

export const WEEKDAYS_MONDAY_FIRST = Object.freeze(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
export const WEEKDAYS_SUNDAY_FIRST = Object.freeze(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);

const MONTH_FULL_NAMES = Object.freeze([
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
]);

const MONTH_SHORT_NAMES = Object.freeze([
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
]);

const MS_PER_DAY = 86_400_000;

const round1 = (value) => Math.round((Number(value) || 0) * 10) / 10;

function formatDateParts(year, monthIndex, day) {
    return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function shiftDateKey(dateKey, deltaDays) {
    const dt = new Date(`${dateKey}T12:00:00Z`);
    if (Number.isNaN(dt.getTime())) return null;
    return new Date(dt.getTime() + deltaDays * MS_PER_DAY).toISOString().slice(0, 10);
}

function getSessionMinutes(session) {
    if (!session) return 0;
    if (session.activeSeconds !== undefined && session.activeSeconds !== null && Number.isFinite(Number(session.activeSeconds))) {
        return Math.max(0, Number(session.activeSeconds) / 60);
    }
    if (session.durationSeconds !== undefined && session.durationSeconds !== null && Number.isFinite(Number(session.durationSeconds))) {
        return Math.max(0, Number(session.durationSeconds) / 60);
    }
    return Math.max(0, Number(session.minutes) || 0);
}

function getPositiveRating(item) {
    const num = Number(item?.rating);
    return Number.isFinite(num) && num > 0 ? num : null;
}

function getGameCoverUrl(game) {
    if (!game) return '';
    return game.cover || game.coverUrl || '';
}

function pushMapArray(map, key, value) {
    if (!key) return;
    const list = map.get(key);
    if (list) list.push(value);
    else map.set(key, [value]);
}

function resolveSessionDateKey(session, timezone) {
    return toLocalDateKey(session.startedAt, timezone) || toLocalDateKey(session.date, timezone);
}

/**
 * Returns true strictly for genuine daily activity sessions.
 * Multi-day historical aggregates and Bookmory range summaries are always excluded.
 *
 * @param {Object} s
 * @returns {boolean}
 */
export function isDailyActivitySession(s) {
    if (!s || typeof s !== 'object') return false;
    if (s.isDailySession === false) return false;
    if (s.source === 'bookmory' || s.source === 'import_aggregate') return false;
    if (/^bookmory_/i.test(String(s.id || ''))) return false;
    return true;
}

function computeCurrentStreak(activeDateSet, todayKey) {
    if (!activeDateSet || activeDateSet.size === 0 || !todayKey) return 0;
    let cursor = activeDateSet.has(todayKey) ? todayKey : shiftDateKey(todayKey, -1);
    let streak = 0;
    while (cursor && activeDateSet.has(cursor)) {
        streak += 1;
        cursor = shiftDateKey(cursor, -1);
        if (streak > 10_000) break;
    }
    return streak;
}

function computeMonthBestStreak(monthDateKeys) {
    if (!monthDateKeys.length) return 0;
    const sorted = [...new Set(monthDateKeys)].sort();
    let best = 0;
    let current = 0;
    let prev = null;
    for (const key of sorted) {
        if (prev && shiftDateKey(prev, 1) === key) {
            current += 1;
        } else {
            current = 1;
        }
        if (current > best) best = current;
        prev = key;
    }
    return best;
}

function resolveItemCover(mediaType, item, fallback = '') {
    if (mediaType === 'book') {
        return getBookCoverUrl(item, 'M') || fallback || '';
    }
    if (mediaType === 'game') {
        return getGameCoverUrl(item) || fallback || '';
    }
    return fallback || '';
}

function buildLensItems({
    lens,
    daySessions,
    dayFinished,
    dayStarted,
    dayNotes,
}) {
    const finishedMap = new Map();
    for (const fin of dayFinished) {
        const key = `${fin.mediaType}:${fin.id}`;
        if (!finishedMap.has(key)) finishedMap.set(key, fin);
    }

    const startedSet = new Set();
    for (const st of dayStarted) {
        startedSet.add(`${st.mediaType}:${st.id}`);
    }

    const noteMediaSet = new Set();
    for (const note of dayNotes) {
        if (note.mediaType && note.linkedMediaId) {
            noteMediaSet.add(`${note.mediaType}:${note.linkedMediaId}`);
        }
    }

    const sessionByMediaKey = new Map();
    for (const sess of daySessions) {
        const key = `${sess.mediaType}:${sess.itemId || sess.id}`;
        if (!sessionByMediaKey.has(key)) {
            sessionByMediaKey.set(key, sess);
        }
    }

    if (lens === 'finished') {
        const items = [];
        const seen = new Set();
        for (const fin of dayFinished) {
            const key = `${fin.mediaType}:${fin.id}`;
            if (seen.has(key)) continue;
            seen.add(key);
            items.push({
                id: fin.id,
                mediaType: fin.mediaType,
                item: fin.item,
                title: fin.title,
                coverUrl: fin.coverUrl,
                session: sessionByMediaKey.get(key) || null,
                note: null,
                rating: fin.rating,
                isFinishedOnDay: true,
                isStartedOnDay: startedSet.has(key),
                isNoteDay: noteMediaSet.has(key),
            });
        }
        return items;
    }

    if (lens === 'started') {
        const items = [];
        const seen = new Set();
        for (const st of dayStarted) {
            const key = `${st.mediaType}:${st.id}`;
            if (seen.has(key)) continue;
            seen.add(key);
            const fin = finishedMap.get(key);
            items.push({
                id: st.id,
                mediaType: st.mediaType,
                item: st.item,
                title: st.title,
                coverUrl: st.coverUrl,
                session: sessionByMediaKey.get(key) || null,
                note: null,
                rating: fin?.rating ?? st.rating,
                isFinishedOnDay: Boolean(fin),
                isStartedOnDay: true,
                isNoteDay: noteMediaSet.has(key),
            });
        }
        return items;
    }

    if (lens === 'notes') {
        const items = [];
        for (const note of dayNotes) {
            const mediaKey = note.mediaType && note.linkedMediaId
                ? `${note.mediaType}:${note.linkedMediaId}`
                : null;
            const fin = mediaKey ? finishedMap.get(mediaKey) : null;
            items.push({
                id: note.linkedMediaId || note.id,
                mediaType: note.mediaType || 'note',
                item: note.item || null,
                title: note.title,
                coverUrl: note.coverUrl || '',
                session: mediaKey ? (sessionByMediaKey.get(mediaKey) || null) : null,
                note: note.entry,
                rating: fin?.rating ?? getPositiveRating(note.item),
                isFinishedOnDay: Boolean(fin),
                isStartedOnDay: Boolean(mediaKey && startedSet.has(mediaKey)),
                isNoteDay: true,
            });
        }
        return items;
    }

    // Default lens: 'sessions'
    // Unique items from daySessions PLUS any item finished on this day (so wax seals render even without a timer)
    const items = [];
    const seen = new Set();

    for (const sess of daySessions) {
        const id = sess.itemId || String(sess.id || '');
        const key = `${sess.mediaType}:${id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const fin = finishedMap.get(key);
        items.push({
            id,
            mediaType: sess.mediaType,
            item: sess.item || null,
            title: sess.itemTitle,
            coverUrl: sess.itemCover,
            session: sess,
            note: null,
            rating: fin?.rating ?? getPositiveRating(sess.item),
            isFinishedOnDay: Boolean(fin),
            isStartedOnDay: startedSet.has(key),
            isNoteDay: noteMediaSet.has(key),
        });
    }

    for (const fin of dayFinished) {
        const key = `${fin.mediaType}:${fin.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        items.push({
            id: fin.id,
            mediaType: fin.mediaType,
            item: fin.item,
            title: fin.title,
            coverUrl: fin.coverUrl,
            session: null,
            note: null,
            rating: fin.rating,
            isFinishedOnDay: true,
            isStartedOnDay: startedSet.has(key),
            isNoteDay: noteMediaSet.has(key),
        });
    }

    return items;
}

/**
 * Builds the complete pure domain model for a calendar month view.
 *
 * @param {Object} params
 * @param {number} [params.year]
 * @param {number} [params.month] 0-indexed month (0..11)
 * @param {Array<Object>} [params.books]
 * @param {Array<Object>} [params.games]
 * @param {Array<Object>} [params.sessions]
 * @param {Array<Object>} [params.journalEntries]
 * @param {'all'|'books'|'games'} [params.mediaFilter='all']
 * @param {'sessions'|'finished'|'started'|'notes'} [params.lens='sessions']
 * @param {string} [params.timezone=DEFAULT_TIMEZONE]
 * @param {string} [params.todayKey]
 * @param {'monday'|'sunday'} [params.weekStartsOn='monday'] Matches CalendarPage.jsx Monday-first convention by default
 * @returns {Object}
 */
export function buildCalendarMonthModel({
    year,
    month,
    books = [],
    games = [],
    sessions = [],
    journalEntries = [],
    mediaFilter = 'all',
    lens = 'sessions',
    timezone = DEFAULT_TIMEZONE,
    todayKey,
    weekStartsOn = 'monday',
} = {}) {
    const resolvedTodayKey = todayKey || getCurrentLocalDateKey(timezone);
    const resolvedYear = Number.isInteger(year) ? year : Number(resolvedTodayKey.slice(0, 4));
    const resolvedMonth = Number.isInteger(month) && month >= 0 && month <= 11
        ? month
        : Math.max(0, Math.min(11, Number(resolvedTodayKey.slice(5, 7)) - 1));

    const safeBooks = Array.isArray(books) ? books : [];
    const safeGames = Array.isArray(games) ? games : [];
    const safeSessions = Array.isArray(sessions) ? sessions : [];
    const safeJournal = Array.isArray(journalEntries) ? journalEntries : [];

    // Build lookup maps for books and games
    const bookMap = new Map();
    for (const book of safeBooks) {
        if (!book) continue;
        const stableId = getBookStableId(book);
        if (stableId) bookMap.set(String(stableId), book);
        if (book.id !== undefined && book.id !== null) bookMap.set(String(book.id), book);
        if (book.coverId !== undefined && book.coverId !== null) bookMap.set(String(book.coverId), book);
    }

    const gameMap = new Map();
    for (const game of safeGames) {
        if (!game) continue;
        if (game.id !== undefined && game.id !== null) gameMap.set(String(game.id), game);
        if (game.rawgId !== undefined && game.rawgId !== null) gameMap.set(String(game.rawgId), game);
    }

    // 1. Index valid daily sessions by date
    const sessionsByDate = new Map();
    const globalActiveDates = new Set();

    for (const s of safeSessions) {
        if (!isDailyActivitySession(s)) continue;
        const dateKey = resolveSessionDateKey(s, timezone);
        if (!dateKey) continue;

        const rawMediaId = s.libraryItemId ?? s.itemId ?? s.mediaId ?? s.bookId ?? s.gameId ?? null;
        const mediaId = rawMediaId !== null && String(rawMediaId).trim() !== '' ? String(rawMediaId) : null;
        const bookItem = mediaId ? (bookMap.get(mediaId) || null) : null;
        const gameItem = mediaId ? (gameMap.get(mediaId) || null) : null;

        let mediaType;
        if (s.mediaType === 'book' || s.mediaType === 'game') {
            mediaType = s.mediaType;
        } else if (bookItem && !gameItem) {
            mediaType = 'book';
        } else if (gameItem && !bookItem) {
            mediaType = 'game';
        } else if (s.fromPage !== undefined || s.startPage !== undefined || s.pagesRead !== undefined) {
            mediaType = 'book';
        } else {
            mediaType = 'book';
        }

        if (mediaFilter === 'books' && mediaType !== 'book') continue;
        if (mediaFilter === 'games' && mediaType !== 'game') continue;

        const item = mediaType === 'book' ? bookItem : gameItem;
        const canonicalId = item ? String(item.id ?? mediaId ?? '') : (mediaId || String(s.id || ''));
        const itemTitle = item?.title || s.itemTitle || (mediaType === 'book' ? 'Reading Session' : 'Game Session');
        const itemCover = resolveItemCover(mediaType, item, s.itemCover);
        const mins = getSessionMinutes(s);
        const pages = mediaType === 'book' ? recordedPages(s) : 0;

        const enriched = {
            ...s,
            dateKey,
            mediaType,
            itemId: canonicalId,
            item,
            itemTitle,
            itemCover,
            itemBook: mediaType === 'book' ? item : null,
            minutes: round1(mins),
            rawMinutes: mins,
            pages,
            fromPage: s.fromPage ?? s.startPage,
            toPage: s.toPage ?? s.endPage,
            detailUrl: canonicalId && item
                ? `/app/${mediaType === 'book' ? 'books' : 'games'}/${encodeURIComponent(canonicalId)}`
                : null,
        };

        pushMapArray(sessionsByDate, dateKey, enriched);
        globalActiveDates.add(dateKey);
    }

    // 2. Index finished items by date
    const finishedByDate = new Map();
    if (mediaFilter !== 'games') {
        for (const book of safeBooks) {
            if (!book || normalizeBookStatus(book.status) !== 'completed') continue;
            const finishedKey = toLocalDateKey(book.finishedOn || book.completedOn || book.dateFinished, timezone);
            if (!finishedKey) continue;
            const id = String(book.id ?? getBookStableId(book));
            pushMapArray(finishedByDate, finishedKey, {
                id,
                mediaType: 'book',
                item: book,
                title: book.title || 'Untitled Book',
                coverUrl: getBookCoverUrl(book, 'M'),
                rating: getPositiveRating(book),
                finishedOn: finishedKey,
                startedOn: toLocalDateKey(book.startedOn || book.startDate || book.startReadingDate, timezone),
            });
        }
    }
    if (mediaFilter !== 'books') {
        for (const game of safeGames) {
            if (!game || normalizeGameStatus(game.status) !== 'completed') continue;
            const finishedKey = toLocalDateKey(game.finishedOn || game.completedOn || game.dateFinished, timezone);
            if (!finishedKey) continue;
            const id = String(game.id ?? game.rawgId ?? game.title ?? '');
            pushMapArray(finishedByDate, finishedKey, {
                id,
                mediaType: 'game',
                item: game,
                title: game.title || 'Untitled Game',
                coverUrl: getGameCoverUrl(game),
                rating: getPositiveRating(game),
                finishedOn: finishedKey,
                startedOn: toLocalDateKey(game.startedOn || game.startDate, timezone),
            });
        }
    }

    // 3. Index started items by date
    const startedByDate = new Map();
    if (mediaFilter !== 'games') {
        for (const book of safeBooks) {
            if (!book) continue;
            const startedKey = toLocalDateKey(book.startedOn || book.startDate || book.startReadingDate, timezone);
            if (!startedKey) continue;
            const id = String(book.id ?? getBookStableId(book));
            pushMapArray(startedByDate, startedKey, {
                id,
                mediaType: 'book',
                item: book,
                title: book.title || 'Untitled Book',
                coverUrl: getBookCoverUrl(book, 'M'),
                rating: getPositiveRating(book),
                startedOn: startedKey,
                finishedOn: toLocalDateKey(book.finishedOn || book.completedOn || book.dateFinished, timezone),
            });
        }
    }
    if (mediaFilter !== 'books') {
        for (const game of safeGames) {
            if (!game) continue;
            const startedKey = toLocalDateKey(game.startedOn || game.startDate, timezone);
            if (!startedKey) continue;
            const id = String(game.id ?? game.rawgId ?? game.title ?? '');
            pushMapArray(startedByDate, startedKey, {
                id,
                mediaType: 'game',
                item: game,
                title: game.title || 'Untitled Game',
                coverUrl: getGameCoverUrl(game),
                rating: getPositiveRating(game),
                startedOn: startedKey,
                finishedOn: toLocalDateKey(game.finishedOn || game.completedOn || game.dateFinished, timezone),
            });
        }
    }

    // 4. Index notes / journal entries by date
    const notesByDate = new Map();
    for (const entry of safeJournal) {
        if (!entry) continue;
        const dateKey = toLocalDateKey(entry.date || entry.occurredAt || entry.createdAt, timezone);
        if (!dateKey) continue;

        const rawLinkedId = entry.linkedMediaId ?? entry.libraryItemId ?? entry.bookId ?? entry.gameId ?? null;
        const linkedId = rawLinkedId !== null && String(rawLinkedId).trim() !== '' ? String(rawLinkedId) : null;
        const linkedBook = linkedId ? (bookMap.get(linkedId) || null) : null;
        const linkedGame = linkedId ? (gameMap.get(linkedId) || null) : null;

        let resolvedType = entry.mediaType || null;
        if (!resolvedType) {
            if (linkedBook) resolvedType = 'book';
            else if (linkedGame) resolvedType = 'game';
            else if ((entry.type || entry.entryType) === 'book_quote') resolvedType = 'book';
            else if ((entry.type || entry.entryType) === 'game_moment') resolvedType = 'game';
        }

        if (mediaFilter === 'books' && resolvedType === 'game') continue;
        if (mediaFilter === 'games' && resolvedType === 'book') continue;

        const linkedItem = resolvedType === 'game' ? linkedGame : linkedBook;
        const canonicalLinkedId = linkedItem
            ? String(linkedItem.id ?? linkedId ?? '')
            : linkedId;

        pushMapArray(notesByDate, dateKey, {
            id: String(entry.id || `${dateKey}-note`),
            entry,
            linkedMediaId: canonicalLinkedId,
            mediaType: resolvedType || 'note',
            item: linkedItem || null,
            title: linkedItem?.title || entry.title || 'Journal note',
            coverUrl: linkedItem ? resolveItemCover(resolvedType, linkedItem) : '',
            noteType: entry.type || entry.entryType || 'reflection',
            text: entry.body || entry.text || entry.quote || entry.content || '',
        });
    }

    // 5. Build aligned week grid (Monday-first by default to match CalendarPage.jsx)
    const daysInMonth = new Date(Date.UTC(resolvedYear, resolvedMonth + 1, 0)).getUTCDate();
    const firstWeekdayUtc = new Date(Date.UTC(resolvedYear, resolvedMonth, 1)).getUTCDay(); // 0=Sun..6=Sat
    const firstDayOffset = weekStartsOn === 'sunday'
        ? firstWeekdayUtc
        : (firstWeekdayUtc + 6) % 7;
    const totalCells = Math.ceil((firstDayOffset + daysInMonth) / 7) * 7;
    const weekdays = weekStartsOn === 'sunday' ? WEEKDAYS_SUNDAY_FIRST : WEEKDAYS_MONDAY_FIRST;

    const cells = [];
    for (let idx = 0; idx < totalCells; idx += 1) {
        const dayOffset = idx - firstDayOffset;
        const dt = new Date(Date.UTC(resolvedYear, resolvedMonth, 1 + dayOffset));
        const cellYear = dt.getUTCFullYear();
        const cellMonth = dt.getUTCMonth();
        const dayNumber = dt.getUTCDate();
        const isInMonth = cellYear === resolvedYear && cellMonth === resolvedMonth;
        const dateKey = formatDateParts(cellYear, cellMonth, dayNumber);

        const daySessions = sessionsByDate.get(dateKey) || [];
        const dayFinished = finishedByDate.get(dateKey) || [];
        const dayStarted = startedByDate.get(dateKey) || [];
        const dayNotes = notesByDate.get(dateKey) || [];

        let readingMinutes = 0;
        let gamingMinutes = 0;
        let pagesRead = 0;
        for (const s of daySessions) {
            if (s.mediaType === 'game') {
                gamingMinutes += s.rawMinutes;
            } else {
                readingMinutes += s.rawMinutes;
                pagesRead += s.pages;
            }
        }

        const lensItems = buildLensItems({
            lens,
            daySessions,
            dayFinished,
            dayStarted,
            dayNotes,
        });

        cells.push({
            dateKey,
            dayNumber,
            isToday: dateKey === resolvedTodayKey,
            isInMonth,
            rowIndex: Math.floor(idx / 7),
            colIndex: idx % 7,
            daySessions,
            dayFinished,
            dayStarted,
            dayNotes,
            lensItems,
            hasDailySession: daySessions.length > 0,
            readingMinutes: round1(readingMinutes),
            gamingMinutes: round1(gamingMinutes),
            totalMinutes: round1(readingMinutes + gamingMinutes),
            pagesRead,
            streakBand: 'none',
        });
    }

    // 6. Compute per-week-row connected streak bands across consecutive in-month daily-session days
    const weeks = [];
    for (let rowStart = 0; rowStart < cells.length; rowStart += 7) {
        const row = cells.slice(rowStart, rowStart + 7);
        for (let c = 0; c < row.length; c += 1) {
            const cell = row[c];
            const isActive = cell.isInMonth && cell.daySessions.length > 0;
            if (!isActive) {
                cell.streakBand = 'none';
                continue;
            }
            const prevActive = c > 0 && row[c - 1].isInMonth && row[c - 1].daySessions.length > 0;
            const nextActive = c < 6 && row[c + 1].isInMonth && row[c + 1].daySessions.length > 0;
            if (prevActive && nextActive) cell.streakBand = 'mid';
            else if (!prevActive && nextActive) cell.streakBand = 'start';
            else if (prevActive && !nextActive) cell.streakBand = 'end';
            else cell.streakBand = 'single';
        }
        weeks.push(row);
    }

    // 7. Compute Month Colophon & Month-over-Month deltas
    const monthKey = `${resolvedYear}-${String(resolvedMonth + 1).padStart(2, '0')}`;
    const monthLabel = `${MONTH_FULL_NAMES[resolvedMonth]} ${resolvedYear}`;
    const todayMonthKey = resolvedTodayKey.slice(0, 7);

    let elapsedDays;
    if (monthKey === todayMonthKey) {
        elapsedDays = Math.min(daysInMonth, Number(resolvedTodayKey.slice(8, 10)) || 0);
    } else if (monthKey < todayMonthKey) {
        elapsedDays = daysInMonth;
    } else {
        elapsedDays = 0;
    }

    const prevUtc = new Date(Date.UTC(resolvedYear, resolvedMonth - 1, 1));
    const prevYear = prevUtc.getUTCFullYear();
    const prevMonth = prevUtc.getUTCMonth();
    const prevMonthKey = `${prevYear}-${String(prevMonth + 1).padStart(2, '0')}`;
    const prevMonthLabel = `${MONTH_SHORT_NAMES[prevMonth]} ${prevYear}`;

    let readingMinutes = 0;
    let gamingMinutes = 0;
    let totalPages = 0;
    const monthActiveDateKeys = [];

    let prevTotalMinutes = 0;
    let prevTotalPages = 0;
    let prevActiveDays = 0;

    for (const [dateKey, list] of sessionsByDate.entries()) {
        if (dateKey.startsWith(`${monthKey}-`)) {
            monthActiveDateKeys.push(dateKey);
            for (const s of list) {
                if (s.mediaType === 'game') {
                    gamingMinutes += s.rawMinutes;
                } else {
                    readingMinutes += s.rawMinutes;
                    totalPages += s.pages;
                }
            }
        } else if (dateKey.startsWith(`${prevMonthKey}-`)) {
            prevActiveDays += 1;
            for (const s of list) {
                prevTotalMinutes += s.rawMinutes;
                if (s.mediaType === 'book') {
                    prevTotalPages += s.pages;
                }
            }
        }
    }

    let finishedBooksCount = 0;
    let finishedGamesCount = 0;
    for (const [dateKey, list] of finishedByDate.entries()) {
        if (!dateKey.startsWith(`${monthKey}-`)) continue;
        for (const fin of list) {
            if (fin.mediaType === 'book') finishedBooksCount += 1;
            else if (fin.mediaType === 'game') finishedGamesCount += 1;
        }
    }

    const activeDays = monthActiveDateKeys.length;
    const activePct = elapsedDays > 0 ? Math.round((activeDays / elapsedDays) * 100) : 0;
    const roundedReadingMinutes = round1(readingMinutes);
    const roundedGamingMinutes = round1(gamingMinutes);
    const roundedTotalMinutes = round1(readingMinutes + gamingMinutes);
    const roundedPrevMinutes = round1(prevTotalMinutes);

    const colophon = {
        monthKey,
        monthLabel,
        daysInMonth,
        elapsedDays,
        activeDays,
        activePct,
        totalMinutes: roundedTotalMinutes,
        totalPages,
        readingMinutes: roundedReadingMinutes,
        gamingMinutes: roundedGamingMinutes,
        finishedBooksCount,
        finishedGamesCount,
        monthBestStreak: computeMonthBestStreak(monthActiveDateKeys),
        currentStreak: computeCurrentStreak(globalActiveDates, resolvedTodayKey),
        deltas: {
            minutesDelta: round1(roundedTotalMinutes - roundedPrevMinutes),
            pagesDelta: totalPages - prevTotalPages,
            activeDaysDelta: activeDays - prevActiveDays,
            prevMonthKey,
            prevMonthLabel,
            prevMinutes: roundedPrevMinutes,
            prevPages: prevTotalPages,
            prevActiveDays,
        },
    };

    return {
        year: resolvedYear,
        month: resolvedMonth,
        monthKey,
        monthLabel,
        weekdays,
        firstDayOffset,
        daysInMonth,
        cells,
        weeks,
        sessionsByDate,
        finishedByDate,
        startedByDate,
        notesByDate,
        colophon,
    };
}
