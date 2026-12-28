import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const repoUrl = pathToFileURL(path.join(rootDir, 'src', 'domain', 'repository', 'diaryRepository.js')).href;
const dbUrl = pathToFileURL(path.join(rootDir, 'src', 'lib', 'db.js')).href;

function installMockLocalStorage() {
    const map = new Map();
    const prev = globalThis.localStorage;
    globalThis.localStorage = {
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => map.set(k, String(v)),
        removeItem: (k) => map.delete(k),
        clear: () => map.clear(),
    };
    return {
        map,
        restore: () => {
            if (prev === undefined) delete globalThis.localStorage;
            else globalThis.localStorage = prev;
        },
    };
}

function createMockFirestoreOps() {
    const store = new Map();
    return {
        store,
        doc: (_db, ...segments) => ({ path: segments.join('/'), id: segments[segments.length - 1] }),
        collection: (_db, ...segments) => ({ path: segments.join('/') }),
        setDoc: async (docRef, data) => {
            store.set(docRef.path, JSON.parse(JSON.stringify(data)));
        },
        getDoc: async (docRef) => {
            const data = store.get(docRef.path);
            return { exists: () => Boolean(data), data: () => data || null, id: docRef.id };
        },
        deleteDoc: async (docRef) => {
            store.delete(docRef.path);
        },
        onSnapshot: (refOrQuery, callback) => {
            const prefix = refOrQuery.path;
            const docs = Array.from(store.entries())
                .filter(([p]) => p.startsWith(prefix))
                .map(([p, data]) => ({ id: p.split('/').pop(), data: () => data }));
            callback({ docs, metadata: { hasPendingWrites: false, fromCache: true } });
            return () => {};
        },
    };
}

test('TC-01: filterDeletedSessions excludes tombstoned session IDs', async () => {
    const { filterDeletedSessions } = await import(repoUrl);
    const sessions = [
        { id: 'sess-keep-1', mediaType: 'book' },
        { id: 'sess-deleted-1', mediaType: 'book' },
        { id: 'sess-keep-2', mediaType: 'game' },
    ];
    const filtered = filterDeletedSessions(sessions, new Set(['sess-deleted-1']));
    assert.deepEqual(
        filtered.map((s) => s.id),
        ['sess-keep-1', 'sess-keep-2'],
    );
});

test('TC-02: diaryRepository observeSessions and getSessionsForItem suppress tombstoned sessions from cached snapshots', async () => {
    const storage = installMockLocalStorage();
    try {
        const { createDiaryRepository } = await import(repoUrl);
        const firestoreOps = createMockFirestoreOps();
        const repo = createDiaryRepository({ db: {}, uid: 'owner-uid-1', firestoreOps });

        await repo.createSession({
            id: 'sess-live',
            schemaVersion: 2,
            mediaType: 'book',
            libraryItemId: 'book-1',
            startedAt: '2026-10-19T10:00:00Z',
            activeSeconds: 900,
        });
        await repo.createSession({
            id: 'sess-tombstoned',
            schemaVersion: 2,
            mediaType: 'book',
            libraryItemId: 'book-1',
            startedAt: '2026-10-19T11:00:00Z',
            activeSeconds: 600,
        });

        // Simulate tombstone recorded locally before Firestore cache syncs
        globalThis.localStorage.setItem('diary_deleted_ids_v1', JSON.stringify(['sess-tombstoned']));

        let observed = null;
        const unsub = repo.observeSessions({}, (snap) => {
            observed = snap.sessions;
        });
        unsub();

        assert.deepEqual(
            observed.map((s) => s.id),
            ['sess-live'],
            'observeSessions must not resurrect tombstoned sessions from cached snapshots',
        );

        const itemSessions = await repo.getSessionsForItem('book-1');
        assert.deepEqual(
            itemSessions.map((s) => s.id),
            ['sess-live'],
            'getSessionsForItem must not resurrect tombstoned sessions',
        );
    } finally {
        storage.restore();
    }
});

test('TC-03: db.deleteSession records diary_deleted_ids_v1 tombstone, cleans local mirror, and notifies subscribers', async () => {
    const storage = installMockLocalStorage();
    try {
        const dbMod = await import(dbUrl);
        const {
            addReadingSession,
            getReadingSessions,
            getAllSessions,
            deleteSession,
            getDeletedIdsSet,
            subscribeSessionMutations,
            getSessionMutationVersion,
            clearPrivateLocalStorage,
        } = dbMod;

        clearPrivateLocalStorage();

        await addReadingSession('owner-test', 'book-abc', {
            id: 'legacy-sess-1',
            startedAt: '2026-10-20T09:00:00.000Z',
            minutes: 25,
            fromPage: 10,
            toPage: 30,
        });
        await addReadingSession('owner-test', 'book-abc', {
            id: 'legacy-sess-2',
            startedAt: '2026-10-20T12:00:00.000Z',
            minutes: 15,
            fromPage: 30,
            toPage: 45,
        });

        const beforeBook = await getReadingSessions(null, 'book-abc');
        assert.equal(beforeBook.length, 2);

        let notifications = 0;
        const versionBefore = getSessionMutationVersion();
        const unsub = subscribeSessionMutations(() => {
            notifications += 1;
        });

        await deleteSession(null, 'legacy-sess-1', { bookId: 'book-abc', mediaType: 'book' });
        unsub();

        assert.ok(notifications >= 1, 'deleteSession must notify session mutation subscribers');
        assert.ok(getSessionMutationVersion() > versionBefore, 'session mutation version must increment');
        assert.ok(getDeletedIdsSet().has('legacy-sess-1'), 'deleted session ID must be persisted in diary_deleted_ids_v1');

        const afterBook = await getReadingSessions(null, 'book-abc');
        assert.deepEqual(
            afterBook.map((s) => s.id),
            ['legacy-sess-2'],
            'getReadingSessions must exclude deleted session immediately',
        );

        const afterAll = await getAllSessions(null, { legacyOnly: true });
        assert.deepEqual(
            afterAll.map((s) => s.id),
            ['legacy-sess-2'],
            'getAllSessions must exclude deleted session immediately',
        );

        await assert.rejects(
            () => deleteSession(null, '   '),
            /Invalid session ID/,
            'deleteSession must reject blank session IDs',
        );

        clearPrivateLocalStorage();
    } finally {
        storage.restore();
    }
});

