import {
    collection,
    doc,
    setDoc,
    getDoc,
    getDocs,
    deleteDoc,
    query,
    orderBy,
    onSnapshot,
    serverTimestamp,
    writeBatch,
} from 'firebase/firestore';
import { db } from './firebase.js';
import { OWNER_UID } from './config.js';
import { reportFirestoreError } from './permissionDiagnostics.js';
import { recordClientError } from './errorTelemetry.js';
import fallbackBooks from '../data/books.js';
import {
    createDiaryRepository,
    filterDeletedSessions,
    resolveSessionMediaLink,
} from '../domain/repository/diaryRepository.js';
import { toPublicShelfItem, toPublicHighlight } from '../domain/publicProjection.js';
import { getCurrentLocalDateKey } from '../domain/dates.js';
import {
    PUBLIC_REFRESH_QUEUE_KEY,
    queuePublishedItemRefresh,
    flushPublishedItemRefreshes,
} from '../services/publishedItemSync.js';

function readDiaryPreferencesSnapshot() {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return null;
    try {
        const shelfConfigRaw = localStorage.getItem('diary_shelf_config_v1');
        return {
            diaryTheme: localStorage.getItem('diary_theme_v1') || 'night',
            shelfDecor: localStorage.getItem('diary_shelf_decor_v1') !== 'false',
            calendarMode: localStorage.getItem('diary_calendar_mode_v1') || 'covers',
            shelfConfig: shelfConfigRaw ? JSON.parse(shelfConfigRaw) : null,
        };
    } catch {
        return null;
    }
}

export { createDiaryRepository, filterDeletedSessions, resolveSessionMediaLink };

/**
 * Returns a canonical v2 DiaryRepository bound to the verified owner UID.
 */
export function getDiaryRepository(uid) {
    if (!db) throw new Error('Firebase is not configured; cannot access cloud diary records.');
    return createDiaryRepository({ db, uid });
}

/* =========================================================================
   ID SANITIZATION & LOCAL STORAGE MIRROR
   ========================================================================= */

const LS_GAMES_KEY = 'diary_local_games_v1';
const LS_BOOKS_KEY = 'diary_local_books_v1';
const LS_SESSIONS_KEY = 'diary_local_sessions_v1';
const LS_GAME_NOTES_KEY = 'diary_local_game_notes_v1';
const LS_BOOK_NOTES_KEY = 'diary_local_book_notes_v1';
const LS_JOURNAL_KEY = 'diary_local_journal_v1';
const LS_PUBLIC_SHELF_KEY = 'diary_public_shelf_v1';
const LS_PUBLIC_HIGHLIGHTS_KEY = 'diary_public_highlights_v1';
const LS_DELETED_IDS_KEY = 'diary_deleted_ids_v1';

const gameSubscribers = new Set();
const bookSubscribers = new Set();
const journalSubscribers = new Set();
const sessionMutationSubscribers = new Set();
const publicShelfSubscribers = new Set();
const publicHighlightsSubscribers = new Set();
let sessionMutationVersion = 0;

export function getSessionMutationVersion() {
    return sessionMutationVersion;
}

export function subscribeSessionMutations(listener) {
    sessionMutationSubscribers.add(listener);
    return () => {
        sessionMutationSubscribers.delete(listener);
    };
}

function notifySessionMutations() {
    sessionMutationVersion += 1;
    sessionMutationSubscribers.forEach((cb) => {
        try {
            cb();
        } catch (err) {
            recordClientError('db.subscriber.session', err);
        }
    });
}
// Reuse owner-only snapshots between diary routes; listener churn otherwise
// causes repeated book/game downloads and card-loading flashes.
const privateMediaFeeds = { book: new Map(), game: new Map() };
const journalFeeds = new Map();
const publicShelfFeeds = new Map();
const legacySessionsCache = new Map();
const bookNotesCache = new Map();
const gameNotesCache = new Map();
const PRIVATE_FEED_IDLE_MS = 90_000;

function invalidateLegacyBookSessions(uid, bookId = null) {
    const safeUid = sanitizeId(uid || OWNER_UID || 'owner', 'user');
    const entry = legacySessionsCache.get(safeUid);
    if (!entry) return;
    if (bookId) {
        entry.byBook.delete(sanitizeId(bookId, 'book'));
        entry.allLoaded = false;
    } else {
        legacySessionsCache.delete(safeUid);
    }
}

function setCachedPrivateNote(cacheMap, uid, itemId, value) {
    if (!uid || !itemId) return;
    const safeUid = sanitizeId(uid, 'user');
    let byItem = cacheMap.get(safeUid);
    if (!byItem) {
        byItem = new Map();
        cacheMap.set(safeUid, byItem);
    }
    byItem.set(String(itemId), value || '');
}

function deleteCachedPrivateNote(cacheMap, uid, itemId) {
    if (!uid) return;
    const safeUid = sanitizeId(uid, 'user');
    const byItem = cacheMap.get(safeUid);
    if (!byItem) return;
    if (itemId) byItem.delete(String(itemId));
    else cacheMap.delete(safeUid);
}

export function getCachedPrivateBooks(ownerUid) {
    const safeUid = sanitizeId(ownerUid || OWNER_UID || 'owner', 'user');
    const pool = privateMediaFeeds.book.get(safeUid);
    if (!pool || pool.disposed) return null;
    return buildMergedBooks(pool.cloud);
}

export function getCachedPrivateGames(ownerUid) {
    const safeUid = sanitizeId(ownerUid || OWNER_UID || 'owner', 'user');
    const pool = privateMediaFeeds.game.get(safeUid);
    if (!pool || pool.disposed) return null;
    return buildMergedGames(pool.cloud);
}

export function getCachedJournalEntries(ownerUid) {
    const safeUid = sanitizeId(ownerUid || OWNER_UID || 'owner', 'user');
    const pool = journalFeeds.get(safeUid);
    if (!pool || pool.disposed) return null;
    return pool.buildList();
}

export function getCachedPublicShelf(ownerUid) {
    const safeUid = sanitizeId(ownerUid || OWNER_UID || 'owner', 'user');
    const pool = publicShelfFeeds.get(safeUid);
    if (!pool || pool.disposed) return null;
    return pool.buildList();
}

function subscribePrivateMedia(kind, ownerUid, onUpdate) {
    const safeUid = sanitizeId(ownerUid || OWNER_UID || 'owner', 'user');
    const pools = privateMediaFeeds[kind];
    const subscriberSet = kind === 'book' ? bookSubscribers : gameSubscribers;
    const build = kind === 'book' ? buildMergedBooks : buildMergedGames;
    let pool = pools.get(safeUid);
    if (!pool) {
        pool = { callbacks: new Set(), cloud: [], unsub: null, idleTimer: null, disposed: false };
        pool.emit = () => {
            if (pool.disposed) return;
            const items = build(pool.cloud);
            pool.callbacks.forEach((callback) => callback(items));
        };
        pool.dispose = () => {
            if (pool.disposed) return;
            pool.disposed = true;
            if (pool.idleTimer) clearTimeout(pool.idleTimer);
            pool.unsub?.();
            subscriberSet.delete(pool.emit);
            pool.callbacks.clear();
            if (pools.get(safeUid) === pool) pools.delete(safeUid);
        };
        pools.set(safeUid, pool);
        subscriberSet.add(pool.emit);
        if (db && ownerUid) {
            pool.unsub = onSnapshot(
                collection(db, 'users', safeUid, kind === 'book' ? 'books' : 'games'),
                (snapshot) => {
                    if (pool.disposed) return;
                    pool.cloud = snapshot.docs.map((record) => ({ id: record.id, ...record.data() }));
                    // Firebase can finish a persisted write after the app has restarted.
                    // On confirmed snapshots, release the local optimistic overlay so
                    // a newer cloud edit from another device can become authoritative.
                    const key = kind === 'book' ? LS_BOOKS_KEY : LS_GAMES_KEY;
                    const local = readJson(key, {});
                    let changed = false;
                    snapshot.docs.forEach((record) => {
                        const id = record.id;
                        const cached = local[id];
                        const cloudTimestamp = record.data()?.updatedAt;
                        const cloudMs = typeof cloudTimestamp?.toMillis === 'function' ? cloudTimestamp.toMillis() : 0;
                        const savedMs = Date.parse(cached?.updatedAtISO || '') || 0;
                        if (cached?._syncPending && !record.metadata.hasPendingWrites && cloudMs >= savedMs - 2000) {
                            local[id] = { ...cached, _syncPending: false };
                            changed = true;
                        }
                    });
                    if (changed) writeJson(key, local);
                    pool.emit();
                },
                (error) => {
                    reportFirestoreError(error, `private ${kind}s`);
                    console.warn(`Firestore ${kind} listener using local fallback:`, error.message);
                    pool.emit();
                },
            );
        }
    }
    if (pool.idleTimer) { clearTimeout(pool.idleTimer); pool.idleTimer = null; }
    pool.callbacks.add(onUpdate);
    onUpdate(build(pool.cloud));
    return () => {
        if (!pool.callbacks.delete(onUpdate) || pool.disposed) return;
        if (pool.callbacks.size === 0) {
            pool.idleTimer = setTimeout(pool.dispose, PRIVATE_FEED_IDLE_MS);
        }
    };
}

function markLocalCloudAcknowledged(storageKey, id, onNotify) {
    const map = readJson(storageKey, {});
    if (!map[id]) return;
    map[id] = { ...map[id], _syncPending: false };
    writeJson(storageKey, map);
    onNotify();
}

export function clearPrivateMediaSubscriptions() {
    for (const pools of Object.values(privateMediaFeeds)) {
        for (const pool of pools.values()) pool.dispose();
        pools.clear();
    }
    for (const pool of journalFeeds.values()) pool.dispose();
    journalFeeds.clear();
    for (const pool of publicShelfFeeds.values()) pool.dispose();
    publicShelfFeeds.clear();
    legacySessionsCache.clear();
    bookNotesCache.clear();
    gameNotesCache.clear();
    inFlightSessionLoads.clear();
}

/**
 * Purges private owner data mirrored in localStorage on user sign-out.
 * Public projections (shelf and highlights) are deliberately preserved.
 */
export function clearPrivateLocalStorage() {
    const privateKeys = [
        LS_GAMES_KEY,
        LS_BOOKS_KEY,
        LS_SESSIONS_KEY,
        LS_GAME_NOTES_KEY,
        LS_BOOK_NOTES_KEY,
        LS_JOURNAL_KEY,
        LS_DELETED_IDS_KEY,
        PUBLIC_REFRESH_QUEUE_KEY,
    ];
    privateKeys.forEach((key) => {
        parsedJsonCache.delete(key);
        memoryStorage.delete(key);
        storageFallbackKeys.delete(key);
        quotaWarnedKeys.delete(key);
    });
    localCacheVersion += 1;
    notifySessionMutations();
    if (typeof localStorage === 'undefined') return;
    try {
        privateKeys.forEach((key) => localStorage.removeItem(key));
    } catch {
        /* storage disabled or restricted */
    }
}


function notifyGameSubscribers() {
    gameSubscribers.forEach((cb) => {
        try {
            cb();
        } catch (err) {
            recordClientError('db.subscriber.game', err);
        }
    });
}

function notifyBookSubscribers() {
    bookSubscribers.forEach((cb) => {
        try {
            cb();
        } catch (err) {
            recordClientError('db.subscriber.book', err);
        }
    });
}

function notifyJournalSubscribers() {
    journalSubscribers.forEach((cb) => {
        try {
            cb();
        } catch (err) {
            recordClientError('db.subscriber.journal', err);
        }
    });
}

