import React, { useState } from 'react';
import PropTypes from 'prop-types';
import { BsPencil } from 'react-icons/bs';
import { DiarySheetModal } from '../ui/DiarySheetModal';
import { useDiaryToast } from '../diary/DiaryShell';
import { recordClientError } from '../../lib/errorTelemetry';

function TargetItem({ label, current, target, unit = '' }) {
  const safeTarget = Math.max(0, Number(target) || 0);
  const safeCurrent = Math.max(0, Number(current) || 0);
  const ratio = safeTarget > 0 ? Math.min(1, safeCurrent / safeTarget) : 0;
  const completed = safeTarget > 0 && safeCurrent >= safeTarget;

  return (
    <div className="min-w-0 flex-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold truncate" style={{ color: 'var(--t-muted)' }}>
          {label}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-xs font-bold diary-tabular">
            {safeCurrent}{unit} / {safeTarget}{unit}
          </span>
          {completed && (
            <span
              className="diary-wax-seal-mini inline-flex items-center justify-center w-4 h-4 rounded-full text-[9px] font-bold"
              title="Target reached"
              aria-label={`${label} target reached`}
            >
              ★
            </span>
          )}
        </div>
      </div>
      <div
        className="mt-1.5 h-[3px] w-full rounded-full overflow-hidden"
        style={{ background: 'rgba(127, 110, 95, 0.22)' }}
        aria-hidden="true"
      >
        <div
          className="h-full w-full rounded-full"
          style={{
            background: completed ? 'var(--t-delta-up)' : 'var(--t-accent)',
            transform: `scaleX(${ratio})`,
            transformOrigin: 'left center',
          }}
        />
      </div>
    </div>
  );
}

TargetItem.propTypes = {
  label: PropTypes.string.isRequired,
  current: PropTypes.number.isRequired,
  target: PropTypes.number.isRequired,
  unit: PropTypes.string,
};

/**
 * Slim hairline-ruled Reading & Gaming Targets strip tailored to the current Chronicle period.
 * Completed targets earn a miniature Gold Wax Seal stamp (.diary-wax-seal-mini).
 */
