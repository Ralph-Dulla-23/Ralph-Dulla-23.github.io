import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const migrationUrl = pathToFileURL(path.resolve(__dirname, '../src/domain/migrationEngine.js')).href;
const repoUrl = pathToFileURL(path.resolve(__dirname, '../src/domain/repository/diaryRepository.js')).href;
const validatorsUrl = pathToFileURL(path.resolve(__dirname, '../src/domain/validators.js')).href;

function makeNativeCandidate({
    sid = 'native_crooked123',
    title = 'Crooked Kingdom',
    isbn = '9781627792134',
    status = 'reading',
    current = 108,
    total = 546,
    favorite = true,
    wishlist = false,
    customShelves = ['Favorite'],
    tags = ['Fantasy', 'Heist'],
    cover = 'https://bookmory.example/crooked.jpg',
    pagesRead = 42,
    startPage = 66,
    endPage = 108,
    includeJournal = false,
} = {}) {
    return {
        item: {
            schemaVersion: 2,
            id: sid,
            mediaType: 'book',
            title,
            creators: ['Leigh Bardugo'],
            status,
            rating: status === 'completed' ? 5 : null,
            ratingScale: 5,
            isbn,
            publisher: 'Henry Holt',
            publicationDate: '2016-09-27',
            language: 'en',
            bookFormat: 'PAPER',
            tags,
            genres: tags,
            customShelves,
            wishlist,
            favorite,
            visibility: 'private',
            cover,
            purchases: [],
            bookmoryLogCount: 1,
            progress: { unit: 'page', current, total },
            startedOn: '2026-12-20',
            finishedOn: status === 'completed' ? '2026-12-28' : null,
            provenance: { source: 'bookmory_native', sourceKey: `bookmory_native:${sid}` },
        },
        attempts: [
            {
                schemaVersion: 2,
                id: `${sid}_attempt_1`,
                libraryItemId: sid,
                ordinal: 1,
                status: status === 'completed' ? 'completed' : 'in_progress',
                startedOn: '2026-12-20',
                completedOn: status === 'completed' ? '2026-12-28' : null,
                rating: status === 'completed' ? 5 : null,
                progress: { unit: 'page', current, total },
                provenance: { source: 'bookmory_native', sourceKey: `${sid}:read:1` },
            },
        ],
        sessions: [
            {
                schemaVersion: 2,
                id: `${sid}_timer_1_1_abc123`,
                libraryItemId: sid,
                attemptId: `${sid}_attempt_1`,
                mediaType: 'book',
                source: 'timer',
                startedAt: '2026-12-27T14:30:00Z',
                date: '2026-12-27',
                activeSeconds: 2400,
                startPage,
                endPage,
                pagesRead,
                itemTitle: title,
                itemCover: cover,
                timezone: 'Asia/Manila',
                isDailySession: true,
                provenance: { source: 'bookmory_native_timer', sourceKey: `${sid}:read:1:timer:1` },
            },
        ],
        historicalAggregates: [],
        journalEntries: includeJournal
            ? [
                  {
                      schemaVersion: 2,
                      id: `${sid}_review_1`,
                      linkedMediaId: sid,
                      linkedMediaType: 'book',
                      mediaType: 'book',
                      type: 'review',
                      title: `${title}: Reading note`,
                      body: 'Top 1 no doubt',
                      tags: [],
                      visibility: 'private',
                      date: '2026-12-28',
                      createdAt: '2026-12-28T05:00:00Z',
                      updatedAt: '2026-12-28T05:00:00Z',
                      provenance: { source: 'bookmory_native', sourceKey: `${sid}:read:1` },
                  },
              ]
            : [],
    };
}

