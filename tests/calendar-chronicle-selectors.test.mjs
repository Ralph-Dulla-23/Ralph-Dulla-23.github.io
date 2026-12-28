import test from 'node:test';
import assert from 'node:assert/strict';

import {
    normalizeBookStatus,
    canTransitionBookStatus,
    transitionBookStatus,
} from '../src/domain/status.js';
import {
    isDailyActivitySession,
    buildCalendarMonthModel,
} from '../src/domain/selectors/calendarMonthModel.js';
import {
    RATING_BUCKETS,
    buildMonthlyChronicle,
    buildAnnualChronicle,
    buildAllTimeChronicle,
} from '../src/domain/selectors/chronicleSelectors.js';
import {
    computeToggledPlannedBooks,
    mergeReadingGoalsUpdate,
} from '../src/hooks/useReadingGoals.js';

const TZ = 'Asia/Manila';

test('status.js: normalizeBookStatus supports rereading aliases while preserving canonical mappings', () => {
    assert.equal(normalizeBookStatus('rereading'), 'rereading');
    assert.equal(normalizeBookStatus('re-reading'), 'rereading');
    assert.equal(normalizeBookStatus('re_reading'), 'rereading');
    assert.equal(normalizeBookStatus('Re-Reading'), 'rereading');
    assert.equal(normalizeBookStatus('re reading'), 'rereading');

    // Preserve existing canonical statuses
    assert.equal(normalizeBookStatus('want-to-read'), 'want-to-read');
    assert.equal(normalizeBookStatus('want_to_read'), 'want-to-read');
    assert.equal(normalizeBookStatus('to-read'), 'want-to-read');
    assert.equal(normalizeBookStatus('reading'), 'reading');
    assert.equal(normalizeBookStatus('completed'), 'completed');
    assert.equal(normalizeBookStatus('finished'), 'completed');
    assert.equal(normalizeBookStatus('paused'), 'paused');
    assert.equal(normalizeBookStatus('dropped'), 'dropped');

    assert.equal(canTransitionBookStatus('completed', 'rereading'), true);
    assert.equal(canTransitionBookStatus('rereading', 'completed'), true);
    const attempt = transitionBookStatus({ status: 'completed', completedOn: '2026-01-01' }, 'rereading');
    assert.equal(attempt.status, 'in_progress');
    assert.equal(attempt.completedOn, null);
});

test('isDailyActivitySession strictly rejects historical aggregates and Bookmory summaries', () => {
    assert.equal(isDailyActivitySession(null), false);
    assert.equal(isDailyActivitySession({ id: 's1', isDailySession: false }), false);
    assert.equal(isDailyActivitySession({ id: 's2', source: 'bookmory' }), false);
    assert.equal(isDailyActivitySession({ id: 's3', source: 'import_aggregate' }), false);
    assert.equal(isDailyActivitySession({ id: 'bookmory_12345' }), false);
    assert.equal(isDailyActivitySession({ id: 'BOOKMORY_abc' }), false);

    assert.equal(isDailyActivitySession({ id: 'sess_1', source: 'timer', isDailySession: true }), true);
    assert.equal(isDailyActivitySession({ id: 'sess_2', source: 'manual' }), true);
});