function notifyPublicShelfSubscribers() {
    publicShelfSubscribers.forEach((cb) => {
        try {
            cb();
        } catch (err) {
            recordClientError('db.subscriber.public_shelf', err);
        }
    });
}

function notifyPublicHighlightsSubscribers() {
    publicHighlightsSubscribers.forEach((cb) => {
        try {
            cb();
        } catch (err) {
            recordClientError('db.subscriber.public_highlights', err);
        }
    });
}

/**
 * Converts any raw ID into a safe, non-empty Firestore document ID string.
 * Prevents doc() / collection() from throwing on undefined/null/slashes.
 */
export function sanitizeId(rawId, fallbackPrefix = 'item') {
    const str = String(rawId || `${fallbackPrefix}_${Date.now()}`)
        .trim()
        .replace(/[/\\]+/g, '_');
    return str && str !== 'undefined' && str !== 'null'
        ? str
        : `${fallbackPrefix}_${Date.now()}`;
}

const memoryStorage = new Map();
const parsedJsonCache = new Map();
const storageFallbackKeys = new Set();
const quotaWarnedKeys = new Set();
const MAX_LOCAL_DATA_URL_LENGTH = 4096;
let localCacheVersion = 0;
let mergedGamesMemo = { cloud: null, version: -1, result: null };
let mergedBooksMemo = { cloud: null, version: -1, result: null };

async function runWithConcurrency(items, concurrency = 8, worker) {
    const list = Array.isArray(items) ? items : [];
    if (list.length === 0) return [];
    const results = new Array(list.length);
    const maxWorkers = Math.max(1, Math.min(Number(concurrency) || 8, list.length));
    let cursor = 0;
    let aborted = false;

    const runWorker = async () => {
        while (!aborted && cursor < list.length) {
            const index = cursor++;
            try {
                results[index] = await worker(list[index], index);
            } catch (err) {
                aborted = true;
                throw err;
            }
        }
    };

    await Promise.all(Array.from({ length: maxWorkers }, () => runWorker()));
    return results;
}

function isOversizedDataUrl(val) {
    return typeof val === 'string' && val.startsWith('data:') && val.length > MAX_LOCAL_DATA_URL_LENGTH;
}

function stripOversizedInlineMedia(mapObj) {
    if (!mapObj || typeof mapObj !== 'object' || Array.isArray(mapObj)) return mapObj;
    const compact = {};
    for (const [id, item] of Object.entries(mapObj)) {
        if (!item || typeof item !== 'object') {
            compact[id] = item;
            continue;
        }
        let nextItem = item;
        if (isOversizedDataUrl(item.cover)) {
            nextItem = { ...nextItem, cover: '' };
        }
        if (isOversizedDataUrl(item.coverUrl)) {
            nextItem = { ...nextItem, coverUrl: '' };
        }
        if (item.spine && typeof item.spine === 'object' && isOversizedDataUrl(item.spine.imageUrl)) {
            nextItem = { ...nextItem, spine: { ...item.spine, imageUrl: '' } };
        }
        compact[id] = nextItem;
    }
    return compact;
}

function readJson(key, fallback) {
    try {
        if (typeof localStorage !== 'undefined') {
            const raw = localStorage.getItem(key);
            if (!raw) {
                parsedJsonCache.delete(key);
                return storageFallbackKeys.has(key) && memoryStorage.has(key)
                    ? memoryStorage.get(key)
                    : fallback;
            }
            const cached = parsedJsonCache.get(key);
            if (cached && cached.raw === raw) {
                return cached.value ?? fallback;
            }
            const parsed = JSON.parse(raw);
            parsedJsonCache.set(key, { raw, value: parsed });
            return parsed ?? fallback;
        }
        return memoryStorage.has(key) ? memoryStorage.get(key) : fallback;
    } catch {
        return memoryStorage.has(key) ? memoryStorage.get(key) : fallback;
    }
}

function writeJson(key, value) {
    localCacheVersion += 1;
    memoryStorage.set(key, value);
    if (typeof localStorage === 'undefined') {
        storageFallbackKeys.add(key);
        return;
    }
    try {
        const raw = JSON.stringify(value);
        localStorage.setItem(key, raw);
        parsedJsonCache.set(key, { raw, value });
        storageFallbackKeys.delete(key);
        return;
    } catch (err) {
        if (key === LS_BOOKS_KEY || key === LS_GAMES_KEY) {
            try {
                const compactValue = stripOversizedInlineMedia(value);
                const compactRaw = JSON.stringify(compactValue);
                localStorage.setItem(key, compactRaw);
                parsedJsonCache.set(key, { raw: compactRaw, value });
                storageFallbackKeys.delete(key);
                if (!quotaWarnedKeys.has(key)) {
                    quotaWarnedKeys.add(key);
                    console.warn(
                        `localStorage quota exceeded for ${key}; stored compact mirror without oversized inline images.`,
                        err?.message || err
                    );
                }
                return;
            } catch (retryErr) {
                if (!quotaWarnedKeys.has(key)) {
                    quotaWarnedKeys.add(key);
                    console.warn(
                        `localStorage mirror write skipped for ${key} after compact retry; retaining full state in memory.`,
                        retryErr?.message || retryErr
                    );
                }
            }
        }
        storageFallbackKeys.add(key);
        try {
            const existingRaw = localStorage.getItem(key);
            if (existingRaw) {
                parsedJsonCache.set(key, { raw: existingRaw, value });
            }
        } catch {
            /* storage disabled or restricted */
        }
    }
}

export function getDeletedIdsSet() {
    const arr = readJson(LS_DELETED_IDS_KEY, []);
    return new Set(Array.isArray(arr) ? arr : []);
}

function markDeletedId(id) {
    const set = getDeletedIdsSet();
    set.add(String(id));
    writeJson(LS_DELETED_IDS_KEY, Array.from(set));
}

function unmarkDeletedId(id) {
    const set = getDeletedIdsSet();
    if (set.has(String(id))) {
        set.delete(String(id));
        writeJson(LS_DELETED_IDS_KEY, Array.from(set));
    }
}

function buildMergedGames(cloudGames = []) {
    if (mergedGamesMemo.cloud === cloudGames && mergedGamesMemo.version === localCacheVersion && mergedGamesMemo.result) {
        return mergedGamesMemo.result;
    }
    const deletedIds = getDeletedIdsSet();
    const localGamesMap = readJson(LS_GAMES_KEY, {});
    const mergedMap = new Map();

    cloudGames.forEach((g) => {
        if (!g) return;
        const id = sanitizeId(g.id || g.rawgId, 'game');
        if (!deletedIds.has(id)) {
            mergedMap.set(id, { ...g, id });
        }
    });

    Object.entries(localGamesMap).forEach(([key, g]) => {
        if (!g) return;
        const id = sanitizeId(g.id || key, 'game');
        if (!deletedIds.has(id)) {
            const fromCloud = mergedMap.get(id);
            mergedMap.set(id, fromCloud && !g._syncPending
                ? { ...g, ...fromCloud, id }
                : { ...fromCloud, ...g, id });
        }
    });

    const list = Array.from(mergedMap.values());
    list.sort((a, b) => {
        const dateA = a.finishedOn || a.updatedAtISO || '';
        const dateB = b.finishedOn || b.updatedAtISO || '';
        return String(dateB).localeCompare(String(dateA));
    });
    mergedGamesMemo = { cloud: cloudGames, version: localCacheVersion, result: list };
    return list;
}

function buildMergedBooks(cloudBooks = []) {
    if (mergedBooksMemo.cloud === cloudBooks && mergedBooksMemo.version === localCacheVersion && mergedBooksMemo.result) {
        return mergedBooksMemo.result;
    }
    const deletedIds = getDeletedIdsSet();
    const localBooksMap = readJson(LS_BOOKS_KEY, {});
    const mergedMap = new Map();

    // Always seed base with fallbackBooks so complete library is present and overlay with cloud updates
    fallbackBooks.forEach((b, idx) => {
        const id = sanitizeId(b.id || b.coverId || `book-${idx}`, 'book');
        if (!deletedIds.has(id)) {
            const pages = Number(b.pages) > 0 ? Number(b.pages) : null;
            const progress = Number(b.progress) || 0;
            const currentPage =
                b.currentPage !== undefined
                    ? Number(b.currentPage)
                    : progress === 100
                    ? (pages ?? 0)
                    : pages === null ? 0 : Math.round((progress / 100) * pages);
            mergedMap.set(id, {
                ...b,
                id,
                pages,
                currentPage,
                progress,
            });
        }
    });

    cloudBooks.forEach((b) => {
        if (!b) return;
        const id = sanitizeId(b.id || b.coverId, 'book');
        if (!deletedIds.has(id)) {
            mergedMap.set(id, { ...mergedMap.get(id), ...b, id });
        }
    });

    Object.entries(localBooksMap).forEach(([key, b]) => {
        if (!b) return;
        const id = sanitizeId(b.id || key, 'book');
        if (!deletedIds.has(id)) {
            const fromCloud = mergedMap.get(id);
            mergedMap.set(id, fromCloud && !b._syncPending
                ? { ...b, ...fromCloud, id }
                : { ...fromCloud, ...b, id });
        }
    });

    const list = Array.from(mergedMap.values()).map(
        ({ privateNotes: _pn, logs: _logs, ...publicBook }) => publicBook // eslint-disable-line no-unused-vars
    );
    list.sort((a, b) => {
        if (a.status === 'reading' && b.status !== 'reading') return -1;
        if (b.status === 'reading' && a.status !== 'reading') return 1;
        const timeA = a.updatedAtISO || '';
        const timeB = b.updatedAtISO || '';
        if (timeA !== timeB) return String(timeB).localeCompare(String(timeA));
        return (b._originalIndex ?? 0) - (a._originalIndex ?? 0);
    });
    mergedBooksMemo = { cloud: cloudBooks, version: localCacheVersion, result: list };
    return list;
}

function ensureLocalBook(rawBookId) {
    const safeBookId = sanitizeId(rawBookId, 'book');
    const localBooks = readJson(LS_BOOKS_KEY, {});
    if (localBooks[safeBookId]) {
        return { safeBookId, book: localBooks[safeBookId], localBooks };
    }

    const found = fallbackBooks.find(
        (b) =>
            sanitizeId(b.id || b.coverId || b.title, 'book') === safeBookId ||
            String(b.coverId) === safeBookId
    );

    if (found) {
        const totalPages = Number(found.pages) > 0 ? Number(found.pages) : null;
        const progress = Number(found.progress) || 0;
        const currentPage =
            found.currentPage !== undefined
                ? Number(found.currentPage)
                : progress === 100
                ? (totalPages ?? 0)
                : (totalPages === null ? 0 : Math.round((progress / 100) * totalPages));
        const copied = {
            ...found,
            id: safeBookId,
            authors: Array.isArray(found.authors) ? found.authors : found.author ? [found.author] : [],
            author: found.author || (Array.isArray(found.authors) ? found.authors.join(', ') : ''),
            pages: totalPages,
            currentPage,
            progress,
            updatedAtISO: new Date().toISOString(),
        };
        localBooks[safeBookId] = copied;
        return { safeBookId, book: copied, localBooks };
    }

    const stub = {
        id: safeBookId,
        title: 'Untitled Book',
        authors: [],
        author: '',
        pages: null,
        currentPage: 0,
        progress: 0,
        status: 'reading',
        genres: [],
        updatedAtISO: new Date().toISOString(),
    };
    localBooks[safeBookId] = stub;
    return { safeBookId, book: stub, localBooks };
}

/* =========================================================================
   GAMES
   ========================================================================= */