test('TC-01: Native import matches existing book ID, remaps children, advances reading progress, and merges metadata', async () => {
    const { previewMigrationBatch, executeMigrationBatch } = await import(migrationUrl);
    const { validateLibraryItem, validateAttempt, validateSession, validateJournalEntry } = await import(validatorsUrl);

    const candidate = makeNativeCandidate({ includeJournal: true });
    const existingBooks = [
        {
            id: 'legacy_crooked_42',
            title: 'Crooked Kingdom',
            isbn: '9781627792134',
            author: 'Leigh Bardugo',
            status: 'reading',
            pages: 546,
            currentPage: 0,
            cover: 'https://existing.example/custom-cover.png',
            favorite: false,
            wishlist: true,
            customShelves: ['TBR 2026'],
            genres: ['YA'],
        },
    ];

    const preview = previewMigrationBatch([candidate], {
        items: existingBooks,
        attempts: [],
        sessions: [],
        historicalAggregates: [],
        journalEntries: [],
    });

    assert.equal(preview.summary.updates, 1);
    assert.equal(preview.summary.additions, 0);
    assert.equal(preview.summary.attemptsCount, 1);
    assert.equal(preview.summary.sessionsCount, 1);
    assert.equal(preview.summary.journalEntriesCount, 1);

    const item = preview.stagedEntities.items[0];
    assert.equal(item.id, 'legacy_crooked_42', 'Must keep matched existing book ID');
    assert.equal(item.cover, 'https://existing.example/custom-cover.png', 'Must preserve existing cover');
    assert.equal(item.progress.current, 108, 'Must advance in-progress current page from 0 to 108');
    assert.equal(item.progress.total, 546);
    assert.equal(item.favorite, true, 'Must merge favorite flag via OR');
    assert.equal(item.wishlist, true, 'Must preserve existing wishlist flag via OR');
    assert.deepEqual(item.customShelves, ['TBR 2026', 'Favorite']);
    assert.deepEqual(item.genres, ['YA', 'Fantasy', 'Heist']);
    assert.deepEqual(item.tags, ['YA', 'Fantasy', 'Heist']);

    const attempt = preview.stagedEntities.attempts[0];
    assert.equal(attempt.id, 'legacy_crooked_42_attempt_1');
    assert.equal(attempt.libraryItemId, 'legacy_crooked_42');

    const session = preview.stagedEntities.sessions[0];
    assert.equal(session.id, 'legacy_crooked_42_timer_1_1_abc123');
    assert.equal(session.libraryItemId, 'legacy_crooked_42');
    assert.equal(session.attemptId, 'legacy_crooked_42_attempt_1');
    assert.equal(session.itemTitle, 'Crooked Kingdom');
    assert.equal(session.itemCover, 'https://existing.example/custom-cover.png');
    assert.equal(session.startPage, 66);
    assert.equal(session.endPage, 108);
    assert.equal(session.pagesRead, 42);

    const journal = preview.stagedEntities.journalEntries[0];
    assert.equal(journal.id, 'legacy_crooked_42_review_1');
    assert.equal(journal.linkedMediaId, 'legacy_crooked_42');
    assert.equal(journal.linkedMediaType, 'book');
    assert.equal(journal.mediaType, 'book');

    // All staged entities must pass v2 validators
    assert.equal(validateLibraryItem(item).valid, true);
    assert.equal(validateAttempt(attempt).valid, true);
    assert.equal(validateSession(session).valid, true);
    assert.equal(validateJournalEntry(journal).valid, true);

    // executeMigrationBatch returns attemptsCount alongside other counts
    const written = { items: [], attempts: [], sessions: [], journals: [] };
    const execResult = await executeMigrationBatch({
        previewReport: preview,
        repository: {
            saveLibraryItem: async (x) => written.items.push(x),
            createAttempt: async (x) => written.attempts.push(x),
            createSession: async (x) => written.sessions.push(x),
            createJournalEntry: async (x) => written.journals.push(x),
        },
    });
    assert.equal(execResult.success, true);
    assert.equal(execResult.importedCount, 1);
    assert.equal(execResult.attemptsCount, 1);
    assert.equal(execResult.sessionsCount, 1);
    assert.equal(execResult.journalEntriesCount, 1);

    // Second run with persisted state is fully idempotent
    const secondPreview = previewMigrationBatch([candidate], {
        items: written.items,
        attempts: written.attempts,
        sessions: written.sessions,
        historicalAggregates: [],
        journalEntries: written.journals,
    });
    assert.equal(secondPreview.summary.duplicates, 1);
    assert.equal(secondPreview.summary.updates, 0);
    assert.equal(secondPreview.summary.additions, 0);
    assert.equal(secondPreview.summary.attemptsCount, 0);
    assert.equal(secondPreview.summary.sessionsCount, 0);
    assert.equal(secondPreview.stagedEntities.items.length, 0);
    assert.equal(secondPreview.stagedEntities.sessions.length, 0);
});

