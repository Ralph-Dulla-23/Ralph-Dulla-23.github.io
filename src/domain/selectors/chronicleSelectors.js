/**
 * Pure domain selectors for Monthly, Annual, and All-Time Chronicle views.
 * Provenance-aware: daily charts and streaks strictly use verified daily sessions;
 * lifetime totals reconcile Bookmory historical summaries without double-counting.
 */

import { DEFAULT_TIMEZONE, getCurrentLocalDateKey, toLocalDateKey } from '../dates.js';
import { normalizeBookStatus, normalizeGameStatus } from '../status.js';
import { recordedPages } from './readingPages.js';
import { reconcileBookmoryHistoricalTime } from './reconcileHistoricalTime.js';
import { isDailyActivitySession } from './calendarMonthModel.js';
import { buildSeriesShelfRows } from '../../data/bookSeries.js';
import { getBookCoverUrl, getBookStableId } from '../../components/library/bookSpinePalette.js';

const MONTH_SHORT = Object.freeze([
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
]);

const MONTH_FULL = Object.freeze([
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
]);

export const RATING_BUCKETS = Object.freeze([5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5, 1, 0.5]);

const MS_PER_DAY = 86_400_000;

const arr = (v) => (Array.isArray(v) ? v : []);
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const round1 = (v) => Math.round((Number(v) || 0) * 10) / 10;

function shiftDateKey(dateKey, deltaDays) {
    const dt = new Date(`${dateKey}T12:00:00Z`);
    if (Number.isNaN(dt.getTime())) return null;
    return new Date(dt.getTime() + deltaDays * MS_PER_DAY).toISOString().slice(0, 10);
}

