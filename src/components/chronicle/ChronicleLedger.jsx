import React from 'react';
import PropTypes from 'prop-types';
import { useDiaryTheme } from '../../context/DiaryThemeContext';

const POP_TILE_VARS = ['var(--t-tile-1)', 'var(--t-tile-2)', 'var(--t-tile-3)'];

/**
 * Unified hairline-ruled stationery ledger sheet replacing walls of identical KPI cards.
 * Adapts cleanly across Night (mahogany study), Paper (ruled cream stationery), and Pop (zine bento tiles).
 */
export function ChronicleLedger({
  eyebrow,
  leadValue,
  leadUnit,
  deltaLabel,
  deltaPositive = false,
  subNote,
  columns = [],
  footnote,
}) {
  const { diaryTheme } = useDiaryTheme();
  const isPop = diaryTheme === 'pop';
  const dividerColor = isPop ? '#1C1326' : 'var(--t-line-color)';
  const dividerWidth = isPop ? '1.5px' : '1px';
  const visibleColumns = columns.slice(0, 3);

  return (
    <section
      aria-label={eyebrow || 'Chronicle summary'}
      className="diary-surface overflow-hidden"
      style={isPop ? { border: '1.5px solid #1C1326' } : undefined}
    >
      {/* Asymmetric top headline band */}
      <div className="px-4 py-4 sm:px-5 sm:py-5 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2.5">
        <div className="min-w-0">
          {eyebrow && (
            <p
              className="text-[11px] font-bold uppercase tracking-[0.14em]"
              style={{ color: 'var(--t-muted)' }}
            >
              {eyebrow}
            </p>
          )}
          <div className="mt-1 flex items-baseline flex-wrap gap-x-2 gap-y-0.5">
            <span className="diary-font-head diary-tabular text-[32px] sm:text-[36px] leading-[1.06] font-semibold tracking-tight">
              {leadValue}
            </span>
            {leadUnit && (
              <span
                className="text-sm sm:text-base font-semibold"
                style={{ color: 'var(--t-muted)' }}
              >
                {leadUnit}
              </span>
            )}
          </div>
          {subNote && (
            <p className="mt-1.5 text-xs leading-5" style={{ color: 'var(--t-muted)' }}>
              {subNote}
            </p>
          )}
        </div>

        {deltaLabel && (
          <div className="shrink-0 sm:text-right">
            <span
              className="inline-block text-base sm:text-lg leading-tight font-semibold"
              style={{
                fontFamily: 'var(--t-label)',
                color: deltaPositive ? 'var(--t-delta-up)' : 'var(--t-muted)',
              }}
            >
              {deltaLabel}
            </span>
          </div>
        )}
      </div>

      {/* Bottom 3-column hairline-divided strip */}
      {visibleColumns.length > 0 && (
        <div
          className="grid"
          style={{
            gridTemplateColumns: `repeat(${visibleColumns.length}, minmax(0, 1fr))`,
            borderTop: `${dividerWidth} solid ${dividerColor}`,
          }}
        >
          {visibleColumns.map((col, idx) => {
            const tileBg = isPop ? col.tileVar || POP_TILE_VARS[idx % POP_TILE_VARS.length] : 'transparent';
            const inkColor = isPop ? '#1C1326' : 'var(--t-ink)';
            const mutedColor = isPop ? 'rgba(28, 19, 38, 0.78)' : 'var(--t-muted)';
            const hasProgress =
              typeof col.progressRatio === 'number' && Number.isFinite(col.progressRatio);
            const clampedRatio = hasProgress
              ? Math.max(0, Math.min(1, col.progressRatio))
              : 0;

            return (
              <div
                key={col.label || idx}
                className="min-w-0 px-3 py-3 sm:px-4 sm:py-3.5 flex flex-col justify-between"
                style={{
                  background: tileBg,
                  color: inkColor,
                  borderLeft: idx > 0 ? `${dividerWidth} solid ${dividerColor}` : 'none',
                }}
              >
                <p
                  className="text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.08em] truncate"
                  style={{ color: mutedColor }}
                >
                  {col.label}
                </p>
                <p className="diary-font-head diary-tabular text-lg sm:text-xl font-semibold leading-tight mt-1 break-words">
                  {col.value}
                </p>
                {col.detail && (
                  <p
                    className="text-[11px] leading-snug mt-0.5 break-words"
                    style={{ color: mutedColor }}
                  >
                    {col.detail}
                  </p>
                )}
                {hasProgress && (
                  <div
                    className="mt-2 h-[3px] w-full rounded-full overflow-hidden"
                    style={{
                      background: isPop
                        ? 'rgba(28, 19, 38, 0.18)'
                        : 'rgba(127, 110, 95, 0.24)',
                    }}
                    aria-hidden="true"
                  >
                    <div
                      className="h-full w-full rounded-full"
                      style={{
                        background: isPop ? '#1C1326' : 'var(--t-accent)',
                        transform: `scaleX(${clampedRatio})`,
                        transformOrigin: 'left center',
                      }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {footnote && (
        <div
          className="px-4 py-2.5 sm:px-5 text-[11px] leading-relaxed"
          style={{
            borderTop: `${dividerWidth} solid ${dividerColor}`,
            color: 'var(--t-muted)',
          }}
        >
          {footnote}
        </div>
      )}
    </section>
  );
}

ChronicleLedger.propTypes = {
  eyebrow: PropTypes.string,
  leadValue: PropTypes.node.isRequired,
  leadUnit: PropTypes.string,
  deltaLabel: PropTypes.string,
  deltaPositive: PropTypes.bool,
  subNote: PropTypes.string,
  columns: PropTypes.arrayOf(
    PropTypes.shape({
      label: PropTypes.string.isRequired,
      value: PropTypes.node.isRequired,
      detail: PropTypes.string,
      progressRatio: PropTypes.number,
      tileVar: PropTypes.string,
    }),
  ),
  footnote: PropTypes.string,
};

export default ChronicleLedger;