/**
 * Saves or updates a game.
 * Public metadata goes to users/{uid}/games/{gameId} and local storage mirror.
 * Written reviews and private notes go to users/{uid}/games/{gameId}/private/notes.
 *
 * @param {string} uid Owner UID
 * @param {Object} gameData Public game data
 * @param {string} [privateReview=''] Private review text
 * @returns {Promise<string>} Saved game ID
 */
export async function saveGame(uid, gameData, privateReview = '') {
    const safeUid = sanitizeId(uid || OWNER_UID || 'owner', 'user');
    const gameId = sanitizeId(gameData?.id || gameData?.rawgId || Date.now(), 'game');
    const nowIso = new Date().toISOString();

    const baseFields = {
        id: gameId,
        mediaType: 'game',
        rawgId: gameData?.rawgId || null,
        title: gameData?.title || 'Untitled Game',
        cover: gameData?.cover || '',
        coverUrl: gameData?.cover || gameData?.coverUrl || '',
        released: gameData?.released || '',
        genres: Array.isArray(gameData?.genres) ? gameData.genres : [],
        platforms: Array.isArray(gameData?.platforms) ? gameData.platforms : [],
        platform: gameData?.platform || '',
        startedOn: gameData?.startedOn || '',
        finishedOn: gameData?.finishedOn || '',
        hoursPlayed: Number(gameData?.hoursPlayed) || 0,
        rating: Number(gameData?.rating) || 0, // 0 - 10 scale
        ratingScale: 10,
        favorite: Boolean(gameData?.favorite),
        customShelves: Array.isArray(gameData?.customShelves)
            ? gameData.customShelves.map((s) => String(s || '').trim()).filter(Boolean)
            : [],
        status: gameData?.status || (gameData?.finishedOn ? 'finished' : 'playing'),
    };

    // 1. Save immediately to local storage mirror
    const localGames = readJson(LS_GAMES_KEY, {});
    const existingLocal = localGames[gameId] || {};
    localGames[gameId] = {
        ...existingLocal,
        ...baseFields,
        createdAtISO: existingLocal.createdAtISO || nowIso,
        updatedAtISO: nowIso,
        _syncPending: true,
    };
    writeJson(LS_GAMES_KEY, localGames);

    const localNotes = readJson(LS_GAME_NOTES_KEY, {});
    localNotes[gameId] = privateReview || '';
    writeJson(LS_GAME_NOTES_KEY, localNotes);
    setCachedPrivateNote(gameNotesCache, safeUid, gameId, privateReview || '');

    unmarkDeletedId(gameId);
    notifyGameSubscribers();
    // Persist the refresh intent now: Firestore may finish uploading after an app restart.
    queuePublishedItemRefresh(safeUid, 'game', gameId);

    // Public publishing is exclusively opt-in from the media detail screen.
    // Saving a private game must never publish it automatically.
    // 2. Attempt Firestore sync in background-safe try/catch
    if (db) {
        const persist = async () => {
        try {
            const gameRef = doc(db, 'users', safeUid, 'games', gameId);
            const publicDoc = {
                ...baseFields,
                updatedAt: serverTimestamp(),
            };
            if (!gameData?.id) {
                publicDoc.createdAt = serverTimestamp();
            }
            await setDoc(gameRef, publicDoc, { merge: true });

            const privateRef = doc(db, 'users', safeUid, 'games', gameId, 'private', 'notes');
            await setDoc(
                privateRef,
                {
                    review: privateReview || '',
                    updatedAt: serverTimestamp(),
                },
                { merge: true }
            );
            markLocalCloudAcknowledged(LS_GAMES_KEY, gameId, notifyGameSubscribers);
            queuePublishedItemRefresh(safeUid, 'game', gameId);
            void flushPublishedItemRefreshes();
        } catch (err) {
            if (err?.code === 'permission-denied' || err?.code === 'unauthenticated') {
                reportFirestoreError(err, 'saving private diary data');
                throw err;
            }
            console.warn('Firestore sync deferred (saved locally):', err.message);
        }
         };
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
            // Firestore persistent cache queues the write. Return to the user
            // immediately rather than waiting indefinitely for server acknowledgement.
            void persist().catch((error) => reportFirestoreError(error, 'syncing offline diary changes'));
        } else {
            await persist();
        }
    }




    return gameId;
}

/**
 * Deletes a game and its private notes.
 */
export async function deleteGame(uid, gameId) {
    const safeUid = sanitizeId(uid || OWNER_UID || 'owner', 'user');
    const safeGameId = sanitizeId(gameId, 'game');

    const localGames = readJson(LS_GAMES_KEY, {});
    delete localGames[safeGameId];
    writeJson(LS_GAMES_KEY, localGames);

    const localNotes = readJson(LS_GAME_NOTES_KEY, {});
    delete localNotes[safeGameId];
    writeJson(LS_GAME_NOTES_KEY, localNotes);
    deleteCachedPrivateNote(gameNotesCache, safeUid, safeGameId);

    markDeletedId(safeGameId);
    notifyGameSubscribers();

    // Remove from public shelf mirror and projection
    try {
        await unpublishLibraryItem(safeUid, safeGameId);
    } catch {
        // Safe to ignore
    }

    if (db) {
        try {
            const privateRef = doc(db, 'users', safeUid, 'games', safeGameId, 'private', 'notes');
            await deleteDoc(privateRef).catch(() => {});
            const gameRef = doc(db, 'users', safeUid, 'games', safeGameId);
            await deleteDoc(gameRef);
        } catch (err) {
            console.warn('Firestore game delete deferred (deleted locally):', err.message);
        }
    }
}

/**
 * Real-time listener for public games of a given owner.
 * Works signed-out or when Firestore rules reject access by merging local mirror.
 */
export function watchPublicGames(ownerUid, onUpdate) {
    return subscribePrivateMedia('game', ownerUid, onUpdate);
}

/**
 * One-time fetch of public games.
 */
export async function getPublicGames(ownerUid) {
    let cloudGames = [];
    if (db && ownerUid) {
        try {
            const safeOwnerUid = sanitizeId(ownerUid, 'user');
            const snap = await getDocs(collection(db, 'users', safeOwnerUid, 'games'));
            cloudGames = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        } catch (err) {
            console.warn('Firestore getPublicGames fallback to local mirror:', err.message);
        }
    }
    return buildMergedGames(cloudGames);
}

/**
 * Fetches private notes for a game (Owner only).
 */
export async function getGamePrivateNotes(uid, gameId) {
    if (!gameId) return '';
    const safeGameId = sanitizeId(gameId, 'game');
    const localNotes = readJson(LS_GAME_NOTES_KEY, {});
    if (Object.prototype.hasOwnProperty.call(localNotes, safeGameId)) {
        return localNotes[safeGameId] || '';
    }

    if (db && uid) {
        const safeUid = sanitizeId(uid, 'user');
        const cachedForUser = gameNotesCache.get(safeUid);
        if (cachedForUser && cachedForUser.has(safeGameId)) {
            return cachedForUser.get(safeGameId);
        }
        try {
            const snap = await getDoc(doc(db, 'users', safeUid, 'games', safeGameId, 'private', 'notes'));
            const cloudReview = snap.exists() ? (snap.data().review || '') : '';
            setCachedPrivateNote(gameNotesCache, safeUid, safeGameId, cloudReview);
            return cloudReview;
        } catch {
            // Fall back to local notes on permission error
        }
    }
    return '';
}


/* =========================================================================
   BOOKS
   ========================================================================= */

/**
 * Saves or updates a book.
 * Public metadata goes to users/{uid}/books/{bookId} and local storage mirror.
 * Private notes go to users/{uid}/books/{bookId}/private/notes.
 */
export async function saveBook(uid, bookData, privateNotes) {
    const safeUid = sanitizeId(uid || OWNER_UID || 'owner', 'user');
    const bookId = sanitizeId(bookData?.id || bookData?.coverId || Date.now(), 'book');
    const nowIso = new Date().toISOString();
    const cachedBook = readJson(LS_BOOKS_KEY, {})[bookId] || {};

    const pages = Number(bookData?.pages) > 0 ? Number(bookData.pages) : null;
    const currentPage = Number(bookData?.currentPage) || 0;
    const progress =
        pages > 0
            ? Math.min(100, Math.round((currentPage / pages) * 100))
            : Number(bookData?.progress) || 0;

    const baseFields = {
        id: bookId,
        olKey: bookData?.olKey || '',
        title: bookData?.title || 'Untitled Book',
        authors: Array.isArray(bookData?.authors)
            ? bookData.authors
            : bookData?.author
            ? [bookData.author]
            : [],
        author:
            bookData?.author ||
            (Array.isArray(bookData?.authors) ? bookData.authors.join(', ') : ''),
        coverId: bookData?.coverId || null,
        cover: bookData?.cover || '',
        pages,
        currentPage,
        progress,
        status: bookData?.status || 'want-to-read', // 'want-to-read' | 'reading' | 'completed' | 'dropped'
        rating: Number(bookData?.rating) || null,
        favorite: Boolean(bookData?.favorite),
        genres: Array.isArray(bookData?.genres) ? bookData.genres : [],
        startedOn: bookData?.startedOn || '',
        finishedOn: bookData?.finishedOn || '',
        // Bookmory metadata remains in the owner-only collection, never in public shelf projections.
        isbn: bookData?.isbn ?? cachedBook?.isbn ?? null,
        publisher: bookData?.publisher ?? cachedBook?.publisher ?? null,
        publicationDate: bookData?.publicationDate ?? cachedBook?.publicationDate ?? null,
        language: bookData?.language ?? cachedBook?.language ?? null,
        bookFormat: bookData?.bookFormat ?? cachedBook?.bookFormat ?? null,
        purchases: Array.isArray(bookData?.purchases) ? bookData.purchases : (cachedBook?.purchases || []),
        bookmoryLogCount: Number(bookData?.bookmoryLogCount ?? cachedBook?.bookmoryLogCount) || 0,
        wishlist: Boolean(bookData?.wishlist ?? cachedBook?.wishlist),
        spine: bookData?.spine !== undefined ? bookData.spine : (cachedBook?.spine || null),
        customShelves: Array.isArray(bookData?.customShelves)
            ? bookData.customShelves.map((s) => String(s).trim()).filter(Boolean)
            : (Array.isArray(cachedBook?.customShelves) ? cachedBook.customShelves : []),
    };

    // 1. Save immediately to local storage mirror
    const localBooks = readJson(LS_BOOKS_KEY, {});
    const existingLocal = localBooks[bookId] || {};
    localBooks[bookId] = {
        ...existingLocal,
        ...baseFields,
        createdAtISO: existingLocal.createdAtISO || nowIso,
        updatedAtISO: nowIso,
        _syncPending: true,
    };
    writeJson(LS_BOOKS_KEY, localBooks);

    if (privateNotes !== undefined) {
        const localBookNotes = readJson(LS_BOOK_NOTES_KEY, {});
        localBookNotes[bookId] = privateNotes || '';
        writeJson(LS_BOOK_NOTES_KEY, localBookNotes);
        setCachedPrivateNote(bookNotesCache, safeUid, bookId, privateNotes || '');
    }

    unmarkDeletedId(bookId);
    notifyBookSubscribers();
    queuePublishedItemRefresh(safeUid, 'book', bookId);

    // 2. Attempt Firestore sync in try/catch
    if (db) {
        const persist = async () => {
        try {
            const bookRef = doc(db, 'users', safeUid, 'books', bookId);
            const publicDoc = {
                ...baseFields,
                updatedAt: serverTimestamp(),
            };
            if (!bookData?.id) {
                publicDoc.createdAt = serverTimestamp();
            }
            await setDoc(bookRef, publicDoc, { merge: true });

            // Imports without a notes payload must never erase handwritten private notes.
            if (privateNotes !== undefined) {
                const privateRef = doc(db, 'users', safeUid, 'books', bookId, 'private', 'notes');
                await setDoc(privateRef, { notes: privateNotes || '', updatedAt: serverTimestamp() }, { merge: true });
            }
            markLocalCloudAcknowledged(LS_BOOKS_KEY, bookId, notifyBookSubscribers);
            queuePublishedItemRefresh(safeUid, 'book', bookId);
            void flushPublishedItemRefreshes();
        } catch (err) {
            if (err?.code === 'permission-denied' || err?.code === 'unauthenticated') {
                reportFirestoreError(err, 'saving private diary data');
                throw err;
            }
            console.warn('Firestore sync deferred (saved locally):', err.message);
        }
         };
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
            // Firestore persistent cache queues the write. Return to the user
            // immediately rather than waiting indefinitely for server acknowledgement.
            void persist().catch((error) => reportFirestoreError(error, 'syncing offline diary changes'));
        } else {
            await persist();
        }
    }




    return bookId;
}

