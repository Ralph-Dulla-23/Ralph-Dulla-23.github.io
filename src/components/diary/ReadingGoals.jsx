/* eslint-disable react-refresh/only-export-components */
import React, { useEffect, useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import { doc, onSnapshot, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../context/AuthContext';
import { toLocalDateKey, getCurrentLocalDateKey } from '../../domain/dates';
import { normalizeBookStatus, normalizeGameStatus } from '../../domain/status';
import { reportFirestoreError } from '../../lib/permissionDiagnostics';
import { recordClientError } from '../../lib/errorTelemetry';

const fields = [
  { key: 'yearlyBooks', label: 'Books this year', max: 1000 },
  { key: 'monthlyBooks', label: 'Books this month', max: 100 },
  { key: 'dailyMinutes', label: 'Daily reading minutes', max: 1440 },
  { key: 'weeklyMinutes', label: 'Weekly reading minutes', max: 10080 },
  { key: 'yearlyGames', label: 'Games this year', max: 1000 },
];
const defaults = Object.fromEntries(fields.map((f) => [f.key, 0]));

const GOALS_CACHE_IDLE_MS = 90_000;
const goalsCache = new Map();

function extractGoalFields(source = {}) {
  return Object.fromEntries(fields.map((f) => [f.key, Math.max(0, Number(source[f.key]) || 0)]));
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
      // ignore cleanup error
    }
    entry.unsub = null;
  }
  goalsCache.delete(uid);
}

export function clearReadingGoalsCache() {
  for (const uid of Array.from(goalsCache.keys())) {
    const entry = goalsCache.get(uid);
    if (entry) entry.listeners.clear();
    detachGoalsEntry(uid);
  }
}