test('TC-04: resolveSessionMediaLink suppresses broken links for deleted books and games and marks them as orphans', async () => {
    const { resolveSessionMediaLink } = await import(repoUrl);

    const bookMap = new Map([['book-alive', { id: 'book-alive', title: 'Dune' }]]);
    const gameMap = new Map([['game-alive', { id: 'game-alive', title: 'Hades' }]]);

    const aliveBook = resolveSessionMediaLink(
        { id: 's1', mediaType: 'book', libraryItemId: 'book-alive', itemTitle: 'Dune' },
        { bookMap, gameMap, libraryLoaded: true },
    );
    assert.equal(aliveBook.exists, true);
    assert.equal(aliveBook.isOrphan, false);
    assert.equal(aliveBook.detailUrl, '/app/books/book-alive');

    const deletedBook = resolveSessionMediaLink(
        { id: 's2', mediaType: 'book', libraryItemId: 'book-gone', itemTitle: 'Removed Novel' },
        { bookMap, gameMap, libraryLoaded: true },
    );
    assert.equal(deletedBook.exists, false);
    assert.equal(deletedBook.isOrphan, true);
    assert.equal(deletedBook.detailUrl, null, 'Deleted book session must NOT have a clickable detailUrl');
    assert.equal(deletedBook.title, 'Removed Novel');

    const deletedGame = resolveSessionMediaLink(
        { id: 's3', mediaType: 'game', libraryItemId: 'game-gone', itemTitle: 'Old RPG' },
        { bookMap, gameMap, libraryLoaded: true },
    );
    assert.equal(deletedGame.exists, false);
    assert.equal(deletedGame.isOrphan, true);
    assert.equal(deletedGame.detailUrl, null, 'Deleted game session must NOT have a clickable detailUrl');

    const whileLoading = resolveSessionMediaLink(
        { id: 's4', mediaType: 'book', libraryItemId: 'book-gone', itemTitle: 'Pending Book' },
        { bookMap: new Map(), gameMap: new Map(), libraryLoaded: false },
    );
    assert.equal(whileLoading.exists, false);
    assert.equal(whileLoading.isOrphan, false, 'Must not prematurely mark orphan before library loads');
    assert.equal(whileLoading.detailUrl, null);

    const noMediaId = resolveSessionMediaLink(
        { id: 's5', mediaType: 'book', itemTitle: 'Untitled Reading' },
        { bookMap, gameMap, libraryLoaded: true },
    );
    assert.equal(noMediaId.mediaId, null);
    assert.equal(noMediaId.isOrphan, false);
    assert.equal(noMediaId.detailUrl, null);
});

test('TC-05: UI pages expose accessible 44x44px Delete session controls, orphan handling, and zero backdrop-blur', () => {
    const files = [
        'src/hooks/useDiarySessions.js',
        'src/pages/app/BookDetailPage.jsx',
        'src/pages/app/GameDetailPage.jsx',
        'src/pages/app/CalendarPage.jsx',
        'src/pages/app/HomePage.jsx',
        'src/components/home/HomeHighlights.jsx',
    ];

    const contents = Object.fromEntries(
        files.map((rel) => [rel, fs.readFileSync(path.join(rootDir, rel), 'utf8')]),
    );

    // Zero backdrop-blur across all touched app files
    for (const [rel, code] of Object.entries(contents)) {
        assert.doesNotMatch(code, /backdrop-blur|backdropFilter/, `${rel} must not use backdrop-blur`);
    }

    // useDiarySessions filters tombstones reactively
    assert.match(contents['src/hooks/useDiarySessions.js'], /subscribeSessionMutations/);
    assert.match(contents['src/hooks/useDiarySessions.js'], /getDeletedIdsSet/);

    // BookDetailPage, GameDetailPage, CalendarPage all have Delete session button (44x44px) + DiaryConfirmSheet + deleteSession
    for (const page of [
        'src/pages/app/BookDetailPage.jsx',
        'src/pages/app/GameDetailPage.jsx',
        'src/pages/app/CalendarPage.jsx',
    ]) {
        const code = contents[page];
        assert.match(code, /deleteSession\(/, `${page} must call deleteSession`);
        assert.match(code, /Delete session/, `${page} must label delete session control/confirmation`);
        assert.match(code, /min-w-\[44px\]\s+min-h-\[44px\]/, `${page} must meet 44x44px tap target`);
        assert.match(code, /DiaryConfirmSheet/, `${page} must confirm session deletion`);
    }

    // CalendarPage and HomeHighlights both resolve orphan links cleanly and display (deleted)
    for (const view of ['src/pages/app/CalendarPage.jsx', 'src/components/home/HomeHighlights.jsx']) {
        const code = contents[view];
        assert.match(code, /resolveSessionMediaLink/, `${view} must use resolveSessionMediaLink`);
        assert.match(code, /\(deleted\)/, `${view} must display (deleted) indicator for orphaned sessions`);
    }
});