test('buildCalendarMonthModel: lenses, aggregate exclusion, streak bands, wax seal rating, and MoM deltas', () => {
    // October 2026 starts on Thursday (Mon=0, Tue=1, Wed=2, Thu=3)
    const books = [
        {
            id: '7990753',
            title: 'Caraval',
            author: 'Stephanie Garber',
            status: 'completed',
            pages: 407,
            rating: 4.5,
            startedOn: '2026-10-05',
            finishedOn: '2026-10-10',
        },
        {
            id: '9242465',
            title: 'Legendary',
            author: 'Stephanie Garber',
            status: 'completed',
            pages: 451,
            rating: 5,
            startedOn: '2026-10-11',
            finishedOn: '2026-10-14', // finished with NO timer session on 10-14!
        },
    ];
    const games = [
        {
            id: 'g1',
            title: 'Hades II',
            status: 'completed',
            platform: 'PC',
            rating: 9,
            startedOn: '2026-10-06',
            finishedOn: '2026-10-12',
        },
    ];
    const sessions = [
        // Previous month (Sep 2026) baseline for MoM deltas: 2 days, 60 min, 40 pages
        { id: 'sep1', mediaType: 'book', bookId: '7990753', date: '2026-09-20', minutes: 35, pagesRead: 25 },
        { id: 'sep2', mediaType: 'book', bookId: '7990753', date: '2026-09-21', minutes: 25, pagesRead: 15 },

        // Week of Oct 5 (Mon) - Oct 11 (Sun):
        // Mon Oct 5, Tue Oct 6, Wed Oct 7 -> 3-day streak ('start', 'mid', 'end')
        { id: 'oct5', mediaType: 'book', bookId: '7990753', startedAt: '2026-10-05T10:00:00+08:00', activeSeconds: 1800, pagesRead: 30 },
        { id: 'oct6', mediaType: 'game', gameId: 'g1', startedAt: '2026-10-06T12:00:00+08:00', activeSeconds: 3600 },
        // 16:30 UTC on Oct 6 is 00:30 on Oct 7 in Asia/Manila!
        { id: 'oct7', mediaType: 'book', bookId: '7990753', startedAt: '2026-10-06T16:30:00Z', activeSeconds: 2400, pagesRead: 40 },

        // Sat Oct 10 -> isolated single day ('single'), also book finish day
        { id: 'oct10', mediaType: 'book', bookId: '7990753', date: '2026-10-10', minutes: 45, pagesRead: 50 },

        // Historical aggregates that MUST be ignored everywhere
        { id: 'bookmory_agg1', mediaType: 'book', bookId: '7990753', date: '2026-10-08', minutes: 500, pagesRead: 300 },
        { id: 'hist_agg2', mediaType: 'book', bookId: '9242465', date: '2026-10-09', isDailySession: false, minutes: 300, pagesRead: 200 },
        { id: 'imp_agg3', mediaType: 'book', bookId: '9242465', date: '2026-10-14', source: 'import_aggregate', minutes: 200, pagesRead: 100 },
    ];
    const journalEntries = [
        { id: 'n1', date: '2026-10-08', type: 'book_quote', linkedMediaId: '7990753', title: 'Caraval quote', body: 'Remember, it is only a game.' },
    ];

    // Lens: 'sessions'
    const model = buildCalendarMonthModel({
        year: 2026,
        month: 9, // October (0-indexed)
        books,
        games,
        sessions,
        journalEntries,
        mediaFilter: 'all',
        lens: 'sessions',
        timezone: TZ,
        todayKey: '2026-10-15',
    });

    assert.equal(model.weekdays[0], 'Mon');
    assert.equal(model.firstDayOffset, 3); // Oct 1, 2026 is Thursday
    assert.equal(model.daysInMonth, 31);
    assert.equal(model.cells.length % 7, 0);
    assert.equal(model.weeks.length * 7, model.cells.length);

    const byKey = new Map(model.cells.map((c) => [c.dateKey, c]));

    // Connected streak bands in week of Oct 5..11
    assert.equal(byKey.get('2026-10-05').streakBand, 'start');
    assert.equal(byKey.get('2026-10-06').streakBand, 'mid');
    assert.equal(byKey.get('2026-10-07').streakBand, 'end');
    // Historical aggregate days (Oct 8, Oct 9) must stay 'none' with 0 sessions
    assert.equal(byKey.get('2026-10-08').daySessions.length, 0);
    assert.equal(byKey.get('2026-10-08').streakBand, 'none');
    assert.equal(byKey.get('2026-10-09').daySessions.length, 0);
    assert.equal(byKey.get('2026-10-09').streakBand, 'none');
    // Oct 10 is isolated daily session + book finish day
    assert.equal(byKey.get('2026-10-10').streakBand, 'single');
    const oct10Lens = byKey.get('2026-10-10').lensItems;
    assert.equal(oct10Lens.length, 1);
    assert.equal(oct10Lens[0].isFinishedOnDay, true);
    assert.equal(oct10Lens[0].rating, 4.5);

    // Oct 14 has NO daily session (import_aggregate excluded), but Legendary finished on Oct 14:
    // sessions lens must include it with wax seal rating, while streakBand stays 'none'!
    const oct14 = byKey.get('2026-10-14');
    assert.equal(oct14.daySessions.length, 0);
    assert.equal(oct14.streakBand, 'none');
    assert.equal(oct14.lensItems.length, 1);
    assert.equal(oct14.lensItems[0].id, '9242465');
    assert.equal(oct14.lensItems[0].isFinishedOnDay, true);
    assert.equal(oct14.lensItems[0].rating, 5);
    assert.equal(oct14.lensItems[0].session, null);

    // Colophon totals & MoM deltas
    // Oct sessions: 30m (book) + 60m (game) + 40m (book) + 45m (book) = 175m total, 115m reading, 60m gaming, 120 pages, 4 active days
    assert.equal(model.colophon.monthKey, '2026-10');
    assert.equal(model.colophon.elapsedDays, 15);
    assert.equal(model.colophon.activeDays, 4);
    assert.equal(model.colophon.activePct, Math.round((4 / 15) * 100));
    assert.equal(model.colophon.readingMinutes, 115);
    assert.equal(model.colophon.gamingMinutes, 60);
    assert.equal(model.colophon.totalMinutes, 175);
    assert.equal(model.colophon.totalPages, 120);
    assert.equal(model.colophon.finishedBooksCount, 2);
    assert.equal(model.colophon.finishedGamesCount, 1);
    assert.equal(model.colophon.monthBestStreak, 3);
    assert.equal(model.colophon.currentStreak, 0); // last session Oct 10, today is Oct 15
    assert.equal(model.colophon.deltas.prevMonthKey, '2026-09');
    assert.equal(model.colophon.deltas.minutesDelta, 115); // 175 - 60
    assert.equal(model.colophon.deltas.pagesDelta, 80); // 120 - 40
    assert.equal(model.colophon.deltas.activeDaysDelta, 2); // 4 - 2

    // Lens: 'finished'
    const finishedModel = buildCalendarMonthModel({
        year: 2026,
        month: 9,
        books,
        games,
        sessions,
        journalEntries,
        lens: 'finished',
        timezone: TZ,
        todayKey: '2026-10-15',
    });
    const finByKey = new Map(finishedModel.cells.map((c) => [c.dateKey, c]));
    assert.equal(finByKey.get('2026-10-05').lensItems.length, 0);
    assert.equal(finByKey.get('2026-10-12').lensItems.length, 1);
    assert.equal(finByKey.get('2026-10-12').lensItems[0].mediaType, 'game');
    assert.equal(finByKey.get('2026-10-14').lensItems[0].rating, 5);

    // Lens: 'started'
    const startedModel = buildCalendarMonthModel({
        year: 2026,
        month: 9,
        books,
        games,
        sessions,
        journalEntries,
        lens: 'started',
        timezone: TZ,
        todayKey: '2026-10-15',
    });
    const startByKey = new Map(startedModel.cells.map((c) => [c.dateKey, c]));
    assert.equal(startByKey.get('2026-10-05').lensItems.length, 1);
    assert.equal(startByKey.get('2026-10-05').lensItems[0].isStartedOnDay, true);
    assert.equal(startByKey.get('2026-10-11').lensItems[0].id, '9242465');

    // Lens: 'notes'
    const notesModel = buildCalendarMonthModel({
        year: 2026,
        month: 9,
        books,
        games,
        sessions,
        journalEntries,
        lens: 'notes',
        timezone: TZ,
        todayKey: '2026-10-15',
    });
    const notesByKey = new Map(notesModel.cells.map((c) => [c.dateKey, c]));
    assert.equal(notesByKey.get('2026-10-08').lensItems.length, 1);
    assert.equal(notesByKey.get('2026-10-08').lensItems[0].item.title, 'Caraval');
    assert.equal(notesByKey.get('2026-10-08').lensItems[0].isNoteDay, true);

    // mediaFilter: 'books' excludes game sessions and finished games
    const booksOnly = buildCalendarMonthModel({
        year: 2026,
        month: 9,
        books,
        games,
        sessions,
        journalEntries,
        mediaFilter: 'books',
        timezone: TZ,
        todayKey: '2026-10-15',
    });
    assert.equal(booksOnly.colophon.gamingMinutes, 0);
    assert.equal(booksOnly.colophon.finishedGamesCount, 0);
    assert.equal(booksOnly.colophon.activeDays, 3); // Oct 5, 7, 10
});