/**
 * Fetches private notes for a book (Owner only).
 */
export async function getBookPrivateNotes(uid, bookId) {
    if (!bookId) return '';
    const safeBookId = sanitizeId(bookId, 'book');
    const localNotes = readJson(LS_BOOK_NOTES_KEY, {});
    if (Object.prototype.hasOwnProperty.call(localNotes, safeBookId)) {
        return localNotes[safeBookId] || '';
    }

    if (db && uid) {
        const safeUid = sanitizeId(uid, 'user');
        const cachedForUser = bookNotesCache.get(safeUid);
        if (cachedForUser && cachedForUser.has(safeBookId)) {
            return cachedForUser.get(safeBookId);
        }
        try {
            const snap = await getDoc(doc(db, 'users', safeUid, 'books', safeBookId, 'private', 'notes'));
            const cloudNotes = snap.exists() ? (snap.data().notes || '') : '';
            setCachedPrivateNote(bookNotesCache, safeUid, safeBookId, cloudNotes);
            return cloudNotes;
        } catch {
            // Fall back to local notes on permission error
        }
    }
    return '';
}

/**
 * Updates a book's current reading page and status.
 */
export async function updateBookProgress(uid, bookId, currentPage, pages, status) {
    if (!bookId) return;
    const safeUid = sanitizeId(uid || OWNER_UID || 'owner', 'user');
    const { safeBookId, book, localBooks } = ensureLocalBook(bookId);

    const totalPages = Number(pages) > 0 ? Number(pages) : (Number(book.pages) > 0 ? Number(book.pages) : null);
    const curPage = Number(currentPage) || 0;
    const progress = totalPages > 0 ? Math.min(100, Math.round((curPage / totalPages) * 100)) : 0;

    let newStatus = status || book.status || 'reading';
    const finishedOn = progress >= 100
        ? new Date().toISOString().split('T')[0]
        : '';

    if (progress >= 100) {
        newStatus = 'completed';
    } else if (curPage > 0 && (!status || status === 'want-to-read')) {
        newStatus = 'reading';
    }

    localBooks[safeBookId] = {
        ...book,
        id: safeBookId,
        pages: totalPages,
        currentPage: curPage,
        progress,
        status: newStatus,
        finishedOn,
        updatedAtISO: new Date().toISOString(),
        _syncPending: true,
    };
    writeJson(LS_BOOKS_KEY, localBooks);
    unmarkDeletedId(safeBookId);
    notifyBookSubscribers();
    queuePublishedItemRefresh(safeUid, 'book', safeBookId);

    if (db) {
        try {
            const bookRef = doc(db, 'users', safeUid, 'books', safeBookId);
            const updates = {
                pages: totalPages,
                currentPage: curPage,
                progress,
                status: newStatus,
                updatedAt: serverTimestamp(),
            };
            updates.finishedOn = finishedOn;
            const writePromise = setDoc(bookRef, updates, { merge: true });
            if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                writePromise.catch((err) => {
                    console.warn('Offline progress sync deferred (saved locally):', err?.message || err);
                });
                return;
            }
            await writePromise;
            markLocalCloudAcknowledged(LS_BOOKS_KEY, safeBookId, notifyBookSubscribers);
            queuePublishedItemRefresh(safeUid, 'book', safeBookId);
            void flushPublishedItemRefreshes();
        } catch (err) {
            if (err?.code === 'permission-denied' || err?.code === 'unauthenticated') {
                reportFirestoreError(err, 'saving private diary data');
                throw err;
            }
            console.warn('Firestore progress sync deferred (saved locally):', err.message);
        }
    }



}

/**
 * Saves a reading timer session and advances the book page.
 */
export async function addReadingSession(uid, bookId, sessionData = {}) {
    const safeUid = sanitizeId(uid || OWNER_UID || 'owner', 'user');
    const { safeBookId } = ensureLocalBook(bookId || sessionData?.bookId);
    const sessionId = sanitizeId(sessionData?.id || Date.now(), 'session');

    const minutes = Number(sessionData.minutes) || 0;
    const fromPage = Number(sessionData.fromPage) || 0;
    const toPage = Number(sessionData.toPage) || fromPage;
    const pagesRead = Math.max(0, toPage - fromPage);
    const startedAt = sessionData.startedAt || new Date().toISOString();

    const allSessions = readJson(LS_SESSIONS_KEY, {});
    const existingSessions = Array.isArray(allSessions[safeBookId]) ? allSessions[safeBookId] : [];
    const sessionRecord = {
        id: sessionId,
        startedAt,
        minutes,
        fromPage,
        toPage,
        pagesRead,
        createdAtISO: new Date().toISOString(),
    };
    allSessions[safeBookId] = [sessionRecord, ...existingSessions];
    writeJson(LS_SESSIONS_KEY, allSessions);
    unmarkDeletedId(sessionId);
    invalidateLegacyBookSessions(safeUid, safeBookId);
    notifySessionMutations();

    if (toPage > fromPage) {
        await updateBookProgress(safeUid, safeBookId, toPage, sessionData.totalPages, sessionData.status);
    } else {
        notifyBookSubscribers();
    }

    if (db) {
        try {
            const sessionRef = doc(db, 'users', safeUid, 'books', safeBookId, 'sessions', sessionId);
            await setDoc(sessionRef, {
                id: sessionId,
                startedAt,
                minutes,
                fromPage,
                toPage,
                pagesRead,
                createdAt: serverTimestamp(),
            });
        } catch (err) {
            reportFirestoreError(err, 'saving reading session');
            if (err?.code === 'permission-denied' || err?.code === 'unauthenticated') throw err;
            console.warn('Firestore reading session sync deferred (saved locally):', err.message);
        }
    }
}

/**
 * Fetches recent reading sessions for a book.
 */
export async function getReadingSessions(uid, bookId) {
    if (!bookId) return [];
    const safeBookId = sanitizeId(bookId, 'book');
    const allSessions = readJson(LS_SESSIONS_KEY, {});
    const localSessions = Array.isArray(allSessions[safeBookId]) ? allSessions[safeBookId] : [];
    const mergedMap = new Map();

    if (db && uid) {
        const safeUid = sanitizeId(uid, 'user');
        let userCache = legacySessionsCache.get(safeUid);
        if (userCache?.byBook?.has(safeBookId)) {
            userCache.byBook.get(safeBookId).forEach((s) => {
                if (s && s.id) mergedMap.set(String(s.id), s);
            });
        } else {
            try {
                const q = query(
                    collection(db, 'users', safeUid, 'books', safeBookId, 'sessions'),
                    orderBy('startedAt', 'desc')
                );
                const snap = await getDocs(q);
                const cloudList = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
                if (!userCache) {
                    userCache = { allLoaded: false, byBook: new Map() };
                    legacySessionsCache.set(safeUid, userCache);
                }
                userCache.byBook.set(safeBookId, cloudList);
                cloudList.forEach((s) => mergedMap.set(String(s.id), s));
            } catch (err) {
                reportFirestoreError(err, 'reading book sessions');
                // Retain local sessions offline; the diary shell now explains access failures.
            }
        }
    }

    localSessions.forEach((s) => {
        if (s && s.id) {
            mergedMap.set(String(s.id), s);
        }
    });

    const deletedIds = getDeletedIdsSet();
    const list = filterDeletedSessions(Array.from(mergedMap.values()), deletedIds);
    list.sort((a, b) => String(b.startedAt || '').localeCompare(String(a.startedAt || '')));
    return list;
}

/**
 * Deletes an individual reading or gaming session (canonical and/or legacy).
 * Records a tombstone in diary_deleted_ids_v1 so cached/offline sessions never resurrect.
 */
export async function deleteSession(uid, sessionId, options = {}) {
    if (!sessionId || typeof sessionId !== 'string' || !sessionId.trim()) {
        throw new Error('Invalid session ID.');
    }
    const rawSessionId = sessionId.trim();
    const safeUid = sanitizeId(uid || OWNER_UID || 'owner', 'user');
    const safeSessionId = sanitizeId(rawSessionId, 'session');
    const matchIds = new Set([rawSessionId, safeSessionId]);

    const legacyBookIds = new Set();
    if (options?.mediaType !== 'game') {
        const candidateBookId = options?.bookId || options?.libraryItemId || options?.itemId || options?.mediaId;
        if (candidateBookId) {
            legacyBookIds.add(String(candidateBookId));
        }
    }

    // 1. Remove from local legacy sessions mirror and record any matching book keys
    const allLocalSessions = readJson(LS_SESSIONS_KEY, {});
    let localChanged = false;
    for (const [bookKey, entries] of Object.entries(allLocalSessions)) {
        if (!Array.isArray(entries)) continue;
        const filtered = entries.filter((entry) => !entry || !matchIds.has(String(entry.id)));
        if (filtered.length !== entries.length) {
            allLocalSessions[bookKey] = filtered;
            legacyBookIds.add(String(bookKey));
            localChanged = true;
        }
    }
    if (localChanged) {
        writeJson(LS_SESSIONS_KEY, allLocalSessions);
    }

    // 2. Evict from in-memory legacy sessions cache and in-flight loads
    const userCache = legacySessionsCache.get(safeUid);
    if (userCache?.byBook) {
        userCache.byBook.forEach((entries, bookKey) => {
            if (!Array.isArray(entries)) return;
            const filtered = entries.filter((entry) => !entry || !matchIds.has(String(entry.id)));
            if (filtered.length !== entries.length) {
                userCache.byBook.set(bookKey, filtered);
                legacyBookIds.add(String(bookKey));
            }
        });
    }
    inFlightSessionLoads.delete(`${safeUid}:all`);
    inFlightSessionLoads.delete(`${safeUid}:legacy`);

    // 3. Record tombstones so offline/cached snapshots never resurrect this session
    markDeletedId(safeSessionId);
    if (rawSessionId !== safeSessionId) {
        markDeletedId(rawSessionId);
    }
    notifySessionMutations();

    // 4. Delete from Firestore (canonical + legacy subcollection if applicable)
    if (db) {
        const persistDelete = async () => {
            try {
                await deleteDoc(doc(db, 'users', safeUid, 'sessions', safeSessionId));
            } catch (err) {
                reportFirestoreError(err, 'deleting session');
                if (err?.code === 'permission-denied' || err?.code === 'unauthenticated') {
                    unmarkDeletedId(safeSessionId);
                    if (rawSessionId !== safeSessionId) unmarkDeletedId(rawSessionId);
                    notifySessionMutations();
                    throw err;
                }
                console.warn('Firestore canonical session delete deferred (deleted locally):', err.message);
            }

            if (options?.mediaType !== 'game' && legacyBookIds.size > 0) {
                await Promise.all(
                    Array.from(legacyBookIds).map(async (bId) => {
                        const safeBookId = sanitizeId(bId, 'book');
                        try {
                            await deleteDoc(
                                doc(db, 'users', safeUid, 'books', safeBookId, 'sessions', safeSessionId)
                            );
                        } catch (err) {
                            if (err?.code === 'permission-denied' || err?.code === 'unauthenticated') {
                                reportFirestoreError(err, 'deleting legacy reading session');
                            }
                        }
                    })
                );
            }
        };

        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            void persistDelete().catch((err) =>
                reportFirestoreError(err, 'syncing offline session deletion')
            );
        } else {
            await persistDelete();
        }
    }

    return { success: true, id: safeSessionId };
}

