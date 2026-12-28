let defaultDoc,
    defaultSetDoc,
    defaultGetDoc,
    defaultDeleteDoc,
    defaultCollection,
    defaultOnSnapshot,
    defaultGetDocs,
    defaultQuery,
    defaultWhere,
    defaultOrderBy,
    defaultLimit;
try {
    const firestore = await import('firebase/firestore');
    defaultDoc = firestore.doc;
    defaultSetDoc = firestore.setDoc;
    defaultGetDoc = firestore.getDoc;
    defaultDeleteDoc = firestore.deleteDoc;
    defaultCollection = firestore.collection;
    defaultOnSnapshot = firestore.onSnapshot;
    defaultGetDocs = firestore.getDocs;
    defaultQuery = firestore.query;
    defaultWhere = firestore.where;
    defaultOrderBy = firestore.orderBy;
    defaultLimit = firestore.limit;
} catch {
    // Allows running unit tests with mock firestoreOps when firebase package is not installed
}

import {
    validateLibraryItem,
    validateAttempt,
    validateSession,
    validateHistoricalAggregate,
    validateJournalEntry,
} from '../validators.js';
import { toPublicShelfItem, toPublicHighlight } from '../publicProjection.js';
import { isValidId } from '../id.js';
import { determineSyncState } from './syncStatus.js';

const DELETED_IDS_STORAGE_KEY = 'diary_deleted_ids_v1';

/**
 * Safely reads tombstoned document IDs from localStorage when available.
 * Safe in Node/SSR environments where localStorage is absent.
 */
export function readLocalDeletedIds() {
    if (typeof localStorage === 'undefined') return new Set();
    try {
        const raw = localStorage.getItem(DELETED_IDS_STORAGE_KEY);
        if (!raw) return new Set();
        const parsed = JSON.parse(raw);
        return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
    } catch {
        return new Set();
    }
}

/**
 * Filters out any session whose ID is present in the tombstoned deleted IDs set.
 */
export function filterDeletedSessions(sessions, deletedIds = readLocalDeletedIds()) {
    if (!Array.isArray(sessions) || sessions.length === 0) return [];
    if (!deletedIds || deletedIds.size === 0) return sessions;
    return sessions.filter((s) => s && !deletedIds.has(String(s.id)));
}

/**
 * Resolves a session's parent library item and safe navigation link.
 * Never returns a clickable book/game detail URL when the parent item
 * no longer exists in the user's current library.
 */
export function resolveSessionMediaLink(session, { bookMap, gameMap, libraryLoaded = true } = {}) {
    if (!session) {
        return {
            mediaType: 'book',
            mediaId: null,
            item: null,
            exists: false,
            isOrphan: false,
            title: 'Reading Session',
            detailUrl: null,
        };
    }

    const rawMediaId =
        session.libraryItemId ??
        session.itemId ??
        session.mediaId ??
        session.bookId ??
        session.gameId ??
        null;
    const mediaId = rawMediaId != null && String(rawMediaId).trim() !== '' ? String(rawMediaId) : null;
    const bookItem = mediaId && bookMap ? bookMap.get(mediaId) || null : null;
    const gameItem = mediaId && gameMap ? gameMap.get(mediaId) || null : null;

    const isBook = session.mediaType
        ? session.mediaType === 'book'
        : Boolean(
              bookItem ||
                  session.fromPage !== undefined ||
                  session.startPage !== undefined ||
                  session.pagesRead !== undefined
          );
    const mediaType = isBook ? 'book' : 'game';
    const item = isBook ? bookItem : gameItem;
    const exists = Boolean(item);
    const isOrphan = Boolean(mediaId && libraryLoaded && !exists);
    const title = item?.title || session.itemTitle || (isBook ? 'Reading Session' : 'Game Session');
    const detailUrl =
        mediaId && exists ? `/app/${isBook ? 'books' : 'games'}/${encodeURIComponent(mediaId)}` : null;

    return {
        mediaType,
        mediaId,
        item,
        exists,
        isOrphan,
        title,
        detailUrl,
    };
}