test('buildMonthlyChronicle: daily series, MoM deltas, X/Y days, % start -> % end, and planned books', () => {
    const books = [
        { id: 'b1', title: 'Finished Book', author: 'Author A', status: 'completed', pages: 300, rating: 4.5, startedOn: '2026-10-01', finishedOn: '2026-10-08' },
        { id: 'b2', title: 'In Progress Book', author: 'Author B', status: 'reading', pages: 400, currentPage: 160, startedOn: '2026-10-09' },
        { id: 'b3', title: 'Unknown Length Book', author: 'Author C', status: 'reading', pages: null, currentPage: 0 },
        { id: 'b4', title: 'Planned TBR', author: 'Author D', status: 'want-to-read', pages: 360, currentPage: 0 },
    ];
    const sessions = [
        // Previous month (Sep): 1 day, 30 min, 30 pages
        { id: 's_prev', mediaType: 'book', bookId: 'b1', date: '2026-09-28', activeSeconds: 1800, pagesRead: 30 },
        // Oct 2, 3, 4 streak
        { id: 's1', mediaType: 'book', bookId: 'b1', date: '2026-10-02', startedAt: '2026-10-02T09:00:00+08:00', activeSeconds: 3600, startPage: 0, endPage: 60, pagesRead: 60 },
        { id: 's2', mediaType: 'book', bookId: 'b2', date: '2026-10-03', startedAt: '2026-10-03T09:00:00+08:00', activeSeconds: 1800, startPage: 40, endPage: 100, pagesRead: 60 },
        { id: 's3', mediaType: 'book', bookId: 'b2', date: '2026-10-04', startedAt: '2026-10-04T09:00:00+08:00', activeSeconds: 1800, startPage: 100, endPage: 160, pagesRead: 60 },
        { id: 's4', mediaType: 'book', bookId: 'b3', date: '2026-10-10', startedAt: '2026-10-10T09:00:00+08:00', activeSeconds: 1800, pagesRead: 20 },
        // Historical aggregate excluded
        { id: 'bookmory_bad', mediaType: 'book', bookId: 'b1', date: '2026-10-05', minutes: 999, pagesRead: 500 },
    ];
    const goals = {
        yearlyBooks: 24,
        plannedBooksByMonth: {
            '2026-10': ['b4'],
        },
    };

    const chronicle = buildMonthlyChronicle({
        books,
        games: [],
        sessions,
        goals,
        monthKey: '2026-10',
        scope: 'combined',
        timezone: TZ,
        todayKey: '2026-10-10',
    });

    assert.equal(chronicle.dailySeries.length, 31);
    assert.equal(chronicle.summary.activeDays, 4);
    assert.equal(chronicle.summary.elapsedDays, 10);
    assert.equal(chronicle.summary.daysInMonth, 31);
    assert.equal(chronicle.summary.totalMinutes, 150);
    assert.equal(chronicle.summary.totalPages, 200);
    assert.equal(chronicle.summary.dailyAvgPages, 20);
    assert.equal(chronicle.summary.dailyAvgMinutes, 15);
    assert.equal(chronicle.summary.finishedBooksCount, 1);
    assert.equal(chronicle.summary.currentStreak, 1); // active on todayKey 2026-10-10
    assert.deepEqual(chronicle.summary.bestStreak, { length: 3, start: '2026-10-02', end: '2026-10-04' });

    assert.deepEqual(chronicle.streakBrackets, [
        { startDay: 2, endDay: 4, length: 3 },
        { startDay: 10, endDay: 10, length: 1 },
    ]);
    assert.equal(chronicle.peakMinutesDay.day, 2);
    assert.equal(chronicle.peakPagesDay.day, 2);

    // MoM deltas vs Sep 2026 (30 min, 30 pages, 1 active day)
    assert.equal(chronicle.deltas.prevMonthKey, '2026-09');
    assert.equal(chronicle.deltas.minutesDelta, 120);
    assert.equal(chronicle.deltas.pagesDelta, 170);
    assert.equal(chronicle.deltas.activeDaysDelta, 3);

    // In-progress books exclude finished b1; b2 shows 10% -> 40% (40/400 -> 160/400); b3 has null %
    assert.equal(chronicle.inProgressInMonth.length, 2);
    const b2Prog = chronicle.inProgressInMonth.find((x) => x.id === 'b2');
    assert.equal(b2Prog.pagesReadInMonth, 120);
    assert.equal(b2Prog.minutesInMonth, 60);
    assert.equal(b2Prog.startPct, 10);
    assert.equal(b2Prog.endPct, 40);

    const b3Prog = chronicle.inProgressInMonth.find((x) => x.id === 'b3');
    assert.equal(b3Prog.startPct, null);
    assert.equal(b3Prog.endPct, null);

    // Planned books resolved with pace estimate
    // Timed sessions total: 230 pages / 180 min = 76.7 pages/hour
    assert.deepEqual(chronicle.plannedBookIds, ['b4']);
    assert.equal(chronicle.plannedBooks.length, 1);
    assert.equal(chronicle.plannedBooks[0].title, 'Planned TBR');
    assert.ok(chronicle.plannedBooks[0].estimatedHours > 0);
});