/**
 * Real-time listener for public books of a given owner.
 * Falls back to local mirror + static books if database is unconfigured or permission-denied.
 */
export function watchPublicBooks(ownerUid, onUpdate) {
    return subscribePrivateMedia('book', ownerUid, onUpdate);
}

/**
 * Deletes a book and its subcollections.
 */
export async function deleteBook(uid, bookId) {
    const safeUid = sanitizeId(uid || OWNER_UID || 'owner', 'user');
    const safeBookId = sanitizeId(bookId, 'book');

    const localBooks = readJson(LS_BOOKS_KEY, {});
    delete localBooks[safeBookId];
    writeJson(LS_BOOKS_KEY, localBooks);

    const localNotes = readJson(LS_BOOK_NOTES_KEY, {});
    delete localNotes[safeBookId];
    writeJson(LS_BOOK_NOTES_KEY, localNotes);
    deleteCachedPrivateNote(bookNotesCache, safeUid, safeBookId);
    invalidateLegacyBookSessions(safeUid, safeBookId);

    markDeletedId(safeBookId);
    notifyBookSubscribers();

    if (db) {
        try {
            await deleteDoc(doc(db, 'users', safeUid, 'books', safeBookId, 'private', 'notes')).catch(() => {});
            await deleteDoc(doc(db, 'users', safeUid, 'books', safeBookId));
        } catch (err) {
            console.warn('Firestore book delete deferred (deleted locally):', err.message);
        }
    }
    unpublishLibraryItem(safeUid, safeBookId).catch(() => {});
}

/**
 * Migrates all 51 Bookmory books from src/data/books.js into local storage and Firestore.
 * Useful for one-click initial setup when signed in as the owner.
 */
export async function seedExistingBooks(uid, onProgress) {
    const safeUid = sanitizeId(uid || OWNER_UID || 'owner', 'user');
    let count = 0;
    let sessionsCount = 0;
    for (let i = 0; i < fallbackBooks.length; i++) {
        const b = fallbackBooks[i];
        onProgress?.(i, fallbackBooks.length, b.title);
        const bookId = sanitizeId(b.id || b.coverId || b.title.replace(/\s+/g, '-').toLowerCase(), 'book');
        const pages = Number(b.pages) > 0 ? Number(b.pages) : null;
        await saveBook(
            safeUid,
            {
                ...b,
                id: bookId,
                currentPage: pages ? (b.progress === 100 ? pages : Math.round(((b.progress || 0) / 100) * pages)) : 0,
                pages,
            },
            b.privateNotes || ''
        );

        if (Array.isArray(b.logs)) {
            for (let j = 0; j < b.logs.length; j++) {
                const log = b.logs[j];
                if (!log.minutes) continue;
                await addReadingSession(safeUid, bookId, {
                    id: `bookmory_${bookId}_${j + 1}`,
                    startedAt: log.start ? `${log.start}T12:00:00.000Z` : new Date().toISOString(),
                    minutes: log.minutes,
                    fromPage: 0,
                    toPage: 0, // Historical aggregate has no verified per-session page position
                    totalPages: pages,
                    status: b.status,
                });
                sessionsCount++;
            }
        }
        count++;
    }
    onProgress?.(fallbackBooks.length, fallbackBooks.length, '');
    return { count, sessionsCount };
}

/**
 * Pushes everything in the local mirror (books, games, private notes, sessions)
 * up to Firestore. Unlike the individual save functions, this REPORTS failures
 * (e.g. permission-denied) so the UI can tell the user the cloud copy is missing.
 *
 * @returns {Promise<{books:number, games:number, sessions:number, error:string|null}>}
 */
export async function syncLocalToCloud(uid) {
    const result = { books: 0, games: 0, sessions: 0, skippedClean: 0, error: null };
    if (!db) {
        result.error = 'Firebase is not configured.';
        return result;
    }
    const safeUid = sanitizeId(uid || OWNER_UID || 'owner', 'user');
    const stripLocal = ({ createdAtISO: _c, updatedAtISO: _u, ...rest }) => rest; // eslint-disable-line no-unused-vars
    const BATCH_LIMIT = 400;

    try {
        const writeOps = [];
        const localBooks = readJson(LS_BOOKS_KEY, {});
        const bookNotes = readJson(LS_BOOK_NOTES_KEY, {});
        const sessions = readJson(LS_SESSIONS_KEY, {});
        for (const [key, book] of Object.entries(localBooks)) {
            // Do not overwrite newer cloud edits with a clean/stale local mirror.
            if (!book?._syncPending) { result.skippedClean++; continue; }
            const id = sanitizeId(book?.id || key, 'book');
            writeOps.push({
                kind: 'books',
                ref: doc(db, 'users', safeUid, 'books', id),
                data: { ...stripLocal(book), id, updatedAt: serverTimestamp() },
            });
            if (bookNotes[id]) {
                writeOps.push({
                    kind: null,
                    ref: doc(db, 'users', safeUid, 'books', id, 'private', 'notes'),
                    data: { notes: bookNotes[id], updatedAt: serverTimestamp() },
                });
            }
            const deletedIdsForSessions = getDeletedIdsSet();
            for (const s of Array.isArray(sessions[id]) ? sessions[id] : []) {
                const sid = sanitizeId(s.id, 'session');
                if (deletedIdsForSessions.has(sid) || deletedIdsForSessions.has(String(s.id))) continue;
                writeOps.push({
                    kind: 'sessions',
                    ref: doc(db, 'users', safeUid, 'books', id, 'sessions', sid),
                    data: { ...stripLocal(s), id: sid, createdAt: serverTimestamp() },
                });
            }
        }

        const localGames = readJson(LS_GAMES_KEY, {});
        const gameNotes = readJson(LS_GAME_NOTES_KEY, {});
        for (const [key, game] of Object.entries(localGames)) {
            if (!game?._syncPending) { result.skippedClean++; continue; }
            const id = sanitizeId(game?.id || key, 'game');
            const cleanGame = { ...stripLocal(game), id, mediaType: 'game' };
            writeOps.push({
                kind: 'games',
                ref: doc(db, 'users', safeUid, 'games', id),
                data: { ...cleanGame, updatedAt: serverTimestamp() },
            });
            if (gameNotes[id]) {
                writeOps.push({
                    kind: null,
                    ref: doc(db, 'users', safeUid, 'games', id, 'private', 'notes'),
                    data: { review: gameNotes[id], updatedAt: serverTimestamp() },
                });
            }
        }

        for (let i = 0; i < writeOps.length; i += BATCH_LIMIT) {
            const chunk = writeOps.slice(i, i + BATCH_LIMIT);
            const batch = writeBatch(db);
            for (const op of chunk) {
                batch.set(op.ref, op.data, { merge: true });
            }
            await batch.commit();
            for (const op of chunk) {
                if (op.kind) result[op.kind]++;
            }
        }

        // Propagate pending offline deletions to Firestore in batched chunks of up to 400 ops
        const deletedIds = Array.from(getDeletedIdsSet());
        const successfullyDeleted = [];
        const DELETE_IDS_PER_BATCH = Math.floor(BATCH_LIMIT / 5);
        for (let i = 0; i < deletedIds.length; i += DELETE_IDS_PER_BATCH) {
            const chunkIds = deletedIds.slice(i, i + DELETE_IDS_PER_BATCH);
            const batch = writeBatch(db);
            for (const deletedId of chunkIds) {
                batch.delete(doc(db, 'users', safeUid, 'books', deletedId, 'private', 'notes'));
                batch.delete(doc(db, 'users', safeUid, 'books', deletedId));
                batch.delete(doc(db, 'users', safeUid, 'games', deletedId, 'private', 'notes'));
                batch.delete(doc(db, 'users', safeUid, 'games', deletedId));
                batch.delete(doc(db, 'users', safeUid, 'sessions', deletedId));
            }
            try {
                await batch.commit();
                successfullyDeleted.push(...chunkIds);
            } catch {
                // Fall back gracefully per item if a batched delete fails
                for (const deletedId of chunkIds) {
                    try {
                        await deleteDoc(doc(db, 'users', safeUid, 'books', deletedId, 'private', 'notes')).catch(() => {});
                        await deleteDoc(doc(db, 'users', safeUid, 'books', deletedId)).catch(() => {});
                        await deleteDoc(doc(db, 'users', safeUid, 'games', deletedId, 'private', 'notes')).catch(() => {});
                        await deleteDoc(doc(db, 'users', safeUid, 'games', deletedId)).catch(() => {});
                        await deleteDoc(doc(db, 'users', safeUid, 'sessions', deletedId)).catch(() => {});
                        successfullyDeleted.push(deletedId);
                    } catch {
                        // If deletion fails, keep in deletedIds to retry next sync
                    }
                }
            }
        }
        if (successfullyDeleted.length > 0) {
            const currentDeleted = getDeletedIdsSet();
            successfullyDeleted.forEach((id) => currentDeleted.delete(id));
            writeJson(LS_DELETED_IDS_KEY, Array.from(currentDeleted));
        }
    } catch (err) {
        result.error = err?.code ? `${err.code}: ${err.message}` : err?.message || String(err);
    }
    return result;
}

/**
 * Pulls all books, private notes, and reading sessions directly from Firestore
 * and syncs them into the local storage mirror.
 *
 * @param {string} uid
 * @returns {Promise<{books: number, sessions: number, error: string|null}>}
 */
export async function pullBooksFromCloud(uid) {
    const result = { books: 0, sessions: 0, conflicts: 0, error: null };
    if (!db) {
        result.error = 'Firebase is not configured.';
        return result;
    }
    const safeUid = sanitizeId(uid || OWNER_UID || 'owner', 'user');

    try {
        const snap = await getDocs(collection(db, 'users', safeUid, 'books'));
        const localBooks = readJson(LS_BOOKS_KEY, {});
        const localNotes = readJson(LS_BOOK_NOTES_KEY, {});
        const allSessions = readJson(LS_SESSIONS_KEY, {});
        const deletedIds = getDeletedIdsSet();
        const eligibleDocs = [];

        for (const docSnap of snap.docs) {
            const id = docSnap.id;
            if (deletedIds.has(id)) {
                continue;
            }
            // Retain unsynced local edits: a cloud pull must not erase them.
            if (localBooks[id]?._syncPending) {
                result.conflicts++;
                continue;
            }
            eligibleDocs.push(docSnap);
        }

        await runWithConcurrency(eligibleDocs, 8, async (docSnap) => {
            const id = docSnap.id;
            const data = docSnap.data();
            localBooks[id] = { ...data, id };
            unmarkDeletedId(id);
            result.books++;

            const [noteSnap, sessSnap] = await Promise.all([
                getDoc(doc(db, 'users', safeUid, 'books', id, 'private', 'notes')).catch(() => null),
                getDocs(collection(db, 'users', safeUid, 'books', id, 'sessions')).catch(() => null),
            ]);

            if (noteSnap && noteSnap.exists()) {
                localNotes[id] = noteSnap.data().notes || '';
            }
            if (sessSnap && !sessSnap.empty) {
                const activeBookSessions = sessSnap.docs
                    .map((s) => ({ id: s.id, ...s.data() }))
                    .filter((s) => !deletedIds.has(String(s.id)));
                allSessions[id] = activeBookSessions;
                result.sessions += activeBookSessions.length;
            }
        });

        writeJson(LS_BOOKS_KEY, localBooks);
        writeJson(LS_BOOK_NOTES_KEY, localNotes);
        writeJson(LS_SESSIONS_KEY, allSessions);
        deleteCachedPrivateNote(bookNotesCache, safeUid, null);
        invalidateLegacyBookSessions(safeUid);
        notifyBookSubscribers();
    } catch (err) {
        result.error = err?.message || String(err);
    }
    return result;
}

