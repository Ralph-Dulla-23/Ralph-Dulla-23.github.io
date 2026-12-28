import { useSyncExternalStore } from 'react';
import { useAuth } from '../context/AuthContext';
import { getDiaryRepository } from '../lib/db';
import { reportFirestoreError } from '../lib/permissionDiagnostics.js';

const HISTORY_FEED_IDLE_MS = 90_000;
const EMPTY_HISTORY_SNAPSHOT = Object.freeze({
  aggregates: Object.freeze([]),
  error: null,
  loading: false,
});
const historyFeeds = new Map();

function createHistoryFeed(uid) {
  let snapshot = { aggregates: EMPTY_HISTORY_SNAPSHOT.aggregates, error: null, loading: true };
  let unsubscribe = null;
  let disposeTimer = null;
  const listeners = new Set();

  const emit = (next) => {
    snapshot = next;
    listeners.forEach((listener) => listener());
  };

  const connect = () => {
    if (unsubscribe) return;
    try {
      unsubscribe = getDiaryRepository(uid).observeHistoricalAggregates(
        (aggregates) => emit({
          aggregates: Array.isArray(aggregates) ? aggregates : [],
          error: null,
          loading: false,
        }),
        (error) => {
          reportFirestoreError(error, 'historical aggregates');
          emit({ ...snapshot, error, loading: false });
        },
      );
    } catch (error) {
      reportFirestoreError(error, 'historical aggregates');
      emit({ ...snapshot, error, loading: false });
    }
  };

  const feed = {
    snapshot: () => snapshot,
    subscribe: (listener) => {
      if (disposeTimer) {
        clearTimeout(disposeTimer);
        disposeTimer = null;
      }
      listeners.add(listener);
      if (listeners.size === 1) connect();
      return () => {
        if (!listeners.delete(listener)) return;
        if (!listeners.size) {
          disposeTimer = setTimeout(() => {
            if (listeners.size) return;
            unsubscribe?.();
            unsubscribe = null;
            if (historyFeeds.get(uid) === feed) historyFeeds.delete(uid);
          }, HISTORY_FEED_IDLE_MS);
        }
      };
    },
    clear: () => {
      if (disposeTimer) clearTimeout(disposeTimer);
      disposeTimer = null;
      unsubscribe?.();
      unsubscribe = null;
      listeners.clear();
      snapshot = EMPTY_HISTORY_SNAPSHOT;
    },
  };

  return feed;
}

function getHistoryFeed(uid) {
  if (!uid) return null;
  if (!historyFeeds.has(uid)) {
    historyFeeds.set(uid, createHistoryFeed(uid));
  }
  return historyFeeds.get(uid);
}

export function clearBookmoryHistoryFeeds() {
  for (const feed of historyFeeds.values()) feed.clear();
  historyFeeds.clear();
}

const noopSubscribe = () => () => {};
const getEmptyHistorySnapshot = () => EMPTY_HISTORY_SNAPSHOT;

/** Owner-only Firestore historical aggregate subscription (never generates calendar days). */
export function useBookmoryHistory() {
  const { user } = useAuth();
  const feed = getHistoryFeed(user?.uid);
  return useSyncExternalStore(
    feed ? feed.subscribe : noopSubscribe,
    feed ? feed.snapshot : getEmptyHistorySnapshot,
    getEmptyHistorySnapshot,
  );
}