test('buildAnnualChronicle: fixed 12-month Jan-Dec series, ordered 5.0->0.5 rating distribution, Dec->Jan finishes', () => {
    const books = [
        { id: 'b1', title: 'Short Gem', author: 'Alpha', status: 'completed', pages: 210, rating: 5, startedOn: '2026-01-02', finishedOn: '2026-01-10', genres: ['Fantasy'] },
        { id: 'b2', title: 'Epic Tome', author: 'Alpha', status: 'completed', pages: 820, rating: 4.5, startedOn: '2026-06-01', finishedOn: '2026-06-20', genres: ['Fantasy', 'Romance'] },
        { id: 'b3', title: 'Winter Tale', author: 'Beta', status: 'completed', pages: 340, rating: 3.5, startedOn: '2026-12-01', finishedOn: '2026-12-12', genres: ['Romance'] },
        { id: 'b_prev', title: 'Last Year Book', author: 'Gamma', status: 'completed', pages: 999, rating: 1, finishedOn: '2025-11-11', genres: ['Sci-Fi'] },
    ];
    const games = [
        { id: 'g1', title: 'Silksong', status: 'finished', platform: 'Switch', finishedOn: '2026-06-25', rating: 9 },
    ];
    const sessions = [
        { id: 's1', mediaType: 'book', bookId: 'b1', date: '2026-01-05', minutes: 90, pagesRead: 100 },
        { id: 's2', mediaType: 'book', bookId: 'b2', date: '2026-06-10', minutes: 200, pagesRead: 250 },
        { id: 's3', mediaType: 'game', gameId: 'g1', date: '2026-06-11', minutes: 120 },
    ];

    const annual = buildAnnualChronicle({
        books,
        games,
        sessions,
        historicalAggregates: [],
        goals: { yearlyBooks: 12, yearlyGames: 4 },
        year: 2026,
        scope: 'combined',
        timezone: TZ,
        todayKey: '2026-12-20',
    });

    assert.equal(annual.months.length, 12);
    assert.deepEqual(
        annual.months.map((m) => m.label),
        ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    );
    assert.equal(annual.summary.booksFinished, 3);
    assert.equal(annual.summary.gamesFinished, 1);
    assert.equal(annual.summary.totalMinutes, 410);
    assert.equal(annual.summary.totalPages, 350);
    assert.equal(annual.summary.bestTimeMonth.label, 'Jun');
    assert.equal(annual.summary.ratedCount, 3);
    assert.equal(annual.summary.avgRating, 4.3);

    // Ordered 5.0 down to 0.5 rating distribution
    assert.deepEqual(annual.ratingDistribution.map((r) => r.rating), RATING_BUCKETS);
    assert.equal(annual.ratingDistribution[0].rating, 5);
    assert.equal(annual.ratingDistribution[0].count, 1);
    assert.equal(annual.ratingDistribution[1].rating, 4.5);
    assert.equal(annual.ratingDistribution[1].count, 1);
    assert.equal(annual.ratingDistribution[3].rating, 3.5);
    assert.equal(annual.ratingDistribution[3].count, 1);
    // 2025 book with 1-star rating must NOT pollute 2026 rating distribution
    assert.equal(annual.ratingDistribution.find((r) => r.rating === 1).count, 0);

    // Top books by pages sorted desc (excludes 2025 book)
    assert.equal(annual.topBooksByPages[0].title, 'Epic Tome');
    assert.equal(annual.topBooksByPages[0].pages, 820);
    assert.equal(annual.topBooksByPages.length, 3);

    // Finished grouped Dec down to Jan, skipping empty months
    assert.deepEqual(annual.finishedByMonth.map((g) => g.label), ['December', 'June', 'January']);
    assert.equal(annual.finishedByMonth[1].items.length, 2); // Epic Tome + Silksong in June
});