export function CompactGoalsStrip({
  period = 'month',
  scope = 'combined',
  goals = {},
  progress = {},
  onUpdateGoals,
  saving = false,
  error = '',
}) {
  const notify = useDiaryToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [formState, setFormState] = useState({
    yearlyBooks: '',
    monthlyBooks: '',
    dailyMinutes: '',
    weeklyMinutes: '',
    yearlyGames: '',
  });

  const openEditor = () => {
    setFormState({
      yearlyBooks: String(goals.yearlyBooks || ''),
      monthlyBooks: String(goals.monthlyBooks || ''),
      dailyMinutes: String(goals.dailyMinutes || ''),
      weeklyMinutes: String(goals.weeklyMinutes || ''),
      yearlyGames: String(goals.yearlyGames || ''),
    });
    setModalOpen(true);
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (!onUpdateGoals) return;
    try {
      await onUpdateGoals({
        yearlyBooks: Number(formState.yearlyBooks) || 0,
        monthlyBooks: Number(formState.monthlyBooks) || 0,
        dailyMinutes: Number(formState.dailyMinutes) || 0,
        weeklyMinutes: Number(formState.weeklyMinutes) || 0,
        yearlyGames: Number(formState.yearlyGames) || 0,
      });
      setModalOpen(false);
      notify('Reading and gaming targets saved.');
    } catch (err) {
      recordClientError('CompactGoalsStrip.updateGoals', err);
      notify(`Could not save targets: ${err?.message || 'Try again.'}`);
    }
  };

  const activeTargets = [];
  if (period === 'month') {
    if (scope !== 'games' && Number(goals.monthlyBooks) > 0) {
      activeTargets.push({
        id: 'monthlyBooks',
        label: 'Monthly books',
        current: Number(progress.monthlyBooks) || 0,
        target: Number(goals.monthlyBooks),
        unit: '',
      });
    }
    if (Number(goals.dailyMinutes) > 0) {
      activeTargets.push({
        id: 'dailyMinutes',
        label: 'Daily avg time',
        current: Math.round(Number(progress.dailyMinutes) || 0),
        target: Number(goals.dailyMinutes),
        unit: 'm',
      });
    } else if (Number(goals.weeklyMinutes) > 0) {
      activeTargets.push({
        id: 'weeklyMinutes',
        label: 'Weekly pace',
        current: Math.round(Number(progress.weeklyMinutes) || 0),
        target: Number(goals.weeklyMinutes),
        unit: 'm',
      });
    }
  } else if (period === 'year') {
    if (scope !== 'games' && Number(goals.yearlyBooks) > 0) {
      activeTargets.push({
        id: 'yearlyBooks',
        label: 'Yearly books',
        current: Number(progress.yearlyBooks) || 0,
        target: Number(goals.yearlyBooks),
        unit: '',
      });
    }
    if (scope !== 'books' && Number(goals.yearlyGames) > 0) {
      activeTargets.push({
        id: 'yearlyGames',
        label: 'Yearly games',
        current: Number(progress.yearlyGames) || 0,
        target: Number(goals.yearlyGames),
        unit: '',
      });
    }
  } else {
    if (scope !== 'games' && Number(goals.yearlyBooks) > 0) {
      activeTargets.push({
        id: 'yearlyBooks',
        label: 'This year books',
        current: Number(progress.yearlyBooks) || 0,
        target: Number(goals.yearlyBooks),
        unit: '',
      });
    }
    if (scope !== 'books' && Number(goals.yearlyGames) > 0) {
      activeTargets.push({
        id: 'yearlyGames',
        label: 'This year games',
        current: Number(progress.yearlyGames) || 0,
        target: Number(goals.yearlyGames),
        unit: '',
      });
    }
    if (activeTargets.length === 0 && Number(goals.dailyMinutes) > 0) {
      activeTargets.push({
        id: 'dailyMinutes',
        label: 'Daily reading target',
        current: Math.round(Number(progress.dailyMinutes) || 0),
        target: Number(goals.dailyMinutes),
        unit: 'm',
      });
    }
  }

  return (
    <section
      aria-label="Reading and gaming targets"
      className="diary-surface px-4 py-3.5 sm:px-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p
          className="text-[11px] font-bold uppercase tracking-[0.12em]"
          style={{ color: 'var(--t-muted)' }}
        >
          Reading &amp; gaming targets
        </p>
        {onUpdateGoals && (
          <button
            type="button"
            onClick={openEditor}
            className="diary-press inline-flex items-center gap-1.5 text-xs font-bold min-h-[34px] px-2.5 rounded-full"
            style={{ color: 'var(--t-accent)' }}
          >
            <BsPencil className="w-3 h-3" aria-hidden="true" />
            Edit targets
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-1.5 text-xs" style={{ color: 'var(--t-danger)' }}>
          {error}
        </p>
      )}

      {activeTargets.length === 0 ? (
        <p className="mt-1.5 text-xs" style={{ color: 'var(--t-muted)' }}>
          No targets set for this view yet. Add a quiet book, time, or game target anytime.
        </p>
      ) : (
        <div
          className="mt-2.5 pt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-3.5"
          style={{ borderTop: '1px solid var(--t-line-color)' }}
        >
          {activeTargets.map((t) => (
            <TargetItem
              key={t.id}
              label={t.label}
              current={t.current}
              target={t.target}
              unit={t.unit}
            />
          ))}
        </div>
      )}

      <DiarySheetModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Edit reading & gaming targets"
        subtitle="Leave a field at 0 or blank to hide that target."
        maxWidth={460}
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="diary-press min-h-[44px] px-4 rounded-full text-sm font-semibold"
              style={{
                background: 'var(--t-sheet-item-bg)',
                color: 'var(--t-sheet-ink)',
                border: '1px solid var(--t-sheet-border)',
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="chronicle-targets-form"
              disabled={saving}
              className="diary-press min-h-[44px] px-5 rounded-full text-sm font-bold disabled:opacity-60"
              style={{
                background: 'var(--t-sheet-accent)',
                color: 'var(--t-sheet-on-accent)',
              }}
            >
              {saving ? 'Saving...' : 'Save targets'}
            </button>
          </>
        }
      >
        <form id="chronicle-targets-form" onSubmit={handleSave} className="space-y-3.5">
          {[
            { key: 'yearlyBooks', label: 'Yearly books target', max: 1000, placeholder: 'e.g. 24' },
            { key: 'monthlyBooks', label: 'Monthly books target', max: 100, placeholder: 'e.g. 2' },
            { key: 'dailyMinutes', label: 'Daily reading minutes', max: 1440, placeholder: 'e.g. 30' },
            { key: 'weeklyMinutes', label: 'Weekly reading minutes', max: 10080, placeholder: 'e.g. 210' },
            { key: 'yearlyGames', label: 'Yearly games target', max: 1000, placeholder: 'e.g. 6' },
          ].map((field) => (
            <label key={field.key} className="block">
              <span className="block text-xs font-semibold mb-1" style={{ color: 'var(--t-paper-muted)' }}>
                {field.label}
              </span>
              <input
                type="number"
                min={0}
                max={field.max}
                inputMode="numeric"
                value={formState[field.key]}
                placeholder={field.placeholder}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, [field.key]: e.target.value }))
                }
                className="diary-paper-input px-3 py-2.5 diary-tabular"
              />
            </label>
          ))}
        </form>
      </DiarySheetModal>
    </section>
  );
}

CompactGoalsStrip.propTypes = {
  period: PropTypes.oneOf(['month', 'year', 'all']),
  scope: PropTypes.oneOf(['combined', 'books', 'games']),
  goals: PropTypes.shape({
    yearlyBooks: PropTypes.number,
    monthlyBooks: PropTypes.number,
    dailyMinutes: PropTypes.number,
    weeklyMinutes: PropTypes.number,
    yearlyGames: PropTypes.number,
  }),
  progress: PropTypes.shape({
    monthlyBooks: PropTypes.number,
    yearlyBooks: PropTypes.number,
    yearlyGames: PropTypes.number,
    dailyMinutes: PropTypes.number,
    weeklyMinutes: PropTypes.number,
  }),
  onUpdateGoals: PropTypes.func,
  saving: PropTypes.bool,
  error: PropTypes.string,
};

export default CompactGoalsStrip;
