import { db } from '../lib/firebase.js';
import { collection, onSnapshot } from 'firebase/firestore';
import fallbackBooks from '../data/books.js';
import { recordClientError } from '../lib/errorTelemetry.js';

const PUBLIC_POOL_IDLE_MS = 30_000;
const publicShelfPools = new Map();
const publicHighlightsPools = new Map();

function normalizeOwnerUid(ownerUid) {
    if (typeof ownerUid !== 'string') return '';
    return ownerUid.trim();
}

function subscribePublicCollection(pools, collectionName, safeUid, onUpdate, onError, label) {
    let pool = pools.get(safeUid);
    if (!pool) {
        pool = {
            subscribers: new Set(),
            items: null,
            unsub: null,
            idleTimer: null,
            disposed: false,
            dispose: null,
        };
        pool.dispose = () => {
            if (pool.disposed) return;
            pool.disposed = true;
            if (pool.idleTimer) {
                clearTimeout(pool.idleTimer);
                pool.idleTimer = null;
            }
            const unsub = pool.unsub;
            pool.unsub = null;
            pool.items = null;
            pool.subscribers.clear();
            if (pools.get(safeUid) === pool) pools.delete(safeUid);
            if (typeof unsub === 'function') unsub();
        };
        pools.set(safeUid, pool);
    }

    if (pool.idleTimer) {
        clearTimeout(pool.idleTimer);
        pool.idleTimer = null;
    }

    const subscriber = { onUpdate, onError };
    pool.subscribers.add(subscriber);

    if (pool.items !== null) {
        onUpdate(pool.items);
    } else {
        onUpdate([]);
        if (!pool.unsub) {
            try {
                pool.unsub = onSnapshot(
                    collection(db, 'publicProfiles', safeUid, collectionName),
                    (snapshot) => {
                        if (pool.disposed) return;
                        const nextItems = snapshot.docs.map((record) => ({ id: record.id, ...record.data() }));
                        pool.items = nextItems;
                        pool.subscribers.forEach((sub) => sub.onUpdate(nextItems));
                    },
                    (error) => {
                        // Never substitute private or stale cached records after a permission error.
                        const activeSubscribers = Array.from(pool.subscribers);
                        pool.items = null;
                        pool.dispose();
                        activeSubscribers.forEach((sub) => {
                            sub.onUpdate([]);
                            sub.onError(error);
                        });
                        recordClientError('public_shelf.snapshot', error, { collection: collectionName, label });
                    }
                );
            } catch (error) {
                recordClientError('public_shelf.subscribe', error, { collection: collectionName, label });
                pool.items = null;
                pool.dispose();
                onError(error);
                return () => {};
            }
        }
    }

    let subscribed = true;
    return () => {
        if (!subscribed) return;
        subscribed = false;
        if (pool.disposed) return;
        pool.subscribers.delete(subscriber);
        if (pool.subscribers.size === 0 && !pool.idleTimer) {
            pool.idleTimer = setTimeout(() => {
                if (pool.subscribers.size === 0) {
                    pool.dispose();
                }
            }, PUBLIC_POOL_IDLE_MS);
        }
    };
}

/**
 * Public portfolio data reads from the Firestore publicProfiles projection when Firebase is configured.
 * When Firebase is unconfigured, it gracefully falls back to compiled public records (fallbackBooks).
 * Never use owner browser storage, private collections, or private stores as an automatic substitute.
 */
export function observePublicShelf(ownerUid, onUpdate, onError = () => {}) {
    if (typeof onUpdate !== 'function') return () => {};
    const safeOnError = typeof onError === 'function' ? onError : () => {};
    const safeUid = normalizeOwnerUid(ownerUid);
    if (!db || !safeUid) {
        onUpdate(fallbackBooks);
        return () => {};
    }
    return subscribePublicCollection(
        publicShelfPools,
        'shelf',
        safeUid,
        onUpdate,
        safeOnError,
        'Public shelf'
    );
}

export function observePublicHighlights(ownerUid, onUpdate, onError = () => {}) {
    if (typeof onUpdate !== 'function') return () => {};
    const safeOnError = typeof onError === 'function' ? onError : () => {};
    const safeUid = normalizeOwnerUid(ownerUid);
    if (!db || !safeUid) {
        onUpdate([]);
        safeOnError(new Error('Public highlights unavailable: Firebase is not configured.'));
        return () => {};
    }
    return subscribePublicCollection(
        publicHighlightsPools,
        'highlights',
        safeUid,
        onUpdate,
        safeOnError,
        'Public highlights'
    );
}