test('buildAllTimeChronicle: Reading since YYYY, reconciled Bookmory time (no double-counting), best streak, series & collections', () => {
    const books = [
        // 2 Caraval series books (from SERIES_CATALOG) -> 1 multi-book series!
        {
            id: '7990753',
            title: 'Caraval',
            author: 'Stephanie Garber',
            publisher: 'Flatiron Books',
            status: 'completed',
            pages: 407,
            rating: 5,
            favorite: true,
            customShelves: ['Favorites', 'Fae & Magic'],
            genres: ['Fantasy'],
            startedOn: '2023-05-01',
            finishedOn: '2023-05-12',
        },
        {
            id: '9242465',
            title: 'Legendary',
            author: 'Stephanie Garber',
            publisher: 'Flatiron Books',
            status: 'rereading',
            pages: 451,
            rating: 4.5,
            customShelves: ['Fae & Magic'],
            genres: ['Fantasy'],
            startedOn: '2024-02-01',
        },
        {
            id: 'b_paused',
            title: 'Paused Book',
            author: 'Other Author',
            publisher: 'Indie Press',
            status: 'paused',
            pages: 300,
            wishlist: true,
            genres: ['Romance'],
        },
        {
            id: 'b_dropped',
            title: 'Dropped Book',
            author: 'Other Author',
            publisher: 'Indie Press',
            status: 'dropped',
            pages: 250,
            genres: ['Romance'],
        },
        {
            id: 'b_done_2025',
            title: 'Spring Novel',
            author: 'Stephanie Garber',
            publisher: 'Flatiron Books',
            status: 'completed',
            pages: 320,
            rating: 4,
            finishedOn: '2025-04-10',
            genres: ['Fantasy'],
        },
        {
            id: 'b_done_2025_2',
            title: 'Autumn Novel',
            author: 'Rebecca Ross',
            publisher: 'Wednesday Books',
            status: 'completed',
            pages: 380,
            rating: 5,
            finishedOn: '2025-09-15',
            genres: ['Fantasy'],
        },
    ];
    const games = [
        { id: 'g1', title: 'Baldur Gate 3', status: 'finished', baselineHours: 80, finishedOn: '2025-03-01' },
    ];
    const sessions = [
        // Native Bookmory timer sessions for book 7990753 totaling 100 minutes (6000s)
        {
            id: 'native_1',
            mediaType: 'book',
            libraryItemId: '7990753',
            date: '2025-05-01',
            activeSeconds: 3600,
            pagesRead: 60,
            provenance: { source: 'bookmory_native_timer' },
        },
        {
            id: 'native_2',
            mediaType: 'book',
            libraryItemId: '7990753',
            date: '2025-05-02',
            activeSeconds: 2400,
            pagesRead: 40,
            provenance: { source: 'bookmory_native_timer' },
        },
        {
            id: 'native_3',
            mediaType: 'book',
            libraryItemId: '9242465',
            date: '2025-05-03',
            activeSeconds: 1800,
            pagesRead: 30,
        },
        {
            id: 'game_s1',
            mediaType: 'game',
            libraryItemId: 'g1',
            date: '2025-05-04',
            activeSeconds: 3600,
        },
    ];
    // Bookmory aggregate says 180 min for book 7990753; 100 min are already in native timer sessions!
    // Reconciled undated historical minutes MUST be 80 (not 180!) so total known reading time = 130 + 80 = 210 (not 310!).
    const historicalAggregates = [
        {
            id: 'agg_caraval',
            mediaType: 'book',
            mediaId: '7990753',
            isDailySession: false,
            totalMinutes: 180,
            dateRange: { start: '2022-11-01', end: '2022-11-15' },
        },
    ];
    const journalEntries = [
        { id: 'j1', type: 'book_quote', date: '2025-05-01' },
        { id: 'j2', type: 'reflection', date: '2025-05-02' },
    ];

    const allTime = buildAllTimeChronicle({
        books,
        games,
        sessions,
        historicalAggregates,
        journalEntries,
        scope: 'combined',
        timezone: TZ,
        todayKey: '2025-05-05',
    });

    // Earliest year comes from historical aggregate (2022)
    assert.equal(allTime.readingSinceYear, 2022);

    // Reconciled Bookmory time prevents double counting
    assert.equal(allTime.totals.trackedReadingMinutes, 130); // 60 + 40 + 30
    assert.equal(allTime.totals.historicalReadingMinutes, 80); // 180 - 100 reconciled!
    assert.equal(allTime.totals.totalKnownReadingMinutes, 210); // 130 + 80
    assert.equal(allTime.totals.verifiedGameMinutes, 60);
    assert.equal(allTime.totals.baselineGameHours, 80);
    assert.equal(allTime.totals.trackedPages, 130);
    assert.equal(allTime.totals.knownCompletedPages, 407 + 320 + 380);
    assert.equal(allTime.totals.notesCount, 2);
    assert.equal(allTime.totals.quotesCount, 1);

    // Best streak & current streak (2025-05-01..2025-05-04, yesterday relative to 2025-05-05)
    assert.deepEqual(allTime.totals.bestStreak, { length: 4, start: '2025-05-01', end: '2025-05-04' });
    assert.equal(allTime.totals.currentStreak, 4);

    // booksByYear sorted ascending, bestYear, yearlyAvgBooks
    assert.deepEqual(allTime.booksByYear.map((y) => y.year), [2023, 2025]);
    assert.deepEqual(allTime.bestYear, { year: 2025, booksFinished: 2 });
    assert.equal(allTime.yearlyAvgBooks, 1.5); // (1 + 2) / 2

    // Rating distribution ordered 5.0 -> 0.5
    assert.deepEqual(allTime.ratingDistribution.map((r) => r.rating), RATING_BUCKETS);
    assert.equal(allTime.ratedCount, 4);
    assert.equal(allTime.avgRating, 4.6); // (5 + 4.5 + 4 + 5) / 4 = 4.625 -> 4.6

    // Top Authors / Publishers / Genres carry sampleBooks for cloth spine pips
    assert.equal(allTime.topAuthors[0].name, 'Stephanie Garber');
    assert.equal(allTime.topAuthors[0].count, 3);
    assert.equal(allTime.topAuthors[0].finishedCount, 2);
    assert.equal(allTime.topAuthors[0].sampleBooks.length, 3);
    assert.equal(allTime.topPublishers[0].name, 'Flatiron Books');
    assert.equal(allTime.topGenres[0].name, 'Fantasy');

    // Shelf summary
    assert.equal(allTime.shelfSummary.seriesCount, 1); // Caraval (2 books)
    assert.equal(allTime.shelfSummary.collectionsCount, 2); // 'favorites', 'fae & magic'
    assert.equal(allTime.shelfSummary.pausedCount, 1);
    assert.equal(allTime.shelfSummary.droppedCount, 1);
    assert.equal(allTime.shelfSummary.wishlistCount, 1);
    assert.equal(allTime.shelfSummary.favoritesCount, 1);
    assert.equal(allTime.shelfSummary.rereadingCount, 1);
});