/**
 * Pulls all games and private reviews directly from Firestore
 * and syncs them into the local storage mirror.
 *
 * @param {string} uid
 * @returns {Promise<{games: number, error: string|null}>}
 */
export async function pullGamesFromCloud(uid) {
    const result = { games: 0, conflicts: 0, error: null };
    if (!db) {
        result.error = 'Firebase is not configured.';
        return result;
    }
    const safeUid = sanitizeId(uid || OWNER_UID || 'owner', 'user');

    try {
        const snap = await getDocs(collection(db, 'users', safeUid, 'games'));
        const localGames = readJson(LS_GAMES_KEY, {});
        const localNotes = readJson(LS_GAME_NOTES_KEY, {});
        const deletedIds = getDeletedIdsSet();
        const eligibleDocs = [];

        for (const docSnap of snap.docs) {
            const id = docSnap.id;
            if (deletedIds.has(id)) {
                continue;
            }
            if (localGames[id]?._syncPending) {
                result.conflicts++;
                continue;
            }
            eligibleDocs.push(docSnap);
        }

        await runWithConcurrency(eligibleDocs, 8, async (docSnap) => {
            const id = docSnap.id;
            const data = docSnap.data();
            const gameRecord = { ...data, id, mediaType: 'game' };
            localGames[id] = gameRecord;
            unmarkDeletedId(id);
            result.games++;

            try {
                const noteSnap = await getDoc(doc(db, 'users', safeUid, 'games', id, 'private', 'notes'));
                if (noteSnap.exists()) {
                    localNotes[id] = noteSnap.data().review || '';
                }
            } catch {
                /* optional notes */
            }
        });

        writeJson(LS_GAMES_KEY, localGames);
        writeJson(LS_GAME_NOTES_KEY, localNotes);
        deleteCachedPrivateNote(gameNotesCache, safeUid, null);
        notifyGameSubscribers();
    } catch (err) {
        result.error = err?.message || String(err);
    }
    return result;
}


/* =========================================================================
   STATISTICS HELPERS
   ========================================================================= */

export function calculateGameStats(games = []) {
    const finished = games.filter(g => g.status === 'finished' || g.finishedOn);
    const totalHours = games.reduce((sum, g) => sum + (Number(g.hoursPlayed) || 0), 0);
    const rated = finished.filter(g => Number(g.rating) > 0);
    const avgRating = rated.length > 0
        ? (rated.reduce((sum, g) => sum + Number(g.rating), 0) / rated.length).toFixed(1)
        : '0.0';

    // Year breakdown
    const byYear = {};
    finished.forEach(g => {
        const year = (g.finishedOn || '').slice(0, 4) || 'Unknown';
        byYear[year] = (byYear[year] || 0) + 1;
    });

    // Genre breakdown
    const genres = {};
    games.forEach(g => {
        (g.genres || []).forEach(genre => {
            genres[genre] = (genres[genre] || 0) + 1;
        });
    });

    return {
        totalFinished: finished.length,
        totalHours,
        avgRating,
        byYear,
        genres,
    };
}

/* =========================================================================
   JOURNAL & SESSION HELPERS (Phase 3)
   ========================================================================= */

/**
 * Saves or updates a private journal entry.
 */
export async function saveJournalEntry(uid, entry) {
    const safeUid = sanitizeId(uid || OWNER_UID || 'owner', 'user');
    const id = sanitizeId(entry?.id || Date.now(), 'journal');
    const nowIso = new Date().toISOString();
    const cleanEntry = {
        schemaVersion: 2,
        id,
        title: entry?.title || '',
        body: entry?.body || '',
        type: entry?.type || 'reflection',
        tags: Array.isArray(entry?.tags) ? entry.tags.map((t) => String(t).trim()).filter(Boolean) : [],
        date: entry?.date || getCurrentLocalDateKey(),
        linkedMediaId: entry?.linkedMediaId || null,
        linkedMediaType: entry?.linkedMediaType || null,
        visibility: 'private',
        createdAt: entry?.createdAt || nowIso,
        updatedAt: nowIso,
    };

    const localJournal = readJson(LS_JOURNAL_KEY, {});
    localJournal[id] = cleanEntry;
    writeJson(LS_JOURNAL_KEY, localJournal);
    unmarkDeletedId(id);
    notifyJournalSubscribers();

    if (db) {
        try {
            const docRef = doc(db, 'users', safeUid, 'journalEntries', id);
            const writePromise = setDoc(docRef, { ...cleanEntry, updatedAt: serverTimestamp() }, { merge: true });
            if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                writePromise.catch((err) => {
                    reportFirestoreError(err, 'saving journal');
                });
                return id;
            }
            await writePromise;
        } catch (err) {
            reportFirestoreError(err, 'saving journal');
            if (err?.code === 'permission-denied' || err?.code === 'unauthenticated') throw err;
            console.warn('Firestore journal save deferred (saved locally):', err.message);
        }
    }

    return id;
}

/**
 * Deletes a journal entry.
 */
export async function deleteJournalEntry(uid, entryId) {
    const safeUid = sanitizeId(uid || OWNER_UID || 'owner', 'user');
    const id = sanitizeId(entryId, 'journal');

    const localJournal = readJson(LS_JOURNAL_KEY, {});
    delete localJournal[id];
    writeJson(LS_JOURNAL_KEY, localJournal);
    markDeletedId(id);
    notifyJournalSubscribers();

    if (db) {
        try {
            await deleteDoc(doc(db, 'users', safeUid, 'journalEntries', id));
            await unpublishHighlight(safeUid, id);
        } catch (err) {
            reportFirestoreError(err, 'deleting journal');
            if (err?.code === 'permission-denied' || err?.code === 'unauthenticated') throw err;
            console.warn('Firestore journal delete deferred (deleted locally):', err.message);
        }
    }
}

/**
 * Real-time listener for private journal entries.
 */
export function watchJournalEntries(ownerUid, onUpdate) {
    const safeOwnerUid = sanitizeId(ownerUid || OWNER_UID || 'owner', 'user');
    let pool = journalFeeds.get(safeOwnerUid);
    if (!pool) {
        pool = {
            callbacks: new Set(),
            cloud: [],
            metadata: { hasPendingWrites: false, fromCache: false },
            unsub: null,
            idleTimer: null,
            disposed: false,
            memo: { cloud: null, version: -1, result: null },
        };
        pool.buildList = () => {
            if (pool.memo.cloud === pool.cloud && pool.memo.version === localCacheVersion && pool.memo.result) {
                return pool.memo.result;
            }
            const local = readJson(LS_JOURNAL_KEY, {});
            const deletedIds = getDeletedIdsSet();
            const merged = new Map();
            pool.cloud.forEach((e) => {
                if (e && e.id && !deletedIds.has(String(e.id))) merged.set(String(e.id), e);
            });
            Object.values(local).forEach((e) => {
                if (e && e.id && !deletedIds.has(String(e.id))) merged.set(String(e.id), e);
            });
            const list = Array.from(merged.values()).sort((a, b) =>
                String(b.date || b.createdAt || '').localeCompare(String(a.date || a.createdAt || ''))
            );
            pool.memo = { cloud: pool.cloud, version: localCacheVersion, result: list };
            return list;
        };
        pool.emit = () => {
            if (pool.disposed) return;
            const list = pool.buildList();
            pool.callbacks.forEach((cb) => cb(list, pool.metadata));
        };
        pool.dispose = () => {
            if (pool.disposed) return;
            pool.disposed = true;
            if (pool.idleTimer) clearTimeout(pool.idleTimer);
            pool.unsub?.();
            journalSubscribers.delete(pool.emit);
            pool.callbacks.clear();
            if (journalFeeds.get(safeOwnerUid) === pool) journalFeeds.delete(safeOwnerUid);
        };
        journalFeeds.set(safeOwnerUid, pool);
        journalSubscribers.add(pool.emit);
        if (db && ownerUid) {
            const q = collection(db, 'users', safeOwnerUid, 'journalEntries');
            pool.unsub = onSnapshot(
                q,
                (snapshot) => {
                    if (pool.disposed) return;
                    pool.metadata = {
                        hasPendingWrites: Boolean(snapshot.metadata?.hasPendingWrites),
                        fromCache: Boolean(snapshot.metadata?.fromCache),
                    };
                    pool.cloud = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
                    pool.emit();
                },
                (error) => {
                    reportFirestoreError(error, 'private journal entries');
                    console.warn('Firestore journal listener fallback to local mirror:', error.message);
                    pool.emit();
                }
            );
        }
    }
    if (pool.idleTimer) {
        clearTimeout(pool.idleTimer);
        pool.idleTimer = null;
    }
    pool.callbacks.add(onUpdate);
    onUpdate(pool.buildList(), pool.metadata);
    return () => {
        if (!pool.callbacks.delete(onUpdate) || pool.disposed) return;
        if (pool.callbacks.size === 0) {
            pool.idleTimer = setTimeout(pool.dispose, PRIVATE_FEED_IDLE_MS);
        }
    };
}

/**
 * Fetches all sessions (reading and gaming) across all media items.
 * Prioritizes canonical users/{uid}/sessions with cached legacy subcollection fallback and ID deduplication.
 */
const inFlightSessionLoads = new Map();

async function ensureLegacyBookSessionsLoaded(uid, safeUid) {
    let userCache = legacySessionsCache.get(safeUid);
    if (userCache?.allLoaded) return userCache;
    if (!userCache) {
        userCache = { allLoaded: false, byBook: new Map() };
        legacySessionsCache.set(safeUid, userCache);
    }
    if (!db || !uid) {
        userCache.allLoaded = true;
        return userCache;
    }
    try {
        // Reuse warm book IDs from privateMediaFeeds if available to avoid a redundant books getDocs read.
        const warmBookPool = privateMediaFeeds.book.get(safeUid);
        let bookIds = [];
        if (warmBookPool && !warmBookPool.disposed && warmBookPool.cloud.length > 0) {
            bookIds = warmBookPool.cloud.map((b) => String(b.id)).filter(Boolean);
        } else {
            const booksSnap = await getDocs(collection(db, 'users', safeUid, 'books'));
            bookIds = booksSnap.docs.map((d) => d.id);
        }
        const missingBookIds = bookIds.filter((id) => !userCache.byBook.has(id));
        let cursor = 0;
        let anySubcollectionFailed = false;
        const worker = async () => {
            while (cursor < missingBookIds.length) {
                const bookId = missingBookIds[cursor++];
                try {
                    const snap = await getDocs(collection(db, 'users', safeUid, 'books', bookId, 'sessions'));
                    userCache.byBook.set(
                        bookId,
                        snap.docs.map((record) => ({
                            id: record.id,
                            ...record.data(),
                            mediaId: bookId,
                            mediaType: 'book',
                        }))
                    );
                } catch (err) {
                    anySubcollectionFailed = true;
                    reportFirestoreError(err, 'loading legacy reading sessions');
                    if (err?.code === 'permission-denied' || err?.code === 'unauthenticated') throw err;
                    console.warn('Could not load legacy sessions:', bookId, err.message);
                }
            }
        };
        await Promise.all(Array.from({ length: Math.min(6, missingBookIds.length) }, () => worker()));
        if (!anySubcollectionFailed) {
            userCache.allLoaded = true;
        }
    } catch (err) {
        reportFirestoreError(err, 'loading legacy sessions');
        if (err?.code === 'permission-denied' || err?.code === 'unauthenticated') throw err;
        console.warn('Legacy session collection unavailable:', err.message);
    }
    return userCache;
}

