import { useCallback, useState, useSyncExternalStore } from 'react';
import { doc, onSnapshot, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../lib/firebase.js';
import { getCurrentLocalDateKey } from '../domain/dates.js';
import { reportFirestoreError } from '../lib/permissionDiagnostics.js';
import { recordClientError } from '../lib/errorTelemetry.js';

const GOAL_FIELDS = Object.freeze([
    { key: 'yearlyBooks', max: 1000 },
    { key: 'monthlyBooks', max: 100 },
    { key: 'dailyMinutes', max: 1440 },
    { key: 'weeklyMinutes', max: 10080 },
    { key: 'yearlyGames', max: 1000 },
]);

export const DEFAULT_READING_GOALS = Object.freeze({
    yearlyBooks: 0,
    monthlyBooks: 0,
    dailyMinutes: 0,
    weeklyMinutes: 0,
    yearlyGames: 0,
    history: Object.freeze([]),
    plannedBooksByMonth: Object.freeze({}),
});

const EMPTY_GOALS_SNAPSHOT = Object.freeze({
    goals: DEFAULT_READING_GOALS,
    loading: false,
    error: '',
});

const GOALS_CACHE_IDLE_MS = 90_000;
const goalsCache = new Map();

function sanitizePlannedBooksByMonth(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const clean = {};
    for (const [monthKey, ids] of Object.entries(raw)) {
        if (typeof monthKey !== 'string' || !monthKey.trim()) continue;
        if (!Array.isArray(ids)) continue;
        clean[monthKey.trim()] = [
            ...new Set(ids.map((id) => String(id || '').trim()).filter(Boolean)),
        ];
    }
    return clean;
}

/**
 * Normalizes a Firestore goals document while preserving all standard goal fields,
 * target history, and monthly planned book lists.
 */
export function normalizeReadingGoals(source = {}) {
    const safe = source && typeof source === 'object' ? source : {};
    const numericFields = {};
    for (const field of GOAL_FIELDS) {
        numericFields[field.key] = Math.max(0, Math.min(field.max, Number(safe[field.key]) || 0));
    }
    return {
        ...numericFields,
        history: Array.isArray(safe.history) ? safe.history : [],
        plannedBooksByMonth: sanitizePlannedBooksByMonth(safe.plannedBooksByMonth),
    };
}

/**
 * Pure helper that toggles a bookId inside goals.plannedBooksByMonth[monthKey]
 * without clobbering any existing goal fields or history.
 */
export function computeToggledPlannedBooks(currentGoals, monthKey, bookId) {
    const base = normalizeReadingGoals(currentGoals);
    const cleanMonth = String(monthKey || '').trim();
    const cleanBookId = String(bookId || '').trim();
    if (!cleanMonth || !cleanBookId) return base;

    const existingList = Array.isArray(base.plannedBooksByMonth[cleanMonth])
        ? base.plannedBooksByMonth[cleanMonth]
        : [];
    const exists = existingList.includes(cleanBookId);
    const toggledIds = exists
        ? existingList.filter((id) => id !== cleanBookId)
        : [...existingList, cleanBookId];

    return {
        ...base,
        plannedBooksByMonth: {
            ...base.plannedBooksByMonth,
            [cleanMonth]: toggledIds,
        },
    };
}

/**
 * Pure helper that merges a partial goal update into currentGoals,
 * recording target history if any numeric goal target changed,
 * while preserving plannedBooksByMonth.
 */
export function mergeReadingGoalsUpdate(currentGoals, patch = {}, todayKey = getCurrentLocalDateKey()) {
    const base = normalizeReadingGoals(currentGoals);
    const nextPatch = patch && typeof patch === 'object' ? patch : {};

    const nextNumeric = {};
    let numericChanged = false;
    for (const field of GOAL_FIELDS) {
        const rawVal = Object.prototype.hasOwnProperty.call(nextPatch, field.key)
            ? nextPatch[field.key]
            : base[field.key];
        const clamped = Math.max(0, Math.min(field.max, Number(rawVal) || 0));
        nextNumeric[field.key] = clamped;
        if (clamped !== base[field.key]) numericChanged = true;
    }

    const baseHistory = Array.isArray(nextPatch.history) ? nextPatch.history : base.history;
    const history = numericChanged
        ? [...baseHistory, { date: todayKey, ...nextNumeric }].slice(-60)
        : baseHistory;

    const plannedBooksByMonth = Object.prototype.hasOwnProperty.call(nextPatch, 'plannedBooksByMonth')
        ? sanitizePlannedBooksByMonth(nextPatch.plannedBooksByMonth)
        : base.plannedBooksByMonth;

    return {
        ...base,
        ...nextNumeric,
        history,
        plannedBooksByMonth,
    };
}

function getOrCreateGoalsEntry(uid) {
    let entry = goalsCache.get(uid);
    if (!entry) {
        entry = {
            snapshot: {
                goals: normalizeReadingGoals(DEFAULT_READING_GOALS),
                loading: Boolean(db),
                error: '',
            },
            hasSnapshot: false,
            listeners: new Set(),
            unsub: null,
            idleTimer: null,
        };
        goalsCache.set(uid, entry);
    }
    return entry;
}

function emitGoalsEntry(entry, nextSnapshot) {
    entry.snapshot = nextSnapshot;
    for (const cb of entry.listeners) {
        cb(entry.snapshot);
    }
}

function detachGoalsEntry(uid) {
    const entry = goalsCache.get(uid);
    if (!entry) return;
    if (entry.idleTimer) {
        clearTimeout(entry.idleTimer);
        entry.idleTimer = null;
    }
    if (typeof entry.unsub === 'function') {
        try {
            entry.unsub();
        } catch {
            // ignore cleanup errors
        }
        entry.unsub = null;
    }
    goalsCache.delete(uid);
}

export function clearReadingGoalsHookCache() {
    for (const uid of Array.from(goalsCache.keys())) {
        const entry = goalsCache.get(uid);
        if (entry) entry.listeners.clear();
        detachGoalsEntry(uid);
    }
}

/**
 * Subscribes to users/{uid}/goals/main with shared listener pooling.
 *
 * @param {string} uid
 * @param {(state: { goals: Object, loading: boolean, error: string }) => void} listener
 * @returns {() => void} Unsubscribe function
 */
export function subscribeReadingGoals(uid, listener) {
    if (!uid || typeof listener !== 'function') {
        return () => {};
    }

    const entry = getOrCreateGoalsEntry(uid);

    if (entry.idleTimer) {
        clearTimeout(entry.idleTimer);
        entry.idleTimer = null;
    }

    entry.listeners.add(listener);

    if (entry.hasSnapshot || entry.snapshot.error || !db) {
        queueMicrotask(() => {
            if (entry.listeners.has(listener)) {
                listener(entry.snapshot);
            }
        });
    }

    if (db && !entry.unsub) {
        entry.unsub = onSnapshot(
            doc(db, 'users', uid, 'goals', 'main'),
            (snap) => {
                const data = snap.data() || {};
                entry.hasSnapshot = true;
                emitGoalsEntry(entry, {
                    goals: normalizeReadingGoals(data),
                    loading: false,
                    error: '',
                });
            },
            (err) => {
                reportFirestoreError(err, 'reading goals');
                recordClientError('useReadingGoals.snapshot', err);
                const message =
                    err?.code === 'permission-denied'
                        ? 'Goals are blocked by Firestore permissions. Deploy the owner-only /users/{uid}/goals/{goalId} rule to your Firebase project.'
                        : `Unable to load goals: ${err?.message || 'Unknown error'}`;
                if (typeof entry.unsub === 'function') {
                    try {
                        entry.unsub();
                    } catch {
                        // ignore cleanup errors
                    }
                    entry.unsub = null;
                }
                emitGoalsEntry(entry, {
                    goals: entry.snapshot.goals,
                    loading: false,
                    error: message,
                });
            },
        );
    }

    return () => {
        entry.listeners.delete(listener);
        if (entry.listeners.size === 0 && goalsCache.get(uid) === entry) {
            if (!entry.unsub) {
                goalsCache.delete(uid);
                return;
            }
            entry.idleTimer = setTimeout(() => {
                if (entry.listeners.size === 0 && goalsCache.get(uid) === entry) {
                    detachGoalsEntry(uid);
                }
            }, GOALS_CACHE_IDLE_MS);
        }
    };
}

/**
 * Persists reading goals to users/{uid}/goals/main using merge semantics
 * so existing fields are never clobbered.
 *
 * @param {string} uid
 * @param {Object} nextGoals
 * @returns {Promise<Object>} Normalized saved goals
 */
export async function saveReadingGoals(uid, nextGoals) {
    if (!uid) throw new Error('User ID is required to save reading goals.');
    const normalized = normalizeReadingGoals(nextGoals);

    const entry = goalsCache.get(uid);
    if (entry) {
        emitGoalsEntry(entry, {
            goals: normalized,
            loading: false,
            error: '',
        });
    }

    if (!db) {
        return normalized;
    }

    try {
        await setDoc(
            doc(db, 'users', uid, 'goals', 'main'),
            {
                ...normalized,
                updatedAt: serverTimestamp(),
            },
            { merge: true },
        );
        return normalized;
    } catch (err) {
        reportFirestoreError(err, 'reading goals');
        recordClientError('useReadingGoals.save', err);
        throw err;
    }
}

const getEmptyGoalsSnapshot = () => EMPTY_GOALS_SNAPSHOT;

/**
 * React hook for subscribing to and updating a user's reading goals and monthly planned books.
 *
 * @param {string|null|undefined} uid
 * @returns {{ goals: Object, loading: boolean, saving: boolean, error: string, updateGoals: Function, togglePlannedBook: Function }}
 */
export function useReadingGoals(uid) {
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState('');

    const subscribe = useCallback(
        (onStoreChange) => {
            if (!uid) return () => {};
            return subscribeReadingGoals(uid, () => onStoreChange());
        },
        [uid],
    );

    const getSnapshot = useCallback(() => {
        if (!uid) return EMPTY_GOALS_SNAPSHOT;
        return getOrCreateGoalsEntry(uid).snapshot;
    }, [uid]);

    const snapshot = useSyncExternalStore(subscribe, getSnapshot, getEmptyGoalsSnapshot);

    const updateGoals = useCallback(async (patch) => {
        if (!uid) return null;
        setSaving(true);
        setSaveError('');
        const latest = goalsCache.get(uid)?.snapshot.goals || DEFAULT_READING_GOALS;
        const nextGoals = mergeReadingGoalsUpdate(latest, patch);
        try {
            return await saveReadingGoals(uid, nextGoals);
        } catch (err) {
            setSaveError(
                err?.code === 'permission-denied'
                    ? 'Cannot save goals: Firestore rules do not allow writing /users/{uid}/goals/main.'
                    : `Could not save goals: ${err?.message || 'Unknown error'}`,
            );
            throw err;
        } finally {
            setSaving(false);
        }
    }, [uid]);

    const togglePlannedBook = useCallback(async (monthKey, bookId) => {
        if (!uid || !monthKey || !bookId) return null;
        setSaving(true);
        setSaveError('');
        const latest = goalsCache.get(uid)?.snapshot.goals || DEFAULT_READING_GOALS;
        const nextGoals = computeToggledPlannedBooks(latest, monthKey, bookId);
        try {
            return await saveReadingGoals(uid, nextGoals);
        } catch (err) {
            setSaveError(
                err?.code === 'permission-denied'
                    ? 'Cannot save planned books: Firestore rules do not allow writing /users/{uid}/goals/main.'
                    : `Could not save planned books: ${err?.message || 'Unknown error'}`,
            );
            throw err;
        } finally {
            setSaving(false);
        }
    }, [uid]);

    return {
        goals: snapshot.goals,
        loading: snapshot.loading,
        saving,
        error: saveError || snapshot.error,
        updateGoals,
        togglePlannedBook,
    };
}

export default useReadingGoals;