test('useReadingGoals helpers: togglePlannedBook and mergeReadingGoalsUpdate never clobber existing goal fields', () => {
    const existing = {
        yearlyBooks: 36,
        monthlyBooks: 3,
        dailyMinutes: 45,
        weeklyMinutes: 300,
        yearlyGames: 12,
        history: [{ date: '2026-01-01', yearlyBooks: 36, monthlyBooks: 3, dailyMinutes: 45, weeklyMinutes: 300, yearlyGames: 12 }],
        plannedBooksByMonth: {
            '2026-09': ['book_old'],
        },
    };

    const added = computeToggledPlannedBooks(existing, '2026-10', 'book_1');
    assert.deepEqual(added.plannedBooksByMonth['2026-10'], ['book_1']);
    assert.deepEqual(added.plannedBooksByMonth['2026-09'], ['book_old']);
    assert.equal(added.yearlyBooks, 36);
    assert.equal(added.dailyMinutes, 45);
    assert.equal(added.history.length, 1);

    const addedSecond = computeToggledPlannedBooks(added, '2026-10', 'book_2');
    assert.deepEqual(addedSecond.plannedBooksByMonth['2026-10'], ['book_1', 'book_2']);

    const removedFirst = computeToggledPlannedBooks(addedSecond, '2026-10', 'book_1');
    assert.deepEqual(removedFirst.plannedBooksByMonth['2026-10'], ['book_2']);

    const updated = mergeReadingGoalsUpdate(removedFirst, { monthlyBooks: 4 }, '2026-10-15');
    assert.equal(updated.monthlyBooks, 4);
    assert.equal(updated.yearlyBooks, 36);
    assert.deepEqual(updated.plannedBooksByMonth['2026-10'], ['book_2']);
    assert.equal(updated.history.length, 2);
    assert.equal(updated.history[1].date, '2026-10-15');
});