async function fetchAllSessions(uid, safeUid, { legacyOnly = false } = {}) {
    if (legacyOnly && db && uid) {
        const cached = legacySessionsCache.get(safeUid);
        if (cached?.allLoaded && cached.memoLegacyVersion === localCacheVersion && cached.memoLegacyResult) {
            return cached.memoLegacyResult;
        }
    }
    const allLocal = readJson(LS_SESSIONS_KEY, {});
    const sessionMap = new Map();

    if (db && uid && !legacyOnly) {
        try {
            const canonicalSnap = await getDocs(collection(db, 'users', safeUid, 'sessions'));
            canonicalSnap.docs.forEach((record) => {
                sessionMap.set(record.id, { id: record.id, ...record.data() });
            });
        } catch (err) {
            reportFirestoreError(err, 'loading canonical sessions');
            if (err?.code === 'permission-denied' || err?.code === 'unauthenticated') throw err;
            console.warn('Could not fetch canonical sessions:', err.message);
        }
    }

    if (db && uid) {
        const userCache = await ensureLegacyBookSessionsLoaded(uid, safeUid);
        userCache.byBook.forEach((entries, bookId) => {
            entries.forEach((entry) => {
                if (entry?.id && !sessionMap.has(entry.id)) {
                    sessionMap.set(entry.id, { ...entry, mediaId: entry.mediaId || bookId, mediaType: entry.mediaType || 'book' });
                }
            });
        });
    }

    Object.entries(allLocal).forEach(([mediaId, entries]) => {
        if (Array.isArray(entries)) {
            entries.forEach((entry) => {
                if (entry?.id && !sessionMap.has(String(entry.id))) {
                    sessionMap.set(String(entry.id), { ...entry, mediaId });
                }
            });
        }
    });
    const deletedIds = getDeletedIdsSet();
    const result = filterDeletedSessions(Array.from(sessionMap.values()), deletedIds).sort((a, b) =>
        String(b.startedAt || '').localeCompare(String(a.startedAt || ''))
    );
    const userCache = db && uid ? legacySessionsCache.get(safeUid) : null;
    if (legacyOnly && userCache?.allLoaded) {
        userCache.memoLegacyVersion = localCacheVersion;
        userCache.memoLegacyResult = result;
    }
    return result;
}

export function getAllSessions(uid, options = {}) {
    const safeUid = sanitizeId(uid || OWNER_UID || 'owner', 'user');
    const legacyOnly = Boolean(options?.legacyOnly);
    const loadKey = `${safeUid}:${legacyOnly ? 'legacy' : 'all'}`;
    const previous = inFlightSessionLoads.get(loadKey);
    if (previous) return previous;
    const pending = fetchAllSessions(uid, safeUid, { legacyOnly });
    inFlightSessionLoads.set(loadKey, pending);
    void pending.finally(() => {
        if (inFlightSessionLoads.get(loadKey) === pending) inFlightSessionLoads.delete(loadKey);
    }).catch(() => {});
    return pending;
}

/**
 * Subscribes to canonical sessions with real-time updates and fallback.
 */
export function observeCanonicalSessions(uid, callback) {
    const safeUid = sanitizeId(uid || OWNER_UID || 'owner', 'user');
    if (db && uid) {
        try {
            const repo = getDiaryRepository(safeUid);
            return repo.observeSessions({}, (snapshot) => {
                callback(snapshot.sessions || []);
            });
        } catch (err) {
            console.warn('observeCanonicalSessions error, falling back:', err.message);
        }
    }
    // Fallback to local snapshot
    const allLocal = readJson(LS_SESSIONS_KEY, {});
    const list = [];
    Object.values(allLocal).forEach((arr) => {
        if (Array.isArray(arr)) list.push(...arr);
    });
    callback(filterDeletedSessions(list, getDeletedIdsSet()));
    return () => {};
}

/* =========================================================================
   PUBLIC SHELF & HIGHLIGHTS PROJECTION HELPERS (Phase 4)
   ========================================================================= */

/**
 * Publishes a sanitized snapshot of a book or game to the public shelf.
 */
export async function publishLibraryItem(uid, item, options = {}) {
    const safeUid = sanitizeId(uid || OWNER_UID || 'owner', 'user');
    const id = sanitizeId(item?.id || Date.now(), 'item');
    const sanitized = toPublicShelfItem(item, options);

    const localShelf = readJson(LS_PUBLIC_SHELF_KEY, {});
    localShelf[id] = sanitized;
    writeJson(LS_PUBLIC_SHELF_KEY, localShelf);
    notifyPublicShelfSubscribers();

    if (db) {
        try {
            const shelfRef = doc(db, 'publicProfiles', safeUid, 'shelf', id);
            await setDoc(shelfRef, { ...sanitized, publicOptions: {
                showStatus: options.showStatus !== false,
                showRating: options.showRating !== false,
                showTags: options.showTags !== false,
            }, updatedAt: serverTimestamp() }, { merge: true });
        } catch (err) {
            if (err?.code === 'permission-denied' || err?.code === 'unauthenticated') {
                const local = readJson(LS_PUBLIC_SHELF_KEY, {});
                delete local[id];
                writeJson(LS_PUBLIC_SHELF_KEY, local);
                notifyPublicShelfSubscribers();
                throw err;
            }
            console.warn('Firestore publishLibraryItem deferred (saved locally):', err.message);
        }
    }

    return sanitized;
}

/**
 * Removes an item from the public shelf.
 */
export async function unpublishLibraryItem(uid, itemId) {
    const safeUid = sanitizeId(uid || OWNER_UID || 'owner', 'user');
    const id = sanitizeId(itemId, 'item');

    const localShelf = readJson(LS_PUBLIC_SHELF_KEY, {});
    delete localShelf[id];
    writeJson(LS_PUBLIC_SHELF_KEY, localShelf);
    notifyPublicShelfSubscribers();

    if (db) {
        try {
            const shelfRef = doc(db, 'publicProfiles', safeUid, 'shelf', id);
            await deleteDoc(shelfRef);
        } catch (err) {
            if (err?.code === 'permission-denied' || err?.code === 'unauthenticated') throw err;
            console.warn('Firestore unpublishLibraryItem deferred (deleted locally):', err.message);
        }
    }
}

/**
 * Checks if a library item is currently published to the public shelf.
 */
export function isItemPublished(uid, itemId) {
    if (!itemId) return false;
    const localShelf = readJson(LS_PUBLIC_SHELF_KEY, {});
    return Boolean(localShelf[String(itemId)]);
}

/**
 * Real-time listener for public shelf items.
 * Anyone can read (signed-in or signed-out).
 */
export function watchPublicShelf(ownerUid, onUpdate) {
    const safeOwnerUid = sanitizeId(ownerUid || OWNER_UID || 'owner', 'user');
    let pool = publicShelfFeeds.get(safeOwnerUid);
    if (!pool) {
        pool = {
            callbacks: new Set(),
            cloud: [],
            unsub: null,
            idleTimer: null,
            disposed: false,
            memo: { cloud: null, version: -1, result: null },
        };
        pool.buildList = () => {
            if (pool.memo.cloud === pool.cloud && pool.memo.version === localCacheVersion && pool.memo.result) {
                return pool.memo.result;
            }
            const local = readJson(LS_PUBLIC_SHELF_KEY, {});
            const merged = new Map();
            pool.cloud.forEach((item) => {
                if (item && item.id) merged.set(String(item.id), item);
            });
            Object.entries(local).forEach(([id, item]) => {
                if (item) merged.set(String(id), { ...item, id });
            });
            const list = Array.from(merged.values());
            pool.memo = { cloud: pool.cloud, version: localCacheVersion, result: list };
            return list;
        };
        pool.emit = () => {
            if (pool.disposed) return;
            const list = pool.buildList();
            pool.callbacks.forEach((cb) => cb(list));
        };
        pool.dispose = () => {
            if (pool.disposed) return;
            pool.disposed = true;
            if (pool.idleTimer) clearTimeout(pool.idleTimer);
            pool.unsub?.();
            publicShelfSubscribers.delete(pool.emit);
            pool.callbacks.clear();
            if (publicShelfFeeds.get(safeOwnerUid) === pool) publicShelfFeeds.delete(safeOwnerUid);
        };
        publicShelfFeeds.set(safeOwnerUid, pool);
        publicShelfSubscribers.add(pool.emit);
        if (db && ownerUid) {
            const q = collection(db, 'publicProfiles', safeOwnerUid, 'shelf');
            pool.unsub = onSnapshot(
                q,
                (snapshot) => {
                    if (pool.disposed) return;
                    pool.cloud = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
                    pool.emit();
                },
                (error) => {
                    reportFirestoreError(error, 'public shelf');
                    console.warn('Firestore public shelf listener fallback to local mirror:', error.message);
                    pool.emit();
                }
            );
        }
    }
    if (pool.idleTimer) {
        clearTimeout(pool.idleTimer);
        pool.idleTimer = null;
    }
    pool.callbacks.add(onUpdate);
    onUpdate(pool.buildList());
    return () => {
        if (!pool.callbacks.delete(onUpdate) || pool.disposed) return;
        if (pool.callbacks.size === 0) {
            pool.idleTimer = setTimeout(pool.dispose, PRIVATE_FEED_IDLE_MS);
        }
    };
}

/**
 * Publishes a highlight / quote to public highlights.
 */
export async function publishHighlight(uid, entry, options = {}) {
    const safeUid = sanitizeId(uid || OWNER_UID || 'owner', 'user');
    const id = sanitizeId(entry?.id || Date.now(), 'highlight');
    const sanitized = toPublicHighlight(entry, options);

    const localHighlights = readJson(LS_PUBLIC_HIGHLIGHTS_KEY, {});
    localHighlights[id] = sanitized;
    writeJson(LS_PUBLIC_HIGHLIGHTS_KEY, localHighlights);
    notifyPublicHighlightsSubscribers();

    if (db) {
        try {
            const docRef = doc(db, 'publicProfiles', safeUid, 'highlights', id);
            await setDoc(docRef, { ...sanitized, updatedAt: serverTimestamp() }, { merge: true });
        } catch (err) {
            reportFirestoreError(err, 'publishing highlight');
            if (err?.code === 'permission-denied' || err?.code === 'unauthenticated') throw err;
            console.warn('Firestore publishHighlight deferred (saved locally):', err.message);
        }
    }

    return sanitized;
}

/**
 * Removes a highlight from public highlights.
 */
