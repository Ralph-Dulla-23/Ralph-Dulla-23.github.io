import React from 'react';
import PropTypes from 'prop-types';
import DiaryEditorModal from '../ui/DiaryEditorModal';

/** Non-destructive, consistent mobile preview. Never writes until Confirm Import is pressed. */
export default function BookmoryImportPreview({ preview, busy, progress, onClose, onConfirm }) {
  const report = preview.previewReport || {};
  const summary = report.summary || {};
  const staged = report.stagedEntities || {};
  const additions = Number(summary.additions) || 0;
  const updates = Number(summary.updates) || 0;
  const sessionsCount = Number(summary.sessionsCount ?? staged.sessions?.length) || 0;
  const attemptsCount = Number(summary.attemptsCount ?? staged.attempts?.length) || 0;
  const historicalAggregatesCount =
    Number(summary.historicalAggregatesCount ?? staged.historicalAggregates?.length) || 0;
  const journalEntriesCount =
    Number(summary.journalEntriesCount ?? staged.journalEntries?.length) || 0;
  const duplicates = Number(summary.duplicates) || 0;

  const metrics = [
    { label: 'New Books', value: additions },
    { label: 'Updates', value: updates },
    { label: 'Timed Sessions', value: sessionsCount },
    { label: 'Reading Logs', value: attemptsCount },
    { label: 'Notes', value: journalEntriesCount },
    { label: 'Skipped / Dupes', value: duplicates },
  ];
  const hasChanges =
    additions +
      updates +
      sessionsCount +
      attemptsCount +
      historicalAggregatesCount +
      journalEntriesCount >
    0;

  const progressLabel =
    busy && progress?.total > 0
      ? `Importing (${Math.min(progress.current, progress.total)}/${progress.total})…`
      : busy
        ? 'Importing…'
        : 'Confirm Import';

  return (
    <DiaryEditorModal
      title="Review Bookmory import"
      eyebrow="Import preview"
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="diary-press min-h-11 rounded-full px-4 text-sm font-semibold"
            style={{ background: 'var(--t-paper-input-bg)', color: 'var(--t-paper-ink)' }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy || !hasChanges}
            className="diary-press min-h-11 rounded-full px-5 text-sm font-bold disabled:opacity-50"
            style={{ background: 'var(--t-paper-accent)', color: 'var(--t-paper-on-accent)' }}
          >
            {progressLabel}
          </button>
        </>
      }
    >
      <section className="space-y-5" aria-label="Import preview — no records written yet">
        <div
          className="rounded-2xl p-4 text-sm leading-relaxed"
          style={{
            background: 'var(--t-paper-input-bg)',
            color: 'var(--t-paper-ink)',
            border: '1px solid var(--t-line-color)',
          }}
        >
          <strong>Review before saving.</strong> {preview.filesCount} source file(s) analyzed. No Firebase records have been changed by this preview.
          {historicalAggregatesCount > 0 && (
            <span className="mt-1 block text-xs" style={{ color: 'var(--t-paper-muted)' }}>
              Includes {historicalAggregatesCount} historical reading {historicalAggregatesCount === 1 ? 'period' : 'periods'}.
            </span>
          )}
          {busy && progress?.message && (
            <span className="mt-1.5 block text-xs font-semibold" style={{ color: 'var(--t-paper-accent)' }}>
              {progress.message}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {metrics.map((metric) => (
            <div
              key={metric.label}
              className="rounded-2xl p-3.5"
              style={{
                background: 'var(--t-paper-input-bg)',
                border: '1px solid var(--t-line-color)',
              }}
            >
              <p className="diary-font-head text-2xl font-extrabold diary-tabular" style={{ color: 'var(--t-paper-ink)' }}>
                {metric.value}
              </p>
              <p className="mt-1 text-xs font-medium" style={{ color: 'var(--t-paper-muted)' }}>
                {metric.label}
              </p>
            </div>
          ))}
        </div>

        {report.warnings?.length > 0 && (
          <div
            className="rounded-2xl p-4"
            style={{
              background: 'var(--t-danger-bg)',
              border: '1px solid var(--t-danger-border)',
              color: 'var(--t-paper-ink)',
            }}
          >
            <h3 className="font-bold text-sm" style={{ color: 'var(--t-danger-paper)' }}>
              Review warnings ({report.warnings.length})
            </h3>
            <ul className="mt-2 space-y-2 text-xs leading-5">
              {report.warnings.slice(0, 20).map((w, i) => (
                <li key={i}>
                  <strong>{w.title || w.code || 'Review'}:</strong>{' '}
                  {w.message || (w.collisions ? `${w.collisions.length} possible conflicts` : 'Please verify this record')}
                </li>
              ))}
            </ul>
          </div>
        )}

        <section>
          <h3 className="mb-2 font-bold text-sm" style={{ color: 'var(--t-paper-ink)' }}>
            Planned changes
          </h3>
          <div className="max-h-[38dvh] space-y-2 overflow-y-auto pr-1">
            {(report.diff || []).map((item, i) => {
              const isMutedBadge = item.type === 'duplicate' || item.type === 'skip';
              const badgeLabel =
                item.type === 'skip'
                  ? 'Conflict'
                  : item.type === 'duplicate'
                    ? 'Skip'
                    : item.type === 'update'
                      ? 'Update'
                      : 'Add';
              return (
                <div
                  key={`${item.id || item.title}-${i}`}
                  className="flex items-center justify-between gap-2 rounded-xl px-3 py-3"
                  style={{
                    background: 'var(--t-paper-input-bg)',
                    border: '1px solid var(--t-line-color)',
                  }}
                >
                  <span className="min-w-0 truncate text-sm font-medium" style={{ color: 'var(--t-paper-ink)' }}>
                    {item.title || 'Untitled book'}
                  </span>
                  <span
                    className="shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase"
                    style={{
                      background: isMutedBadge ? 'rgba(127, 110, 95, 0.2)' : 'var(--t-paper-accent)',
                      color: isMutedBadge ? 'var(--t-paper-ink)' : 'var(--t-paper-on-accent)',
                    }}
                  >
                    {badgeLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <p className="text-xs leading-5" style={{ color: 'var(--t-paper-muted)' }}>
          Existing private notes and published visibility remain protected according to the importer rules. Keep a verified backup before running large imports.
        </p>
      </section>
    </DiaryEditorModal>
  );
}

BookmoryImportPreview.propTypes = {
  preview: PropTypes.object.isRequired,
  busy: PropTypes.bool,
  progress: PropTypes.shape({
    current: PropTypes.number,
    total: PropTypes.number,
    message: PropTypes.string,
  }),
  onClose: PropTypes.func.isRequired,
  onConfirm: PropTypes.func.isRequired,
};