test('TC-02: Native import clamps reading progress to known total pages', async () => {
    const { previewMigrationBatch } = await import(migrationUrl);

    const candidate = makeNativeCandidate({
        status: 'reading',
        current: 600,
        total: 600,
    });
    const existingBooks = [
        {
            id: 'legacy_clamped',
            title: 'Crooked Kingdom',
            isbn: '9781627792134',
            status: 'reading',
            pages: 546,
            currentPage: 50,
        },
    ];

    const preview = previewMigrationBatch([candidate], { items: existingBooks });
    assert.equal(preview.stagedEntities.items[0].progress.total, 546);
    assert.equal(preview.stagedEntities.items[0].progress.current, 546);
});

test('TC-03: Session enrichment upgrades previously imported pagesRead=0 session idempotently', async () => {
    const { previewMigrationBatch } = await import(migrationUrl);

    const upgradedCandidate = makeNativeCandidate({
        sid: 'native_alch',
        title: 'Alchemised',
        isbn: '9780593972700',
        status: 'completed',
        current: 1030,
        total: 1030,
        startPage: 100,
        endPage: 155,
        pagesRead: 55,
    });

    const existingState = {
        items: [{ ...upgradedCandidate.item, id: 'book_alch' }],
        attempts: [{ ...upgradedCandidate.attempts[0], id: 'book_alch_attempt_1', libraryItemId: 'book_alch' }],
        sessions: [
            {
                ...upgradedCandidate.sessions[0],
                id: 'book_alch_timer_1_1_abc123',
                libraryItemId: 'book_alch',
                attemptId: 'book_alch_attempt_1',
                startPage: null,
                endPage: null,
                pagesRead: 0,
            },
        ],
        historicalAggregates: [],
        journalEntries: [],
    };

    const upgradePreview = previewMigrationBatch([upgradedCandidate], existingState);
    assert.equal(upgradePreview.summary.updates, 1);
    assert.equal(upgradePreview.summary.sessionsCount, 1);
    assert.equal(upgradePreview.stagedEntities.items.length, 0, 'Unchanged book item should not be re-staged');
    assert.equal(upgradePreview.stagedEntities.sessions.length, 1);
    assert.equal(upgradePreview.stagedEntities.sessions[0].pagesRead, 55);
    assert.equal(upgradePreview.stagedEntities.sessions[0].startPage, 100);
    assert.equal(upgradePreview.stagedEntities.sessions[0].endPage, 155);

    // Re-running after the upgraded session is saved must be a no-op
    const postUpgradePreview = previewMigrationBatch([upgradedCandidate], {
        ...existingState,
        sessions: upgradePreview.stagedEntities.sessions,
    });
    assert.equal(postUpgradePreview.summary.duplicates, 1);
    assert.equal(postUpgradePreview.summary.sessionsCount, 0);
    assert.equal(postUpgradePreview.stagedEntities.sessions.length, 0);
});