export async function unpublishHighlight(uid, highlightId) {
    const safeUid = sanitizeId(uid || OWNER_UID || 'owner', 'user');
    const id = sanitizeId(highlightId, 'highlight');

    const localHighlights = readJson(LS_PUBLIC_HIGHLIGHTS_KEY, {});
    delete localHighlights[id];
    writeJson(LS_PUBLIC_HIGHLIGHTS_KEY, localHighlights);
    notifyPublicHighlightsSubscribers();

    if (db) {
        try {
            const docRef = doc(db, 'publicProfiles', safeUid, 'highlights', id);
            await deleteDoc(docRef);
        } catch (err) {
            reportFirestoreError(err, 'unpublishing highlight');
            if (err?.code === 'permission-denied' || err?.code === 'unauthenticated') throw err;
            console.warn('Firestore unpublishHighlight deferred (deleted locally):', err.message);
        }
    }
}

/**
 * Checks if a highlight is currently published.
 */
export function isHighlightPublished(uid, highlightId) {
    if (!highlightId) return false;
    const localHighlights = readJson(LS_PUBLIC_HIGHLIGHTS_KEY, {});
    return Boolean(localHighlights[String(highlightId)]);
}

/**
 * Real-time listener for public highlights.
 */
export function watchPublicHighlights(ownerUid, onUpdate) {
    let latestCloudHighlights = [];
    const emit = () => {
        const local = readJson(LS_PUBLIC_HIGHLIGHTS_KEY, {});
        const merged = new Map();
        latestCloudHighlights.forEach((h) => {
            if (h && h.id) merged.set(String(h.id), h);
        });
        Object.entries(local).forEach(([id, h]) => {
            if (h) merged.set(String(id), { ...h, id });
        });
        const list = Array.from(merged.values()).sort((a, b) =>
            String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''))
        );
        onUpdate(list);
    };

    publicHighlightsSubscribers.add(emit);
    emit();

    if (!db || !ownerUid) {
        return () => {
            publicHighlightsSubscribers.delete(emit);
        };
    }

    const safeOwnerUid = sanitizeId(ownerUid, 'user');
    const q = collection(db, 'publicProfiles', safeOwnerUid, 'highlights');

    const unsubFirestore = onSnapshot(
        q,
        (snapshot) => {
            latestCloudHighlights = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
            emit();
        },
        (error) => {
            reportFirestoreError(error, 'public highlights');
            console.warn('Firestore public highlights listener fallback to local mirror:', error.message);
            emit();
        }
    );

    return () => {
        publicHighlightsSubscribers.delete(emit);
        unsubFirestore();
    };
}

/* =========================================================================
   BACKUP & EXPORT HELPERS (Phase 6)
   ========================================================================= */

/**
 * Exports all user data (games, books, sessions, private notes) as a JSON backup object.
 */
export async function exportUserData(uid) {
    const safeUid = sanitizeId(uid || OWNER_UID || 'owner', 'user');

    // 1. Fetch top-level games & books collections in parallel
    const fetchTopLevel = async (collectionName, contextLabel) => {
        if (!db || !uid) return [];
        try {
            const snap = await getDocs(collection(db, 'users', safeUid, collectionName));
            return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        } catch (error) {
            reportFirestoreError(error, contextLabel);
            if (error?.code === 'permission-denied' || error?.code === 'unauthenticated') throw error;
            // Non-authorisation network failures retain local backup fallback.
            return [];
        }
    };

    const [cloudGames, cloudBooks] = await Promise.all([
        fetchTopLevel('games', 'exporting games'),
        fetchTopLevel('books', 'exporting books'),
    ]);

    const mergedGames = buildMergedGames(cloudGames);
    const mergedBooks = buildMergedBooks(cloudBooks);

    // Canonical v2 diary history must be included in a "Full JSON Backup".
    // Never silently present an incomplete remote backup as complete.
    const canonicalData = {};
    const publicData = {};
    const nestedData = { books: {}, games: {} };
    const backupWarnings = [];
    const pendingBooks = mergedBooks.filter((record) => record._syncPending).length;
    const pendingGames = mergedGames.filter((record) => record._syncPending).length;
    if (pendingBooks || pendingGames) backupWarnings.push(`${pendingBooks} books and ${pendingGames} games still have local unsynced changes.`);
    const fetchForBackup = async (segments, target, key) => {
        if (!db || !uid) {
            target[key] = [];
            return;
        }
        try {
            const snapshot = await getDocs(collection(db, ...segments));
            target[key] = snapshot.docs.map((record) => ({ id: record.id, ...record.data() }));
            if (snapshot.metadata?.fromCache) {
                backupWarnings.push(`${segments.join('/')} was read from local cache, not verified against the server.`);
            }
        } catch (error) {
            reportFirestoreError(error, `exporting ${segments.join('/')}`);
            // Authorization failures must never be confused with a successful full backup.
            if (error?.code === 'permission-denied' || error?.code === 'unauthenticated') {
                throw new Error(`Full backup blocked by ${error.code} at ${segments.join('/')}. Verify deployed Firestore rules before exporting.`);
            }
            backupWarnings.push(`${segments.join('/')} could not be fully read: ${error.message}`);
            target[key] = [];
        }
    };
    if (!db) backupWarnings.push('Firebase is not configured: only the local legacy mirror is available.');

    // 2. Fetch all 7 canonical collections and 2 public collections in parallel
    const canonicalNames = ['libraryItems', 'attempts', 'sessions', 'historicalAggregates', 'journalEntries', 'journal', 'goals'];
    const publicNames = ['shelf', 'highlights'];
    await Promise.all([
        ...canonicalNames.map((name) => fetchForBackup(['users', safeUid, name], canonicalData, name)),
        ...publicNames.map((name) => fetchForBackup(['publicProfiles', safeUid, name], publicData, name)),
    ]);

    const localBookNotes = readJson(LS_BOOK_NOTES_KEY, {});
    const localAllSessions = readJson(LS_SESSIONS_KEY, {});
    const localGameNotes = readJson(LS_GAME_NOTES_KEY, {});
    const deletedIds = getDeletedIdsSet();
    if (Array.isArray(canonicalData.sessions)) {
        canonicalData.sessions = filterDeletedSessions(canonicalData.sessions, deletedIds);
    }

    // 3. Read each book's sessions and private subcollections ONCE with bounded concurrency,
    // populating nestedData.books[id] AND deriving privateNotes & merged sessions.
    const books = await runWithConcurrency(mergedBooks, 8, async (b) => {
        const bookId = sanitizeId(b.id, 'book');
        const nested = {};
        await Promise.all([
            fetchForBackup(['users', safeUid, 'books', bookId, 'sessions'], nested, 'sessions'),
            fetchForBackup(['users', safeUid, 'books', bookId, 'private'], nested, 'private'),
        ]);
        nestedData.books[bookId] = nested;

        const hasLocalNote = Object.prototype.hasOwnProperty.call(localBookNotes, bookId);
        const cloudNotesDoc = Array.isArray(nested.private)
            ? nested.private.find((docItem) => docItem.id === 'notes')
            : null;
        const privateNotes = hasLocalNote
            ? (localBookNotes[bookId] || '')
            : (cloudNotesDoc?.notes || '');

        const sessionMap = new Map();
        (Array.isArray(nested.sessions) ? nested.sessions : []).forEach((s) => {
            if (s && s.id) sessionMap.set(String(s.id), s);
        });
        const localSessions = Array.isArray(localAllSessions[bookId]) ? localAllSessions[bookId] : [];
        localSessions.forEach((s) => {
            if (s && s.id) sessionMap.set(String(s.id), s);
        });
        const sessions = filterDeletedSessions(Array.from(sessionMap.values()), deletedIds).sort((a, c) =>
            String(c.startedAt || '').localeCompare(String(a.startedAt || ''))
        );

        return {
            ...b,
            privateNotes,
            sessions,
        };
    });

    // 4. Read each game's private subcollection ONCE with bounded concurrency,
    // populating nestedData.games[id] AND deriving privateReview.
    const games = await runWithConcurrency(mergedGames, 8, async (g) => {
        const gameId = sanitizeId(g.id, 'game');
        const nested = {};
        await fetchForBackup(['users', safeUid, 'games', gameId, 'private'], nested, 'private');
        nestedData.games[gameId] = nested;

        const hasLocalReview = Object.prototype.hasOwnProperty.call(localGameNotes, gameId);
        const cloudReviewDoc = Array.isArray(nested.private)
            ? nested.private.find((docItem) => docItem.id === 'notes')
            : null;
        const privateReview = hasLocalReview
            ? (localGameNotes[gameId] || '')
            : (cloudReviewDoc?.review || '');

        return {
            ...g,
            privateReview,
        };
    });

    return {
        exportedAt: new Date().toISOString(),
        version: '2.0',
        uid: safeUid,
        isCloudComplete: backupWarnings.length === 0,
        backupWarnings,
        totalGames: games.length,
        totalBooks: books.length,
        preferences: readDiaryPreferencesSnapshot(),
        games,
        books,
        canonicalData,
        nestedData,
        publicData,
    };
}

/**
 * Triggers a browser/webview download of the JSON backup.
 * Supports Capacitor Android via @capacitor/filesystem + @capacitor/share cleanly.
 */
export async function downloadJsonBackup(data, filename) {
    const defaultName = `diary-backup-${getCurrentLocalDateKey()}.json`;
    const finalFilename = filename || defaultName;
    const jsonString = JSON.stringify(data, null, 2);

    if (typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.()) {
        try {
            const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([
                import('@capacitor/filesystem'),
                import('@capacitor/share'),
            ]);
            const documentsPath = `MyDiary/${finalFilename}`;
            let fileUri = '';
            try {
                const saved = await Filesystem.writeFile({
                    path: documentsPath,
                    data: jsonString,
                    directory: Directory.Documents,
                    encoding: Encoding.UTF8,
                    recursive: true,
                });
                fileUri =
                    saved?.uri ||
                    (await Filesystem.getUri({
                        path: documentsPath,
                        directory: Directory.Documents,
                    }))?.uri ||
                    '';
            } catch {
                const cached = await Filesystem.writeFile({
                    path: finalFilename,
                    data: jsonString,
                    directory: Directory.Cache,
                    encoding: Encoding.UTF8,
                });
                fileUri =
                    cached?.uri ||
                    (await Filesystem.getUri({
                        path: finalFilename,
                        directory: Directory.Cache,
                    }))?.uri ||
                    '';
            }

            if (!fileUri) {
                throw new Error('Unable to resolve backup file URI.');
            }

            try {
                await Share.share({
                    title: finalFilename,
                    files: [fileUri],
                    dialogTitle: 'Save or share diary backup',
                });
            } catch (shareErr) {
                if (shareErr?.name === 'AbortError' || /cancel/i.test(String(shareErr?.message || ''))) {
                    return;
                }
                throw shareErr;
            }
            return;
        } catch (nativeErr) {
            if (nativeErr?.name === 'AbortError' || /cancel/i.test(String(nativeErr?.message || ''))) return;
            recordClientError('db.downloadJsonBackup.native', nativeErr);
            console.warn('Native backup share unavailable; falling back to web share/download:', nativeErr);
        }
    }

    // Do not put private diary JSON on the system clipboard or in share-sheet text.
    // Only share a real file; otherwise use the normal download path below.
    if (typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.() && navigator.share && navigator.canShare) {
        try {
            const file = new File([jsonString], finalFilename, { type: 'application/json' });
            if (navigator.canShare({ files: [file] })) {
                await navigator.share({ files: [file], title: finalFilename });
                return;
            }
        } catch (shareErr) {
            if (shareErr.name === 'AbortError') return;
            console.warn('Secure file sharing unavailable; using file download:', shareErr);
        }
    }

    // Standard browser download
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = finalFilename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}