function prettyLabel(value) {
    return String(value || '')
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/[_-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function sessionDateKey(s, timezone) {
    return toLocalDateKey(s?.startedAt, timezone) || toLocalDateKey(s?.date, timezone);
}

function sessionMinutes(s) {
    if (!s) return 0;
    if (s.activeSeconds !== undefined && s.activeSeconds !== null && Number.isFinite(Number(s.activeSeconds))) {
        return Math.max(0, Number(s.activeSeconds) / 60);
    }
    if (s.durationSeconds !== undefined && s.durationSeconds !== null && Number.isFinite(Number(s.durationSeconds))) {
        return Math.max(0, Number(s.durationSeconds) / 60);
    }
    return Math.max(0, Number(s.minutes) || 0);
}

function bookFinishKey(book, timezone) {
    return toLocalDateKey(book?.finishedOn || book?.completedOn || book?.dateFinished, timezone);
}

function bookStartKey(book, timezone) {
    return toLocalDateKey(book?.startedOn || book?.startDate || book?.startReadingDate || book?.startedAt, timezone);
}

function gameFinishKey(game, timezone) {
    return toLocalDateKey(game?.finishedOn || game?.dateFinished || game?.completedOn, timezone);
}

function gameStartKey(game, timezone) {
    return toLocalDateKey(game?.startedOn || game?.startDate || game?.startedAt, timezone);
}

function bookTotalPages(book) {
    return Math.max(0, num(book?.pages ?? book?.totalPages ?? book?.progress?.total));
}

function bookPrimaryAuthor(book) {
    if (Array.isArray(book?.authors) && book.authors.length > 0) {
        return book.authors.filter(Boolean).join(', ');
    }
    return String(book?.author || '').trim();
}

function bookAuthorList(book) {
    if (Array.isArray(book?.authors) && book.authors.length > 0) {
        return [...new Set(book.authors.map((a) => String(a || '').trim()).filter(Boolean))];
    }
    const raw = String(book?.author || '').trim();
    return raw ? [raw] : [];
}

function bookGenreList(book) {
    const raw = Array.isArray(book?.genres) && book.genres.length > 0
        ? book.genres
        : Array.isArray(book?.tags)
            ? book.tags
            : [];
    return [...new Set(raw.map(prettyLabel).filter(Boolean))];
}

function bookPublisherList(book) {
    const pub = String(book?.publisher || '').trim();
    return pub ? [pub] : [];
}

function getPositiveRating(item) {
    const r = Number(item?.rating);
    return Number.isFinite(r) && r > 0 ? r : null;
}

function buildLookupMaps(books, games) {
    const bookMap = new Map();
    for (const book of books) {
        if (!book) continue;
        const stableId = getBookStableId(book);
        if (stableId) bookMap.set(String(stableId), book);
        if (book.id !== undefined && book.id !== null) bookMap.set(String(book.id), book);
        if (book.coverId !== undefined && book.coverId !== null) bookMap.set(String(book.coverId), book);
    }

    const gameMap = new Map();
    for (const game of games) {
        if (!game) continue;
        if (game.id !== undefined && game.id !== null) gameMap.set(String(game.id), game);
        if (game.rawgId !== undefined && game.rawgId !== null) gameMap.set(String(game.rawgId), game);
    }

    return { bookMap, gameMap };
}

function normalizeDailySessions(sessions, bookMap, gameMap, timezone) {
    const result = [];
    for (const s of arr(sessions)) {
        if (!isDailyActivitySession(s)) continue;
        const dateKey = sessionDateKey(s, timezone);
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

        const item = mediaType === 'book' ? bookItem : gameItem;
        const canonicalId = item ? String(item.id ?? mediaId ?? '') : (mediaId || String(s.id || ''));
        const mins = sessionMinutes(s);
        const pages = mediaType === 'book' ? recordedPages(s) : 0;

        result.push({
            ...s,
            dateKey,
            mediaType,
            canonicalId,
            item,
            minutes: mins,
            pages,
        });
    }
    return result;
}

function computeStreaks(dateKeySet, todayKey) {
    if (!dateKeySet || dateKeySet.size === 0) {
        return {
            currentStreak: 0,
            bestStreak: { length: 0, start: null, end: null },
            streaks: [],
        };
    }

    const sorted = [...dateKeySet].sort();
    const streaks = [];
    for (const d of sorted) {
        const prev = streaks[streaks.length - 1];
        if (prev && shiftDateKey(prev.end, 1) === d) {
            prev.end = d;
            prev.length += 1;
        } else {
            streaks.push({ start: d, end: d, length: 1 });
        }
    }

    let bestStreak = { length: 0, start: null, end: null };
    for (const st of streaks) {
        if (st.length > bestStreak.length || (st.length === bestStreak.length && st.end > (bestStreak.end || ''))) {
            bestStreak = { length: st.length, start: st.start, end: st.end };
        }
    }

    let currentStreak = 0;
    if (todayKey) {
        let cursor = dateKeySet.has(todayKey) ? todayKey : shiftDateKey(todayKey, -1);
        while (cursor && dateKeySet.has(cursor)) {
            currentStreak += 1;
            cursor = shiftDateKey(cursor, -1);
            if (currentStreak > 10_000) break;
        }
    }

    return { currentStreak, bestStreak, streaks };
}

function buildRatingDistribution(ratedBooks) {
    const counts = new Map(RATING_BUCKETS.map((r) => [r, 0]));
    let ratedCount = 0;
    let ratingSum = 0;

    for (const book of ratedBooks) {
        const r = getPositiveRating(book);
        if (r === null) continue;
        const quantized = Math.max(0.5, Math.min(5, Math.round(r * 2) / 2));
        counts.set(quantized, (counts.get(quantized) || 0) + 1);
        ratedCount += 1;
        ratingSum += r;
    }

    const distribution = RATING_BUCKETS.map((rating) => {
        const count = counts.get(rating) || 0;
        return {
            rating,
            count,
            pct: ratedCount > 0 ? Math.round((count / ratedCount) * 100) : 0,
        };
    });

    return {
        distribution,
        ratedCount,
        avgRating: ratedCount > 0 ? round1(ratingSum / ratedCount) : null,
    };
}

function buildBookRanking(books, extractKeys, limit = 8) {
    const groups = new Map();
    for (const book of books) {
        if (!book) continue;
        const keys = extractKeys(book);
        const isFinished = normalizeBookStatus(book.status) === 'completed';
        const pages = bookTotalPages(book);

        for (const name of keys) {
            if (!name) continue;
            const normKey = name.toLowerCase();
            let entry = groups.get(normKey);
            if (!entry) {
                entry = {
                    name,
                    count: 0,
                    finishedCount: 0,
                    totalPages: 0,
                    sampleBooks: [],
                };
                groups.set(normKey, entry);
            }
            entry.count += 1;
            if (isFinished) entry.finishedCount += 1;
            entry.totalPages += pages;
            if (entry.sampleBooks.length < 6) {
                entry.sampleBooks.push(book);
            }
        }
    }

    return Array.from(groups.values())
        .sort((a, b) => b.count - a.count || b.finishedCount - a.finishedCount || a.name.localeCompare(b.name))
        .slice(0, limit);
}

function computeUserPagesPerHour(dailyBookSessions) {
    let timedPages = 0;
    let timedMinutes = 0;
    for (const s of dailyBookSessions) {
        if (s.minutes > 0 && s.pages > 0) {
            timedPages += s.pages;
            timedMinutes += s.minutes;
        }
    }
    if (timedMinutes <= 0 || timedPages <= 0) return null;
    return round1((timedPages * 60) / timedMinutes);
}

function parseOptionalNonNegNumber(value) {
    if (value === '' || value === null || value === undefined) return null;
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? n : null;
}

function sessionSortTimestamp(s) {
    const raw = s.startedAt || s.date || '';
    const ms = Date.parse(raw);
    if (Number.isFinite(ms)) return ms;
    const fallback = Date.parse(`${s.dateKey}T12:00:00Z`);
    return Number.isFinite(fallback) ? fallback : 0;
}

/**
 * Precomputes lookup maps and normalized daily sessions once so Home/Insights
 * can call Monthly, Annual, and All-Time chronicle builders without repeating work.
 */
export function prepareChronicleContext({
    books = [],
    games = [],
    sessions = [],
    timezone = DEFAULT_TIMEZONE,
} = {}) {
    const safeBooks = arr(books);
    const safeGames = arr(games);
    const { bookMap, gameMap } = buildLookupMaps(safeBooks, safeGames);
    const allDailySessions = normalizeDailySessions(sessions, bookMap, gameMap, timezone);
    const bookDailySessions = allDailySessions.filter((s) => s.mediaType === 'book');
    const gameDailySessions = allDailySessions.filter((s) => s.mediaType === 'game');
    return {
        safeBooks,
        safeGames,
        bookMap,
        gameMap,
        allDailySessions,
        bookDailySessions,
        gameDailySessions,
    };
}

/**
 * Builds the Monthly Chronicle view model for a given 'YYYY-MM'.
 */
export function buildMonthlyChronicle({
    books = [],
    games = [],
    sessions = [],
    goals = null,
    monthKey,
    scope = 'combined',
    timezone = DEFAULT_TIMEZONE,
    todayKey,
    preparedContext = null,
} = {}) {
    const resolvedTodayKey = todayKey || getCurrentLocalDateKey(timezone);
    const resolvedMonthKey = typeof monthKey === 'string' && /^\d{4}-\d{2}$/.test(monthKey)
        ? monthKey
        : resolvedTodayKey.slice(0, 7);

    const year = Number(resolvedMonthKey.slice(0, 4));
    const monthIndex = Number(resolvedMonthKey.slice(5, 7)) - 1;
    const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
    const todayMonthKey = resolvedTodayKey.slice(0, 7);

    let elapsedDays;
    if (resolvedMonthKey === todayMonthKey) {
        elapsedDays = Math.min(daysInMonth, Number(resolvedTodayKey.slice(8, 10)) || 0);
    } else if (resolvedMonthKey < todayMonthKey) {
        elapsedDays = daysInMonth;
    } else {
        elapsedDays = 0;
    }

    const prevUtc = new Date(Date.UTC(year, monthIndex - 1, 1));
    const prevYear = prevUtc.getUTCFullYear();
    const prevMonthIndex = prevUtc.getUTCMonth();
    const prevMonthKey = `${prevYear}-${String(prevMonthIndex + 1).padStart(2, '0')}`;
    const prevLabel = `${MONTH_SHORT[prevMonthIndex]} ${prevYear}`;

    const ctx = preparedContext || prepareChronicleContext({ books, games, sessions, timezone });
    const { safeBooks, safeGames, bookMap, allDailySessions, bookDailySessions: allBookDailySessions } = ctx;
    const scopedSessions = scope === 'books'
        ? allBookDailySessions
        : scope === 'games'
            ? ctx.gameDailySessions
            : allDailySessions;

    // Initialize daily series for every day in the month
    const dailySeries = Array.from({ length: daysInMonth }, (_, i) => {
        const day = i + 1;
        return {
            day,
            dateKey: `${resolvedMonthKey}-${String(day).padStart(2, '0')}`,
            pages: 0,
            readingMinutes: 0,
            gamingMinutes: 0,
            totalMinutes: 0,
            sessionCount: 0,
            hasActivity: false,
            _rawReading: 0,
            _rawGaming: 0,
        };
    });
    const dayByKey = new Map(dailySeries.map((row) => [row.dateKey, row]));

    const monthSessions = [];
    const globalActiveDates = new Set();
    const monthActiveDates = new Set();

    let prevMinutes = 0;
    let prevPages = 0;
    const prevActiveDates = new Set();

    for (const s of scopedSessions) {
        globalActiveDates.add(s.dateKey);
        if (s.dateKey.startsWith(`${resolvedMonthKey}-`)) {
            monthSessions.push(s);
            monthActiveDates.add(s.dateKey);
            const row = dayByKey.get(s.dateKey);
            if (row) {
                if (s.mediaType === 'game') {
                    row._rawGaming += s.minutes;
                } else {
                    row._rawReading += s.minutes;
                    row.pages += s.pages;
                }
                row.sessionCount += 1;
                row.hasActivity = true;
            }
        } else if (s.dateKey.startsWith(`${prevMonthKey}-`)) {
            prevActiveDates.add(s.dateKey);
            prevMinutes += s.minutes;
            if (s.mediaType === 'book') prevPages += s.pages;
        }
    }

    let rawReadingMinutes = 0;
    let rawGamingMinutes = 0;
    let totalPages = 0;
    let peakPagesDay = null;
    let peakMinutesDay = null;

    for (const row of dailySeries) {
        rawReadingMinutes += row._rawReading;
        rawGamingMinutes += row._rawGaming;
        totalPages += row.pages;
        row.readingMinutes = round1(row._rawReading);
        row.gamingMinutes = round1(row._rawGaming);
        row.totalMinutes = round1(row._rawReading + row._rawGaming);
        delete row._rawReading;
        delete row._rawGaming;

        if (row.pages > 0 && (!peakPagesDay || row.pages > peakPagesDay.pages)) {
            peakPagesDay = row;
        }
        if (row.totalMinutes > 0 && (!peakMinutesDay || row.totalMinutes > peakMinutesDay.totalMinutes)) {
            peakMinutesDay = row;
        }
    }

    // Streak brackets within the month
    const streakBrackets = [];
    for (const row of dailySeries) {
        if (!row.hasActivity) continue;
        const prev = streakBrackets[streakBrackets.length - 1];
        if (prev && prev.endDay + 1 === row.day) {
            prev.endDay = row.day;
            prev.length += 1;
        } else {
            streakBrackets.push({ startDay: row.day, endDay: row.day, length: 1 });
        }
    }

    const readingMinutes = round1(rawReadingMinutes);
    const gamingMinutes = round1(rawGamingMinutes);
    const totalMinutes = round1(rawReadingMinutes + rawGamingMinutes);
    const activeDays = monthActiveDates.size;

    const { currentStreak } = computeStreaks(globalActiveDates, resolvedTodayKey);
    const { bestStreak } = computeStreaks(monthActiveDates, resolvedTodayKey);

    // Finished items in month
    const finishedInMonth = [];
    const finishedBookIds = new Set();
    let finishedBooksCount = 0;
    let finishedGamesCount = 0;

    if (scope !== 'games') {
        for (const book of safeBooks) {
            if (!book || normalizeBookStatus(book.status) !== 'completed') continue;
            const finKey = bookFinishKey(book, timezone);
            if (!finKey || !finKey.startsWith(`${resolvedMonthKey}-`)) continue;
            const id = String(book.id ?? getBookStableId(book));
            finishedBookIds.add(id);
            finishedBooksCount += 1;
            finishedInMonth.push({
                id,
                mediaType: 'book',
                item: book,
                title: book.title || 'Untitled Book',
                author: bookPrimaryAuthor(book),
                coverUrl: getBookCoverUrl(book, 'M'),
                rating: getPositiveRating(book),
                startedOn: bookStartKey(book, timezone),
                finishedOn: finKey,
                pages: bookTotalPages(book),
            });
        }
    }

    if (scope !== 'books') {
        for (const game of safeGames) {
            if (!game || normalizeGameStatus(game.status) !== 'completed') continue;
            const finKey = gameFinishKey(game, timezone);
            if (!finKey || !finKey.startsWith(`${resolvedMonthKey}-`)) continue;
            const id = String(game.id ?? game.rawgId ?? game.title ?? '');
            finishedGamesCount += 1;
            finishedInMonth.push({
                id,
                mediaType: 'game',
                item: game,
                title: game.title || 'Untitled Game',
                author: game.platform || '',
                coverUrl: game.cover || game.coverUrl || '',
                rating: getPositiveRating(game),
                startedOn: gameStartKey(game, timezone),
                finishedOn: finKey,
                pages: 0,
            });
        }
    }

    finishedInMonth.sort((a, b) => (b.finishedOn || '').localeCompare(a.finishedOn || '') || a.title.localeCompare(b.title));

    // Media share breakdown
    const shareMap = new Map();
    for (const s of monthSessions) {
        const key = `${s.mediaType}:${s.canonicalId}`;
        let entry = shareMap.get(key);
        if (!entry) {
            entry = {
                id: s.canonicalId,
                mediaType: s.mediaType,
                item: s.item,
                title: s.item?.title || s.itemTitle || (s.mediaType === 'book' ? 'Book' : 'Game'),
                author: s.mediaType === 'book' ? bookPrimaryAuthor(s.item) : (s.item?.platform || ''),
                pages: 0,
                _rawMinutes: 0,
                minutes: 0,
                pctPages: 0,
                pctMinutes: 0,
            };
            shareMap.set(key, entry);
        }
        entry.pages += s.pages;
        entry._rawMinutes += s.minutes;
    }

    const mediaShare = Array.from(shareMap.values())
        .map((entry) => {
            const mins = round1(entry._rawMinutes);
            return {
                id: entry.id,
                mediaType: entry.mediaType,
                item: entry.item,
                title: entry.title,
                author: entry.author,
                pages: entry.pages,
                minutes: mins,
                pctPages: totalPages > 0 ? Math.round((entry.pages / totalPages) * 100) : 0,
                pctMinutes: totalMinutes > 0 ? Math.round((mins / totalMinutes) * 100) : 0,
            };
        })
        .sort((a, b) => b.minutes - a.minutes || b.pages - a.pages || a.title.localeCompare(b.title));

    // In-progress books in month (books with monthly sessions NOT finished in month)
    const inProgressInMonth = [];
    if (scope !== 'games') {
        const monthlyBookSessionsById = new Map();
        for (const s of monthSessions) {
            if (s.mediaType !== 'book') continue;
            if (finishedBookIds.has(s.canonicalId)) continue;
            const list = monthlyBookSessionsById.get(s.canonicalId);
            if (list) list.push(s);
            else monthlyBookSessionsById.set(s.canonicalId, [s]);
        }

        for (const [id, list] of monthlyBookSessionsById.entries()) {
            const sorted = [...list].sort((a, b) => {
                const diff = sessionSortTimestamp(a) - sessionSortTimestamp(b);
                if (diff !== 0) return diff;
                const sa = parseOptionalNonNegNumber(a.startPage ?? a.fromPage) ?? 0;
                const sb = parseOptionalNonNegNumber(b.startPage ?? b.fromPage) ?? 0;
                return sa - sb;
            });
            const book = sorted[0]?.item || bookMap.get(id) || null;
            const pagesReadInMonth = sorted.reduce((sum, s) => sum + s.pages, 0);
            const minutesInMonth = round1(sorted.reduce((sum, s) => sum + s.minutes, 0));
            const totalBookPages = bookTotalPages(book);

            let startPage = null;
            for (const s of sorted) {
                const candidate = parseOptionalNonNegNumber(s.startPage ?? s.fromPage);
                if (candidate !== null) {
                    startPage = candidate;
                    break;
                }
            }

            let endPage = null;
            for (let i = sorted.length - 1; i >= 0; i -= 1) {
                const candidate = parseOptionalNonNegNumber(sorted[i].endPage ?? sorted[i].toPage);
                if (candidate !== null) {
                    endPage = candidate;
                    break;
                }
            }
            if (endPage === null && book) {
                endPage = parseOptionalNonNegNumber(book.currentPage);
            }

            const startPct = totalBookPages > 0 && startPage !== null
                ? Math.min(100, Math.max(0, Math.round((startPage / totalBookPages) * 100)))
                : null;
            const endPct = totalBookPages > 0 && endPage !== null
                ? Math.min(100, Math.max(0, Math.round((endPage / totalBookPages) * 100)))
                : null;

            inProgressInMonth.push({
                id,
                mediaType: 'book',
                item: book,
                title: book?.title || sorted[0]?.itemTitle || 'Untitled Book',
                author: bookPrimaryAuthor(book),
                coverUrl: getBookCoverUrl(book, 'M'),
                pagesReadInMonth,
                minutesInMonth,
                startPage,
                endPage,
                totalPages: totalBookPages,
                startPct,
                endPct,
            });
        }

        inProgressInMonth.sort((a, b) => b.minutesInMonth - a.minutesInMonth || b.pagesReadInMonth - a.pagesReadInMonth || a.title.localeCompare(b.title));
    }

    // Planned books for the month resolved from goals.plannedBooksByMonth[monthKey]
    const userPagesPerHour = computeUserPagesPerHour(allBookDailySessions);
    const rawPlannedIds = arr(goals?.plannedBooksByMonth?.[resolvedMonthKey]);
    const plannedBookIds = [...new Set(rawPlannedIds.map((id) => String(id || '').trim()).filter(Boolean))];
    const plannedBooks = plannedBookIds.map((id) => {
        const book = bookMap.get(id) || null;
        const total = bookTotalPages(book);
        const current = Math.max(0, num(book?.currentPage));
        const remainingPages = total > 0 ? Math.max(0, total - Math.min(total, current)) : 0;
        const estimatedHours = userPagesPerHour && remainingPages > 0
            ? round1(remainingPages / userPagesPerHour)
            : null;
        return {
            id,
            book,
            title: book?.title || 'Unknown Book',
            author: bookPrimaryAuthor(book),
            coverUrl: getBookCoverUrl(book, 'M'),
            pages: total,
            remainingPages,
            estimatedHours,
            status: book ? normalizeBookStatus(book.status) : 'want-to-read',
        };
    });

    const roundedPrevMinutes = round1(prevMinutes);

    return {
        monthKey: resolvedMonthKey,
        year,
        monthIndex,
        monthLabel: `${MONTH_FULL[monthIndex]} ${year}`,
        dailySeries,
        streakBrackets,
        peakPagesDay,
        peakMinutesDay,
        summary: {
            totalMinutes,
            readingMinutes,
            gamingMinutes,
            totalPages,
            activeDays,
            daysInMonth,
            elapsedDays,
            dailyAvgPages: elapsedDays > 0 ? round1(totalPages / elapsedDays) : 0,
            dailyAvgMinutes: elapsedDays > 0 ? round1(totalMinutes / elapsedDays) : 0,
            sessionCount: monthSessions.length,
            finishedBooksCount,
            finishedGamesCount,
            currentStreak,
            bestStreak,
        },
        deltas: {
            minutesDelta: round1(totalMinutes - roundedPrevMinutes),
            pagesDelta: totalPages - prevPages,
            activeDaysDelta: activeDays - prevActiveDates.size,
            prevMonthKey,
            prevLabel,
            prevMinutes: roundedPrevMinutes,
            prevPages,
            prevActiveDays: prevActiveDates.size,
        },
        mediaShare,
        finishedInMonth,
        inProgressInMonth,
        plannedBookIds,
        plannedBooks,
        userPagesPerHour,
    };
}

/**
 * Builds the Annual Chronicle view model for a given 4-digit year.
 */
export function buildAnnualChronicle({
    books = [],
    games = [],
    sessions = [],
    historicalAggregates = [],
    goals = null,
    year,
    scope = 'combined',
    timezone = DEFAULT_TIMEZONE,
    todayKey,
    preparedContext = null,
} = {}) {
    const resolvedTodayKey = todayKey || getCurrentLocalDateKey(timezone);
    const currentYear = Number(resolvedTodayKey.slice(0, 4));
    const resolvedYear = Number.isInteger(Number(year)) && Number(year) >= 1900
        ? Number(year)
        : currentYear;
    const yearStr = String(resolvedYear);

    const safeAggregates = arr(historicalAggregates);
    const ctx = preparedContext || prepareChronicleContext({ books, games, sessions, timezone });
    const { safeBooks, safeGames, bookMap, allDailySessions, bookDailySessions: allBookDailySessions } = ctx;
    const scopedSessions = scope === 'books'
        ? allBookDailySessions
        : scope === 'games'
            ? ctx.gameDailySessions
            : allDailySessions;

    // Fixed 12-month Jan-Dec series
    const months = MONTH_SHORT.map((label, monthIndex) => ({
        monthIndex,
        monthKey: `${yearStr}-${String(monthIndex + 1).padStart(2, '0')}`,
        label,
        booksFinished: 0,
        gamesFinished: 0,
        readingMinutes: 0,
        gamingMinutes: 0,
        totalMinutes: 0,
        pages: 0,
        _rawReading: 0,
        _rawGaming: 0,
    }));

    const activeDates = new Set();
    const yearSessionBookIds = new Set();

    for (const s of scopedSessions) {
        if (!s.dateKey.startsWith(`${yearStr}-`)) continue;
        const mIdx = Number(s.dateKey.slice(5, 7)) - 1;
        if (mIdx < 0 || mIdx > 11) continue;
        activeDates.add(s.dateKey);
        if (s.mediaType === 'game') {
            months[mIdx]._rawGaming += s.minutes;
        } else {
            months[mIdx]._rawReading += s.minutes;
            months[mIdx].pages += s.pages;
            if (s.canonicalId) yearSessionBookIds.add(s.canonicalId);
        }
    }

    const finishedItemsByMonthIdx = Array.from({ length: 12 }, () => []);
    const finishedBooksInYear = [];

    if (scope !== 'games') {
        for (const book of safeBooks) {
            if (!book || normalizeBookStatus(book.status) !== 'completed') continue;
            const finKey = bookFinishKey(book, timezone);
            if (!finKey || !finKey.startsWith(`${yearStr}-`)) continue;
            const mIdx = Number(finKey.slice(5, 7)) - 1;
            if (mIdx < 0 || mIdx > 11) continue;
            months[mIdx].booksFinished += 1;
            finishedBooksInYear.push({ book, finKey });
            finishedItemsByMonthIdx[mIdx].push({
                id: String(book.id ?? getBookStableId(book)),
                item: book,
                mediaType: 'book',
                title: book.title || 'Untitled Book',
                author: bookPrimaryAuthor(book),
                coverUrl: getBookCoverUrl(book, 'M'),
                startedOn: bookStartKey(book, timezone),
                finishedOn: finKey,
                rating: getPositiveRating(book),
            });
        }
    }

    if (scope !== 'books') {
        for (const game of safeGames) {
            if (!game || normalizeGameStatus(game.status) !== 'completed') continue;
            const finKey = gameFinishKey(game, timezone);
            if (!finKey || !finKey.startsWith(`${yearStr}-`)) continue;
            const mIdx = Number(finKey.slice(5, 7)) - 1;
            if (mIdx < 0 || mIdx > 11) continue;
            months[mIdx].gamesFinished += 1;
            finishedItemsByMonthIdx[mIdx].push({
                id: String(game.id ?? game.rawgId ?? game.title ?? ''),
                item: game,
                mediaType: 'game',
                title: game.title || 'Untitled Game',
                author: game.platform || '',
                coverUrl: game.cover || game.coverUrl || '',
                startedOn: gameStartKey(game, timezone),
                finishedOn: finKey,
                rating: getPositiveRating(game),
            });
        }
    }

    let rawReadingTotal = 0;
    let rawGamingTotal = 0;
    let totalPages = 0;
    let booksFinished = 0;
    let gamesFinished = 0;
    let bestBooksMonth = null;
    let bestTimeMonth = null;

    for (const m of months) {
        rawReadingTotal += m._rawReading;
        rawGamingTotal += m._rawGaming;
        totalPages += m.pages;
        booksFinished += m.booksFinished;
        gamesFinished += m.gamesFinished;
        m.readingMinutes = round1(m._rawReading);
        m.gamingMinutes = round1(m._rawGaming);
        m.totalMinutes = round1(m._rawReading + m._rawGaming);
        delete m._rawReading;
        delete m._rawGaming;

        if (m.booksFinished > 0 && (!bestBooksMonth || m.booksFinished > bestBooksMonth.booksFinished)) {
            bestBooksMonth = m;
        }
        if (m.totalMinutes > 0 && (!bestTimeMonth || m.totalMinutes > bestTimeMonth.totalMinutes)) {
            bestTimeMonth = m;
        }
    }

    // Reconcile year-bounded historical aggregates (without placing them on daily cells)
    let historicalMinutes = 0;
    if (scope !== 'games') {
        const yearAggs = safeAggregates.filter((a) => {
            if (!a || a.isDailySession !== false || a.mediaType !== 'book') return false;
            const start = toLocalDateKey(a.dateRange?.start, timezone);
            const end = toLocalDateKey(a.dateRange?.end, timezone);
            if (start && end) return start.startsWith(`${yearStr}-`) && end.startsWith(`${yearStr}-`);
            if (end) return end.startsWith(`${yearStr}-`);
            if (start) return start.startsWith(`${yearStr}-`);
            return false;
        });
        historicalMinutes = reconcileBookmoryHistoricalTime(yearAggs, allBookDailySessions).undatedMinutes;
    }

    // Rating distribution scoped to books completed in year (or rated in year without a finish date)
    const yearRatedBooks = [];
    const seenRatedIds = new Set();
    for (const { book } of finishedBooksInYear) {
        const id = String(book.id ?? getBookStableId(book));
        if (getPositiveRating(book) !== null && !seenRatedIds.has(id)) {
            seenRatedIds.add(id);
            yearRatedBooks.push(book);
        }
    }
    if (scope !== 'games') {
        for (const book of safeBooks) {
            if (!book || getPositiveRating(book) === null) continue;
            const id = String(book.id ?? getBookStableId(book));
            if (seenRatedIds.has(id)) continue;
            const finKey = bookFinishKey(book, timezone);
            if (finKey) continue; // finished in another year
            const ratedAnchor = toLocalDateKey(book.ratedOn || book.startedOn || book.startDate, timezone);
            if ((ratedAnchor && ratedAnchor.startsWith(`${yearStr}-`)) || yearSessionBookIds.has(id)) {
                seenRatedIds.add(id);
                yearRatedBooks.push(book);
            }
        }
    }

    const { distribution: ratingDistribution, ratedCount, avgRating } = scope === 'games'
        ? { distribution: RATING_BUCKETS.map((rating) => ({ rating, count: 0, pct: 0 })), ratedCount: 0, avgRating: null }
        : buildRatingDistribution(yearRatedBooks);

    // Top 6 finished books in year by pages
    const topBooksByPages = finishedBooksInYear
        .map(({ book, finKey }) => ({
            id: String(book.id ?? getBookStableId(book)),
            item: book,
            title: book.title || 'Untitled Book',
            author: bookPrimaryAuthor(book),
            coverUrl: getBookCoverUrl(book, 'M'),
            pages: bookTotalPages(book),
            finishedOn: finKey,
            rating: getPositiveRating(book),
        }))
        .filter((row) => row.pages > 0)
        .sort((a, b) => b.pages - a.pages || a.title.localeCompare(b.title))
        .slice(0, 6);

    // Finished grouped by month (Dec down to Jan, skipping empty months)
    const finishedByMonth = [];
    for (let mIdx = 11; mIdx >= 0; mIdx -= 1) {
        const items = finishedItemsByMonthIdx[mIdx];
        if (!items.length) continue;
        items.sort((a, b) => (b.finishedOn || '').localeCompare(a.finishedOn || '') || a.title.localeCompare(b.title));
        finishedByMonth.push({
            monthKey: months[mIdx].monthKey,
            monthIndex: mIdx,
            label: MONTH_FULL[mIdx],
            items,
        });
    }

    // Books scoped to the year (completed or read in year) for authors & genres
    const yearScopedBooksMap = new Map();
    for (const { book } of finishedBooksInYear) {
        yearScopedBooksMap.set(String(book.id ?? getBookStableId(book)), book);
    }
    for (const id of yearSessionBookIds) {
        const book = bookMap.get(id);
        if (book) yearScopedBooksMap.set(String(book.id ?? getBookStableId(book)), book);
    }
    const yearScopedBooks = Array.from(yearScopedBooksMap.values());

    const topAuthors = scope === 'games' ? [] : buildBookRanking(yearScopedBooks, bookAuthorList, 8);
    const topGenres = scope === 'games' ? [] : buildBookRanking(yearScopedBooks, bookGenreList, 8);

    let elapsedMonths;
    if (resolvedYear === currentYear) {
        elapsedMonths = Math.max(1, Number(resolvedTodayKey.slice(5, 7)) || 1);
    } else if (resolvedYear < currentYear) {
        elapsedMonths = 12;
    } else {
        elapsedMonths = 0;
    }

    const readingMinutes = round1(rawReadingTotal);
    const gamingMinutes = round1(rawGamingTotal);
    const totalMinutes = round1(rawReadingTotal + rawGamingTotal);

    return {
        year: resolvedYear,
        months,
        summary: {
            year: resolvedYear,
            booksFinished,
            gamesFinished,
            avgBooksPerMonth: elapsedMonths > 0 ? round1(booksFinished / elapsedMonths) : 0,
            bestBooksMonth,
            bestTimeMonth,
            totalMinutes,
            readingMinutes,
            gamingMinutes,
            totalPages,
            historicalMinutes,
            activeDays: activeDates.size,
            avgRating,
            ratedCount,
            yearlyBookGoal: Math.max(0, num(goals?.yearlyBooks)),
            yearlyGameGoal: Math.max(0, num(goals?.yearlyGames)),
        },
        ratingDistribution,
        topBooksByPages,
        finishedByMonth,
        topAuthors,
        topGenres,
    };
}

/**
 * Builds the All-Time Chronicle view model.
 */
export function buildAllTimeChronicle({
    books = [],
    games = [],
    sessions = [],
    historicalAggregates = [],
    journalEntries = [],
    scope = 'combined',
    timezone = DEFAULT_TIMEZONE,
    todayKey,
    preparedContext = null,
} = {}) {
    const resolvedTodayKey = todayKey || getCurrentLocalDateKey(timezone);
    const safeAggregates = arr(historicalAggregates);
    const safeJournal = arr(journalEntries);

    const ctx = preparedContext || prepareChronicleContext({ books, games, sessions, timezone });
    const { safeBooks, safeGames, allDailySessions, bookDailySessions, gameDailySessions } = ctx;
    const scopedSessions = scope === 'books'
        ? bookDailySessions
        : scope === 'games'
            ? gameDailySessions
            : allDailySessions;

    // Reconcile Bookmory historical aggregates against native timer sessions (no double-counting!)
    const reconciled = reconcileBookmoryHistoricalTime(safeAggregates, bookDailySessions);

    // Earliest year across books, sessions, and historical aggregates
    let readingSinceYear = null;
    const considerDate = (dateKey) => {
        if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return;
        const y = Number(dateKey.slice(0, 4));
        if (y >= 1900 && y <= 2100 && (readingSinceYear === null || y < readingSinceYear)) {
            readingSinceYear = y;
        }
    };

    for (const book of safeBooks) {
        considerDate(bookStartKey(book, timezone));
        considerDate(bookFinishKey(book, timezone));
    }
    if (scope === 'games') {
        for (const game of safeGames) {
            considerDate(gameStartKey(game, timezone));
            considerDate(gameFinishKey(game, timezone));
        }
    }
    for (const s of scopedSessions) {
        considerDate(s.dateKey);
    }
    for (const agg of safeAggregates) {
        considerDate(toLocalDateKey(agg?.dateRange?.start, timezone));
        considerDate(toLocalDateKey(agg?.dateRange?.end, timezone));
    }

    // Totals
    const completedBooks = safeBooks.filter((b) => normalizeBookStatus(b?.status) === 'completed');
    const completedGames = safeGames.filter((g) => normalizeGameStatus(g?.status) === 'completed');

    const rawTrackedReading = bookDailySessions.reduce((sum, s) => sum + s.minutes, 0);
    const rawVerifiedGaming = gameDailySessions.reduce((sum, s) => sum + s.minutes, 0);
    const trackedReadingMinutes = round1(rawTrackedReading);
    const historicalReadingMinutes = reconciled.undatedMinutes;
    const totalKnownReadingMinutes = round1(trackedReadingMinutes + historicalReadingMinutes);
    const verifiedGameMinutes = round1(rawVerifiedGaming);
    const baselineGameHours = round1(
        safeGames.reduce((sum, g) => sum + Math.max(0, num(g?.baselineHours ?? g?.hoursPlayed)), 0),
    );
    const trackedPages = bookDailySessions.reduce((sum, s) => sum + s.pages, 0);
    const knownCompletedPages = completedBooks.reduce((sum, b) => sum + bookTotalPages(b), 0);

    const activeDateKeys = new Set(scopedSessions.map((s) => s.dateKey));
    const { currentStreak, bestStreak } = computeStreaks(activeDateKeys, resolvedTodayKey);

    const notesCount = safeJournal.length;
    const quotesCount = safeJournal.filter((j) => (j?.type || j?.entryType) === 'book_quote').length;

    // Books/games/activity grouped by year (sorted ascending)
    const yearMap = new Map();
    const ensureYearRow = (yr) => {
        if (!Number.isInteger(yr) || yr < 1900 || yr > 2100) return null;
        let row = yearMap.get(yr);
        if (!row) {
            row = { year: yr, booksFinished: 0, gamesFinished: 0, _rawMinutes: 0, minutes: 0, pages: 0 };
            yearMap.set(yr, row);
        }
        return row;
    };

    if (scope !== 'games') {
        for (const book of completedBooks) {
            const finKey = bookFinishKey(book, timezone);
            if (!finKey) continue;
            const row = ensureYearRow(Number(finKey.slice(0, 4)));
            if (row) row.booksFinished += 1;
        }
    }
    if (scope !== 'books') {
        for (const game of completedGames) {
            const finKey = gameFinishKey(game, timezone);
            if (!finKey) continue;
            const row = ensureYearRow(Number(finKey.slice(0, 4)));
            if (row) row.gamesFinished += 1;
        }
    }
    for (const s of scopedSessions) {
        const row = ensureYearRow(Number(s.dateKey.slice(0, 4)));
        if (row) {
            row._rawMinutes += s.minutes;
            row.pages += s.pages;
        }
    }

    const booksByYear = Array.from(yearMap.values())
        .sort((a, b) => a.year - b.year)
        .map(({ year: yr, booksFinished, gamesFinished, _rawMinutes, pages }) => ({
            year: yr,
            booksFinished,
            gamesFinished,
            minutes: round1(_rawMinutes),
            pages,
        }));

    const yearlyAvgBooks = booksByYear.length > 0
        ? round1(booksByYear.reduce((sum, row) => sum + row.booksFinished, 0) / booksByYear.length)
        : 0;

    let bestYear = null;
    for (const row of booksByYear) {
        if (row.booksFinished > 0 && (!bestYear || row.booksFinished > bestYear.booksFinished)) {
            bestYear = { year: row.year, booksFinished: row.booksFinished };
        }
    }

    // All-time rating distribution across all rated books (skipped for games-only scope)
    const { distribution: ratingDistribution, ratedCount, avgRating } = scope === 'games'
        ? { distribution: RATING_BUCKETS.map((rating) => ({ rating, count: 0, pct: 0 })), ratedCount: 0, avgRating: null }
        : buildRatingDistribution(safeBooks);

    // Top 8 Authors, Publishers, Genres with sampleBooks for cloth spine pips
    const topAuthors = scope === 'games' ? [] : buildBookRanking(safeBooks, bookAuthorList, 8);
    const topPublishers = scope === 'games' ? [] : buildBookRanking(safeBooks, bookPublisherList, 8);
    const topGenres = scope === 'games' ? [] : buildBookRanking(safeBooks, bookGenreList, 8);

    // Shelf summary using canonical bookSeries helpers
    const seriesRows = scope === 'games' ? [] : buildSeriesShelfRows(safeBooks);
    const seriesCount = seriesRows.filter((row) => row.badge === 'Series').length;

    const collectionsSet = new Set();
    let pausedCount = 0;
    let droppedCount = 0;
    let wishlistCount = 0;
    let favoritesCount = 0;
    let rereadingCount = 0;
    let readingCount = 0;
    let wantToReadCount = 0;

    for (const book of safeBooks) {
        if (!book) continue;
        const status = normalizeBookStatus(book.status);
        if (status === 'paused') pausedCount += 1;
        else if (status === 'dropped') droppedCount += 1;
        else if (status === 'rereading') rereadingCount += 1;
        else if (status === 'reading') readingCount += 1;
        else if (status === 'want-to-read') wantToReadCount += 1;

        if (book.wishlist) wishlistCount += 1;
        if (book.favorite) favoritesCount += 1;

        const shelves = [
            ...arr(book.customShelves),
            ...arr(book.collections),
            ...arr(book.shelves),
        ];
        for (const shelf of shelves) {
            const clean = String(shelf || '').trim().toLowerCase();
            if (clean) collectionsSet.add(clean);
        }
    }

    return {
        readingSinceYear,
        totals: {
            finishedBooks: completedBooks.length,
            finishedGames: completedGames.length,
            totalLibraryBooks: safeBooks.length,
            totalLibraryGames: safeGames.length,
            trackedReadingMinutes,
            historicalReadingMinutes,
            reconciledHistoricalMinutes: reconciled.reconciledMinutes,
            totalKnownReadingMinutes,
            verifiedGameMinutes,
            baselineGameHours,
            trackedPages,
            knownCompletedPages,
            activeDays: activeDateKeys.size,
            notesCount,
            quotesCount,
            currentStreak,
            bestStreak,
        },
        booksByYear,
        yearlyAvgBooks,
        bestYear,
        ratingDistribution,
        avgRating,
        ratedCount,
        topAuthors,
        topPublishers,
        topGenres,
        shelfSummary: {
            seriesCount,
            collectionsCount: collectionsSet.size,
            pausedCount,
            droppedCount,
            wishlistCount,
            favoritesCount,
            rereadingCount,
            readingCount,
            wantToReadCount,
        },
    };
}