test('TC-04: DiaryRepository.getAttemptsForItem filters by libraryItemId and sorts by ordinal ascending (store & query)', async () => {
    const { createDiaryRepository } = await import(repoUrl);

    // 1. In-memory store mock
    const store = new Map();
    const storeOps = {
        store,
        doc: (_db, ...segments) => ({ path: segments.join('/'), id: segments[segments.length - 1] }),
        collection: (_db, ...segments) => ({ path: segments.join('/') }),
        setDoc: async (ref, data) => store.set(ref.path, JSON.parse(JSON.stringify(data))),
    };
    const repoStore = createDiaryRepository({ db: {}, uid: 'owner-1', firestoreOps: storeOps });

    await repoStore.createAttempt({
        schemaVersion: 2,
        id: 'book1_attempt_2',
        libraryItemId: 'book1',
        ordinal: 2,
        status: 'completed',
    });
    await repoStore.createAttempt({
        schemaVersion: 2,
        id: 'book2_attempt_1',
        libraryItemId: 'book2',
        ordinal: 1,
        status: 'in_progress',
    });
    await repoStore.createAttempt({
        schemaVersion: 2,
        id: 'book1_attempt_1',
        libraryItemId: 'book1',
        ordinal: 1,
        status: 'completed',
    });

    const attemptsFromStore = await repoStore.getAttemptsForItem('book1');
    assert.equal(attemptsFromStore.length, 2);
    assert.deepEqual(
        attemptsFromStore.map((a) => a.ordinal),
        [1, 2]
    );
    assert.deepEqual(
        attemptsFromStore.map((a) => a.id),
        ['book1_attempt_1', 'book1_attempt_2']
    );

    // 2. Real Firestore query/where/getDocs mock
    const whereCalls = [];
    const queryOps = {
        collection: (_db, ...segments) => ({ path: segments.join('/') }),
        where: (field, op, val) => {
            whereCalls.push({ field, op, val });
            return { field, op, val };
        },
        limit: (n) => ({ limit: n }),
        query: (colRef, ...constraints) => ({ colRef, constraints }),
        getDocs: async () => ({
            docs: [
                {
                    id: 'book1_attempt_3',
                    data: () => ({ libraryItemId: 'book1', ordinal: 3, status: 'in_progress' }),
                },
                {
                    id: 'book1_attempt_1',
                    data: () => ({ libraryItemId: 'book1', ordinal: 1, status: 'completed' }),
                },
            ],
        }),
    };
    const repoQuery = createDiaryRepository({ db: {}, uid: 'owner-1', firestoreOps: queryOps });
    const attemptsFromQuery = await repoQuery.getAttemptsForItem('book1');
    assert.equal(whereCalls.length, 1);
    assert.deepEqual(whereCalls[0], { field: 'libraryItemId', op: '==', val: 'book1' });
    assert.deepEqual(
        attemptsFromQuery.map((a) => a.ordinal),
        [1, 3]
    );
});

test('TC-05: DiaryRepository.getImportState merges users/{uid}/books and users/{uid}/libraryItems safely', async () => {
    const { createDiaryRepository } = await import(repoUrl);

    const collections = {
        'users/owner-1/books': [
            { id: 'legacy_only', title: 'Legacy Book', pages: 300, currentPage: 50, cover: 'legacy-cover.jpg' },
            { id: 'shared_id', title: 'Shared Book', pages: 400, currentPage: 120, cover: 'kept-cover.jpg', favorite: true },
        ],
        'users/owner-1/libraryItems': [
            { id: 'shared_id', schemaVersion: 2, title: 'Shared Book', cover: '', favorite: false, progress: { unit: 'page', current: 120, total: 400 } },
            { id: 'v2_only', schemaVersion: 2, title: 'Canonical Book', progress: { unit: 'page', current: 10, total: 200 } },
        ],
        'users/owner-1/attempts': [],
        'users/owner-1/sessions': [],
        'users/owner-1/historicalAggregates': [],
        'users/owner-1/journalEntries': [],
    };

    const ops = {
        collection: (_db, ...segments) => ({ path: segments.join('/') }),
        getDocs: async (ref) => ({
            docs: (collections[ref.path] || []).map((doc) => ({
                id: doc.id,
                data: () => doc,
            })),
        }),
    };

    const repo = createDiaryRepository({ db: {}, uid: 'owner-1', firestoreOps: ops });
    const state = await repo.getImportState();

    assert.equal(state.items.length, 3);
    const byId = new Map(state.items.map((i) => [i.id, i]));
    assert.ok(byId.has('legacy_only'), 'Legacy-only books doc must be present');
    assert.ok(byId.has('v2_only'), 'Canonical-only libraryItems doc must be present');
    assert.equal(byId.get('shared_id').cover, 'kept-cover.jpg', 'Non-empty legacy cover preserved when v2 cover is empty');
    assert.equal(byId.get('shared_id').favorite, true, 'Favorite flag preserved across merge');
    assert.equal(byId.get('shared_id').schemaVersion, 2);

    // Also verify graceful fallback if books collection throws
    const failingBooksOps = {
        collection: (_db, ...segments) => ({ path: segments.join('/') }),
        getDocs: async (ref) => {
            if (ref.path.endsWith('/books')) throw new Error('Permission denied on books');
            return {
                docs: (collections[ref.path] || []).map((doc) => ({ id: doc.id, data: () => doc })),
            };
        },
    };
    const repoFallback = createDiaryRepository({ db: {}, uid: 'owner-1', firestoreOps: failingBooksOps });
    const fallbackState = await repoFallback.getImportState();
    assert.equal(fallbackState.items.length, 2);
});