function subscribeReadingGoals(uid, listener) {
  let entry = goalsCache.get(uid);
  if (!entry) {
    entry = {
      stored: { ...defaults, history: [] },
      available: false,
      error: '',
      hasSnapshot: false,
      listeners: new Set(),
      unsub: null,
      idleTimer: null,
    };
    goalsCache.set(uid, entry);
  }

  if (entry.idleTimer) {
    clearTimeout(entry.idleTimer);
    entry.idleTimer = null;
  }

  entry.listeners.add(listener);

  const notify = () => {
    const snapshot = {
      stored: entry.stored,
      available: entry.available,
      error: entry.error,
    };
    for (const cb of entry.listeners) {
      cb(snapshot);
    }
  };

  if (entry.hasSnapshot || entry.error) {
    queueMicrotask(() => {
      if (entry.listeners.has(listener)) {
        listener({
          stored: entry.stored,
          available: entry.available,
          error: entry.error,
        });
      }
    });
  }

  if (!entry.unsub) {
    entry.unsub = onSnapshot(
      doc(db, 'users', uid, 'goals', 'main'),
      (snap) => {
        const data = snap.data() || {};
        const next = extractGoalFields(data);
        entry.stored = { ...next, history: Array.isArray(data.history) ? data.history : [] };
        entry.available = true;
        entry.error = '';
        entry.hasSnapshot = true;
        notify();
      },
      (err) => {
        reportFirestoreError(err, 'reading goals');
        recordClientError('ReadingGoals.snapshot', err);
        entry.error =
          err.code === 'permission-denied'
            ? 'Goals are blocked by Firestore permissions. Deploy the owner-only /users/{uid}/goals/{goalId} rule to your Firebase project.'
            : `Unable to load goals: ${err.message}`;
        entry.available = false;
        if (typeof entry.unsub === 'function') {
          try {
            entry.unsub();
          } catch {
            // ignore cleanup error
          }
          entry.unsub = null;
        }
        notify();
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

function GoalProgress({ title, value, target, unit }) {
  const percent = target > 0 ? Math.min(100, Math.round((value / target) * 100)) : 0;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
        <span style={{ color: 'var(--t-muted)' }}>{title}</span>
        <span className="font-bold diary-tabular">
          {value} / {target || '—'} {unit}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full" style={{ background: 'rgba(127, 110, 95, 0.22)' }}>
        <div
          className="h-full w-full rounded-full motion-safe:transition-transform motion-safe:duration-300"
          style={{
            transform: `scaleX(${percent / 100})`,
            transformOrigin: 'left',
            background: 'var(--t-accent)',
          }}
        />
      </div>
    </div>
  );
}
GoalProgress.propTypes = { title: PropTypes.string.isRequired, value: PropTypes.number.isRequired, target: PropTypes.number.isRequired, unit: PropTypes.string.isRequired };

function startOfWeek(today) {
  const date = new Date(`${today}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

function getProgress(books, games, sessions, today) {
  const y = today.slice(0, 4);
  const m = today.slice(0, 7);
  const w = startOfWeek(today);
  const finishes = (books || []).filter((b) => normalizeBookStatus(b.status) === 'completed').map((b) => toLocalDateKey(b.finishedOn || b.completedOn));
  const gameFinishes = (games || []).filter((g) => normalizeGameStatus(g.status) === 'completed').map((g) => toLocalDateKey(g.finishedOn || g.completedOn || g.dateFinished));
  const reading = (sessions || [])
    .filter((s) => s?.mediaType !== 'game' && s?.source !== 'bookmory' && s?.isDailySession !== false && !/^bookmory_/i.test(String(s?.id || '')))
    .map((s) => ({
      date: toLocalDateKey(s.date || s.startedAt),
      mins: Math.max(0, s.activeSeconds != null ? Number(s.activeSeconds) / 60 : s.durationSeconds != null ? Number(s.durationSeconds) / 60 : Number(s.minutes) || 0),
    }));
  return {
    yearlyBooks: finishes.filter((d) => d?.startsWith(y)).length,
    monthlyBooks: finishes.filter((d) => d?.startsWith(m)).length,
    dailyMinutes: Math.round(reading.filter((s) => s.date === today).reduce((n, s) => n + s.mins, 0)),
    weeklyMinutes: Math.round(reading.filter((s) => s.date >= w && s.date <= today).reduce((n, s) => n + s.mins, 0)),
    yearlyGames: gameFinishes.filter((d) => d?.startsWith(y)).length,
  };
}

export default function ReadingGoals({ books, sessions, games = [] }) {
  const { user } = useAuth();
  const warmEntry = user?.uid ? goalsCache.get(user.uid) : null;
  const [stored, setStored] = useState(() => warmEntry?.stored || { ...defaults, history: [] });
  const [draft, setDraft] = useState(() => (warmEntry?.stored ? extractGoalFields(warmEntry.stored) : defaults));
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(() => warmEntry?.error || '');
  const [retry, setRetry] = useState(0);
  const [available, setAvailable] = useState(() => Boolean(warmEntry?.available));

  const isWarm = Boolean(user?.uid && goalsCache.has(user.uid));
  const shouldSubscribe = expanded || isWarm;

  useEffect(() => {
    if (!db || !user?.uid || !shouldSubscribe) return undefined;
    return subscribeReadingGoals(user.uid, (state) => {
      setStored(state.stored);
      setDraft(extractGoalFields(state.stored));
      setAvailable(state.available);
      setError(state.error);
    });
  }, [user?.uid, shouldSubscribe, retry]);

  const progress = useMemo(() => getProgress(books, games, sessions, getCurrentLocalDateKey()), [books, games, sessions]);

  const save = async (e) => {
    e.preventDefault();
    if (!user?.uid || !db) return;
    setLoading(true);
    setError('');
    const next = Object.fromEntries(fields.map((f) => [f.key, Math.max(0, Math.min(f.max, Number(draft[f.key]) || 0))]));
    const changed = fields.some((f) => next[f.key] !== stored[f.key]);
    const history = changed ? [...(stored.history || []), { date: getCurrentLocalDateKey(), ...next }].slice(-60) : stored.history || [];
    try {
      await setDoc(doc(db, 'users', user.uid, 'goals', 'main'), { ...next, history, updatedAt: serverTimestamp() }, { merge: true });
    } catch (err) {
      reportFirestoreError(err, 'reading goals');
      recordClientError('ReadingGoals.save', err);
      setError(
        err.code === 'permission-denied'
          ? 'Cannot save goals: Firestore rules do not allow writing /users/{uid}/goals/main.'
          : `Could not save goals: ${err.message}`,
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="diary-surface mt-4 overflow-hidden" aria-label="Reading and gaming goals">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-4 p-4 text-left sm:p-5"
      >
        <span className="min-w-0">
          <strong className="diary-font-head block text-sm font-bold">Goals &amp; target history</strong>
          <span className="mt-1 block text-xs leading-5" style={{ color: 'var(--t-muted)' }}>
            Five personal targets · progress and recorded target changes
          </span>
          {error && !expanded && (
            <span className="mt-1 block text-[11px] font-semibold" style={{ color: 'var(--t-accent)' }}>
              Goal permissions need attention · expand for details
            </span>
          )}
        </span>
        <span aria-hidden="true" className="shrink-0 text-lg font-bold" style={{ color: 'var(--t-muted)' }}>
          {expanded ? '−' : '+'}
        </span>
      </button>

      {expanded && (
        <div className="space-y-5 px-4 py-4 sm:px-5" style={{ borderTop: '1px solid var(--t-line-color)' }}>
          <div className="space-y-4">
            {fields.map((f) => (
              <GoalProgress
                key={f.key}
                title={f.label}
                value={progress[f.key]}
                target={stored[f.key]}
                unit={f.key.includes('Minutes') ? 'min' : 'items'}
              />
            ))}
          </div>

          <form onSubmit={save} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {fields.map((f) => (
              <label key={f.key} className="min-w-0 text-xs leading-5" style={{ color: 'var(--t-muted)' }}>
                {f.label}
                <input
                  type="number"
                  min="0"
                  max={f.max}
                  inputMode="numeric"
                  value={draft[f.key]}
                  onChange={(e) => setDraft((v) => ({ ...v, [f.key]: e.target.value }))}
                  className="mt-1.5 block w-full min-w-0 rounded-xl px-3 py-2.5 text-sm"
                  style={{ background: 'rgba(127, 110, 95, 0.1)', color: 'var(--t-ink)', border: '1px solid var(--t-line-color)' }}
                />
              </label>
            ))}
            <button
              type="submit"
              disabled={loading || !available}
              className="diary-press col-span-2 min-h-[44px] self-end rounded-full px-4 text-xs font-bold disabled:opacity-50 sm:col-span-1"
              style={{ background: 'var(--t-accent)', color: 'var(--t-on-accent)' }}
            >
              {loading ? 'Saving...' : 'Save goals'}
            </button>
          </form>

          <div className="space-y-2">
            <h4 className="text-xs font-bold">Goal history</h4>
            {stored.history?.length ? (
              <div className="max-h-52 space-y-2 overflow-y-auto">
                {[...stored.history].reverse().map((row, i) => (
                  <div
                    key={`${row.date}-${i}`}
                    className="rounded-xl px-3 py-2 text-xs"
                    style={{ background: 'rgba(127, 110, 95, 0.1)', color: 'var(--t-ink)' }}
                  >
                    <strong>{row.date}</strong> · {row.yearlyBooks || 0} yearly books · {row.dailyMinutes || 0} daily min · {row.yearlyGames || 0} games
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs" style={{ color: 'var(--t-muted)' }}>
                No goal changes recorded yet. Future updates will appear here.
              </p>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="space-y-2 rounded-xl p-3 text-xs leading-5"
              style={{ background: 'var(--t-danger-bg)', color: 'var(--t-danger)', border: '1px solid var(--t-danger-border)' }}
            >
              <p>{error}</p>
              <button
                type="button"
                onClick={() => {
                  if (user?.uid) detachGoalsEntry(user.uid);
                  setRetry((v) => v + 1);
                }}
                className="diary-press min-h-[44px] rounded-full px-4 font-bold"
                style={{ background: 'var(--t-surface)', color: 'var(--t-ink)', border: 'var(--t-line)' }}
              >
                Retry after updating rules
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

ReadingGoals.propTypes = { books: PropTypes.array.isRequired, games: PropTypes.array, sessions: PropTypes.array.isRequired };