/**
 * Creates the canonical v2 DiaryRepository bound to a verified owner UID.
 * Enforces pure validation, Firestore subcollection paths, and sync metadata.
 *
 * @param {object} params
 * @param {object} params.db - Firestore instance
 * @param {string} params.uid - Verified owner UID
 * @param {object} [params.firestoreOps] - Optional injection for testing mocks
 * @returns {object} DiaryRepository interface
 */
export function createDiaryRepository({ db, uid, firestoreOps = {} }) {
    if (!uid || typeof uid !== 'string' || uid.trim() === '') {
        throw new Error('A valid owner UID is required to access DiaryRepository (SEC-01).');
    }

    const trimmedUid = uid.trim();
    const docFn = firestoreOps.doc || defaultDoc;
    const setDocFn = firestoreOps.setDoc || defaultSetDoc;
    const getDocFn = firestoreOps.getDoc || defaultGetDoc;
    const deleteDocFn = firestoreOps.deleteDoc || defaultDeleteDoc;
    const collectionFn = firestoreOps.collection || defaultCollection;
    const onSnapshotFn = firestoreOps.onSnapshot || defaultOnSnapshot;
    const getDocsFn = firestoreOps.getDocs || defaultGetDocs;
    const hasMockCollection = Boolean(firestoreOps.store || firestoreOps.collection);
    const queryFn = firestoreOps.query || (hasMockCollection ? null : defaultQuery);
    const whereFn = firestoreOps.where || (hasMockCollection ? null : defaultWhere);
    const orderByFn = firestoreOps.orderBy || (hasMockCollection ? null : defaultOrderBy);
    const limitFn = firestoreOps.limit || (hasMockCollection ? null : defaultLimit);

    const buildCollectionQuery = (colRef, filter = {}) => {
        if (!queryFn) return colRef;
        const constraints = [];
        if (filter.orderBy && orderByFn) {
            const [field, direction = 'desc'] = Array.isArray(filter.orderBy)
                ? filter.orderBy
                : [filter.orderBy, 'desc'];
            if (field) constraints.push(orderByFn(field, direction));
        }
        const maxResults = Number(filter.limit);
        if (maxResults > 0 && limitFn) {
            constraints.push(limitFn(maxResults));
        }
        return constraints.length > 0 ? queryFn(colRef, ...constraints) : colRef;
    };

    let currentSyncState = {
        isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
        hasPendingWrites: false,
        error: null,
    };

    return {
        get uid() {
            return trimmedUid;
        },

        getSyncStatus() {
            return {
                ...currentSyncState,
                state: determineSyncState(currentSyncState),
            };
        },

        /**
         * Saves a canonical LibraryItem (book or game).
         */
        async saveLibraryItem(item) {
            const validation = validateLibraryItem(item);
            if (!validation.valid) {
                throw new Error(`Validation failed for LibraryItem: ${validation.errors.join('; ')}`);
            }

            const docRef = docFn(db, 'users', trimmedUid, 'libraryItems', item.id);
            await setDocFn(docRef, item);
            return { success: true, id: item.id };
        },

        /**
         * Fetches a canonical LibraryItem by ID.
         */
        async getLibraryItem(id) {
            if (!isValidId(id)) return null;
            const docRef = docFn(db, 'users', trimmedUid, 'libraryItems', id);
            const snap = await getDocFn(docRef);
            return snap.exists() ? snap.data() : null;
        },

        /**
         * Deletes a canonical LibraryItem by ID.
         */
        async deleteLibraryItem(id) {
            if (!isValidId(id)) throw new Error('Invalid item ID.');
            const docRef = docFn(db, 'users', trimmedUid, 'libraryItems', id);
            await deleteDocFn(docRef);
            return { success: true, id };
        },

        /**
         * Subscribes to real-time LibraryItem collection updates.
         */
        observeLibraryItems(filter = {}, callback) {
            const colRef = collectionFn(db, 'users', trimmedUid, 'libraryItems');
            const target = buildCollectionQuery(colRef, filter);
            return onSnapshotFn(target, (snapshot) => {
                const hasPendingWrites = Boolean(snapshot.metadata?.hasPendingWrites);
                const fromCache = Boolean(snapshot.metadata?.fromCache);

                currentSyncState.hasPendingWrites = hasPendingWrites;

                let items = snapshot.docs.map((d) => (typeof d.data === 'function' ? d.data() : d));
                if (filter.mediaType) {
                    items = items.filter((i) => i.mediaType === filter.mediaType);
                }
                if (filter.status) {
                    items = items.filter((i) => i.status === filter.status);
                }
                const maxResults = Number(filter.limit);
                if (maxResults > 0 && !(queryFn && limitFn)) {
                    items = items.slice(0, maxResults);
                }

                callback({
                    items,
                    metadata: { hasPendingWrites, fromCache },
                });
            });
        },

        /**
         * Creates or updates a canonical Attempt.
         */
        async createAttempt(attempt) {
            const validation = validateAttempt(attempt);
            if (!validation.valid) {
                throw new Error(`Validation failed for Attempt: ${validation.errors.join('; ')}`);
            }

            const docRef = docFn(db, 'users', trimmedUid, 'attempts', attempt.id);
            await setDocFn(docRef, attempt);
            return { success: true, id: attempt.id };
        },

        /**
         * Creates a canonical Session (timed or manual).
         */
        async createSession(session) {
            const validation = validateSession(session);
            if (!validation.valid) {
                throw new Error(`Validation failed for Session: ${validation.errors.join('; ')}`);
            }

            const docRef = docFn(db, 'users', trimmedUid, 'sessions', session.id);
            const writePromise = setDocFn(docRef, session);
            if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                writePromise.catch((err) => {
                    console.warn('Offline canonical session write deferred:', err?.message || err);
                });
                return { success: true, id: session.id, queuedOffline: true };
            }
            await writePromise;
            return { success: true, id: session.id };
        },

        /**
         * Subscribes to real-time canonical sessions at users/{uid}/sessions.
         */
        observeSessions(filter = {}, callback, onError) {
            const colRef = collectionFn(db, 'users', trimmedUid, 'sessions');
            const target = buildCollectionQuery(colRef, filter);
            return onSnapshotFn(
                target,
                (snapshot) => {
                    const hasPendingWrites = Boolean(snapshot.metadata?.hasPendingWrites);
                    const fromCache = Boolean(snapshot.metadata?.fromCache);

                    currentSyncState.hasPendingWrites = hasPendingWrites;

                    let sessions = snapshot.docs.map((d) => {
                        const data = typeof d.data === 'function' ? d.data() : d;
                        return data && !data.id && d.id ? { ...data, id: d.id } : data;
                    });
                    sessions = filterDeletedSessions(sessions);
                    if (filter.mediaType) {
                        sessions = sessions.filter((s) => s.mediaType === filter.mediaType);
                    }
                    if (filter.libraryItemId) {
                        sessions = sessions.filter(
                            (s) => s.libraryItemId === filter.libraryItemId || s.itemId === filter.libraryItemId
                        );
                    }
                    const maxResults = Number(filter.limit);
                    if (maxResults > 0 && !(queryFn && limitFn)) {
                        sessions = sessions.slice(0, maxResults);
                    }

                    callback({
                        sessions,
                        metadata: { hasPendingWrites, fromCache },
                    });
                },
                onError
            );
        },

        /**
         * Fetches all canonical sessions for a specific library item.
         */
        async getSessionsForItem(itemId) {
            if (!isValidId(itemId)) return [];
            let docs = [];
            if (firestoreOps.store && !firestoreOps.getDocs) {
                const prefix = `users/${trimmedUid}/sessions`;
                docs = Array.from(firestoreOps.store.entries())
                    .filter(([p]) => p.startsWith(prefix))
                    .map(([, data]) => data);
            } else {
                const colRef = collectionFn(db, 'users', trimmedUid, 'sessions');
                let target = colRef;
                if (!firestoreOps.store && queryFn && whereFn) {
                    const constraints = [whereFn('libraryItemId', '==', itemId)];
                    if (limitFn) constraints.push(limitFn(250));
                    target = queryFn(colRef, ...constraints);
                }
                const snap = await getDocsFn(target);
                docs = snap.docs.map((d) => (typeof d.data === 'function' ? d.data() : d));
            }
            return filterDeletedSessions(docs).filter(
                (s) => s.libraryItemId === itemId || s.itemId === itemId
            );
        },

        /**
         * Fetches all canonical reading/playthrough attempts for a specific library item,
         * sorted by ordinal ascending.
         */
        async getAttemptsForItem(itemId) {
            if (!isValidId(itemId)) return [];
            let docs = [];
            if (firestoreOps.store && !firestoreOps.getDocs) {
                const prefix = `users/${trimmedUid}/attempts/`;
                docs = Array.from(firestoreOps.store.entries())
                    .filter(([p]) => p.startsWith(prefix))
                    .map(([p, data]) => ({ id: p.slice(prefix.length), ...data }));
            } else {
                const colRef = collectionFn(db, 'users', trimmedUid, 'attempts');
                let target = colRef;
                if (!firestoreOps.store && queryFn && whereFn) {
                    const constraints = [whereFn('libraryItemId', '==', itemId)];
                    if (limitFn) constraints.push(limitFn(100));
                    target = queryFn(colRef, ...constraints);
                }
                const snap = await getDocsFn(target);
                docs = snap.docs.map((d) => {
                    const data = typeof d.data === 'function' ? d.data() : d;
                    return data && !data.id && d.id ? { ...data, id: d.id } : data;
                });
            }
            return docs
                .filter((a) => a && a.libraryItemId === itemId)
                .sort((a, b) => (Number(a.ordinal) || 0) - (Number(b.ordinal) || 0));
        },

        /**
         * Deletes a canonical Session by ID.
         */
        async deleteSession(sessionId) {
            if (!isValidId(sessionId)) throw new Error('Invalid session ID.');
            const docRef = docFn(db, 'users', trimmedUid, 'sessions', sessionId);
            const deletePromise = deleteDocFn(docRef);
            if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                deletePromise.catch((err) => {
                    console.warn('Offline canonical session delete deferred:', err?.message || err);
                });
                return { success: true, id: sessionId, queuedOffline: true };
            }
            await deletePromise;
            return { success: true, id: sessionId };
        },

        /** Snapshot used only for a user-approved Bookmory migration preview. */
        async getImportState() {
            const fetchCollection = async (name) => {
                if (firestoreOps.store && !firestoreOps.getDocs) {
                    const prefix = `users/${trimmedUid}/${name}/`;
                    return Array.from(firestoreOps.store.entries())
                        .filter(([p]) => p.startsWith(prefix))
                        .map(([p, data]) => ({ id: p.slice(prefix.length), ...data }));
                }
                const result = await getDocsFn(collectionFn(db, 'users', trimmedUid, name));
                return result.docs.map((item) => ({
                    id: item.id,
                    ...(typeof item.data === 'function' ? item.data() : item),
                }));
            };
            const [libraryItems, legacyBooks, attempts, sessions, historicalAggregates, journalEntries] = await Promise.all([
                fetchCollection('libraryItems'),
                fetchCollection('books').catch(() => []),
                fetchCollection('attempts'),
                fetchCollection('sessions'),
                fetchCollection('historicalAggregates'),
                fetchCollection('journalEntries'),
            ]);
            const mergedItems = new Map();
            for (const book of legacyBooks) {
                if (!book?.id) continue;
                mergedItems.set(String(book.id), { ...book });
            }
            for (const item of libraryItems) {
                if (!item?.id) continue;
                const key = String(item.id);
                const legacy = mergedItems.get(key);
                if (!legacy) {
                    mergedItems.set(key, { ...item });
                } else {
                    mergedItems.set(key, {
                        ...legacy,
                        ...item,
                        cover: item.cover || legacy.cover || '',
                        coverId: item.coverId ?? legacy.coverId ?? null,
                        olKey: item.olKey || legacy.olKey || '',
                        favorite: Boolean(item.favorite || legacy.favorite),
                        wishlist: Boolean(item.wishlist || legacy.wishlist),
                    });
                }
            }
            return {
                items: Array.from(mergedItems.values()),
                attempts,
                sessions,
                historicalAggregates,
                journalEntries,
            };
        },

        observeHistoricalAggregates(callback, onError) {
            return onSnapshotFn(collectionFn(db, 'users', trimmedUid, 'historicalAggregates'),
                (snapshot) => callback(snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))),
                onError);
        },

        /**
         * Creates a HistoricalAggregate (isDailySession strictly false).
         */
        async createHistoricalAggregate(aggregate) {
            const validation = validateHistoricalAggregate(aggregate);
            if (!validation.valid) {
                throw new Error(`Validation failed for HistoricalAggregate: ${validation.errors.join('; ')}`);
            }

            const docRef = docFn(db, 'users', trimmedUid, 'historicalAggregates', aggregate.id);
            await setDocFn(docRef, aggregate);
            return { success: true, id: aggregate.id };
        },

        /**
         * Creates a JournalEntry (strictly private).
         */
        async createJournalEntry(entry) {
            const validation = validateJournalEntry(entry);
            if (!validation.valid) {
                throw new Error(`Validation failed for JournalEntry: ${validation.errors.join('; ')}`);
            }

            const docRef = docFn(db, 'users', trimmedUid, 'journalEntries', entry.id);
            await setDocFn(docRef, entry);
            return { success: true, id: entry.id };
        },

        /**
         * Subscribes to JournalEntry collection updates.
         */
        observeJournalEntries(filter = {}, callback) {
            const colRef = collectionFn(db, 'users', trimmedUid, 'journalEntries');
            const target = buildCollectionQuery(colRef, filter);
            return onSnapshotFn(target, (snapshot) => {
                let entries = snapshot.docs.map((d) => (typeof d.data === 'function' ? d.data() : d));
                if (filter.linkedMediaId) {
                    entries = entries.filter((e) => e.linkedMediaId === filter.linkedMediaId);
                }
                const maxResults = Number(filter.limit);
                if (maxResults > 0 && !(queryFn && limitFn)) {
                    entries = entries.slice(0, maxResults);
                }
                callback({
                    entries,
                    metadata: {
                        hasPendingWrites: Boolean(snapshot.metadata?.hasPendingWrites),
                        fromCache: Boolean(snapshot.metadata?.fromCache),
                    },
                });
            });
        },

        /**
         * Deletes a JournalEntry by ID.
         */
        async deleteJournalEntry(id) {
            if (!isValidId(id)) throw new Error('Invalid journal entry ID.');
            const docRef = docFn(db, 'users', trimmedUid, 'journalEntries', id);
            await deleteDocFn(docRef);
            return { success: true, id };
        },

        /**
         * Publishes a sanitized snapshot of a library item to the public shelf.
         * Path: publicProfiles/{uid}/shelf/{id}
         */
        async publishLibraryItem(item, options = {}) {
            if (!item || !isValidId(item.id)) throw new Error('Invalid item to publish.');
            const sanitized = toPublicShelfItem(item, options);
            const docRef = docFn(db, 'publicProfiles', trimmedUid, 'shelf', item.id);
            await setDocFn(docRef, sanitized);
            return { success: true, id: item.id, item: sanitized };
        },

        /**
         * Unpublishes a library item from the public shelf.
         */
        async unpublishLibraryItem(id) {
            if (!isValidId(id)) throw new Error('Invalid item ID to unpublish.');
            const docRef = docFn(db, 'publicProfiles', trimmedUid, 'shelf', id);
            await deleteDocFn(docRef);
            return { success: true, id };
        },

        /**
         * Publishes a sanitized highlight / quote.
         * Path: publicProfiles/{uid}/highlights/{id}
         */
        async publishHighlight(entry, options = {}) {
            if (!entry || !isValidId(entry.id)) throw new Error('Invalid highlight entry to publish.');
            const sanitized = toPublicHighlight(entry, options);
            const docRef = docFn(db, 'publicProfiles', trimmedUid, 'highlights', entry.id);
            await setDocFn(docRef, sanitized);
            return { success: true, id: entry.id, highlight: sanitized };
        },

        /**
         * Unpublishes a highlight.
         */
        async unpublishHighlight(id) {
            if (!isValidId(id)) throw new Error('Invalid highlight ID to unpublish.');
            const docRef = docFn(db, 'publicProfiles', trimmedUid, 'highlights', id);
            await deleteDocFn(docRef);
            return { success: true, id };
        },
    };
}
