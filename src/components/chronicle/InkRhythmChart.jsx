import React, { useMemo, useState } from 'react';
import PropTypes from 'prop-types';

/**
 * Pure lightweight inline-SVG Ink-Drawn Lollipop Hairline chart.
 * Renders 2px vertical ink stems capped with 5px-6px dots rising from a 1px hairline baseline,
 * with optional connected horizontal streak brackets underneath active runs.
 */
export function InkRhythmChart({
  title,
  subtitle,
  modes = [],
  activeMode,
  onModeChange,
  points = [],
  streakBrackets = [],
  accentColor = 'var(--t-chart-reading)',
  emptyMessage = 'No dated activity recorded for this period yet.',
  footerNote,
}) {
  const [selectedKey, setSelectedKey] = useState(null);

  const hasData = useMemo(
    () => points.some((pt) => Number(pt.value) > 0),
    [points],
  );

  const peakPoint = useMemo(() => {
    let best = null;
    for (const pt of points) {
      if (Number(pt.value) > 0 && (!best || Number(pt.value) > Number(best.value))) {
        best = pt;
      }
    }
    return best;
  }, [points]);

  const activePoint = useMemo(() => {
    if (selectedKey !== null) {
      const match = points.find((pt) => pt.key === selectedKey);
      if (match) return match;
    }
    return peakPoint || points[0] || null;
  }, [points, selectedKey, peakPoint]);

  const maxValue = useMemo(() => {
    const vals = points.map((pt) => Math.max(0, Number(pt.value) || 0));
    return Math.max(1, ...vals);
  }, [points]);

  const count = points.length;
  const vbWidth = 600;
  const padX = 18;
  const topPad = 18;
  const baselineY = 128;
  const bracketY = 140;
  const labelY = 160;
  const vbHeight = streakBrackets.length > 0 ? 172 : 158;
  const plotWidth = vbWidth - padX * 2;
  const plotHeight = baselineY - topPad;
  const stepX = count > 1 ? plotWidth / (count - 1) : 0;

  const getX = (index) => {
    if (count <= 1) return vbWidth / 2;
    return padX + index * stepX;
  };

  const shouldShowXLabel = (index, pt) => {
    if (count <= 12) return true;
    if (activePoint && pt.key === activePoint.key) return true;
    if (index === 0 || index === count - 1) return true;
    const dayNum = index + 1;
    return dayNum % 5 === 0 && index < count - 2;
  };

  const dotRadius = count > 20 ? 2.8 : 3.4;
  const activeDotRadius = count > 20 ? 4.4 : 5;
  const hitWidth = count > 1 ? Math.max(14, stepX) : 64;

  return (
    <section className="diary-surface p-4 sm:p-5">
      {/* Header + Mode Switcher */}
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="min-w-0">
          {title && <h3 className="diary-font-head text-base font-semibold">{title}</h3>}
          {subtitle && (
            <p className="text-xs mt-0.5" style={{ color: 'var(--t-muted)' }}>
              {subtitle}
            </p>
          )}
        </div>

        {modes.length > 1 && onModeChange && (
          <div
            className="inline-flex rounded-full p-0.5 shrink-0"
            style={{ background: 'var(--t-chip-bg)', border: '1px solid var(--t-line-color)' }}
            role="group"
            aria-label={`${title || 'Chart'} metric toggle`}
          >
            {modes.map((m) => {
              const active = m.id === activeMode;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    onModeChange(m.id);
                    setSelectedKey(null);
                  }}
                  aria-pressed={active}
                  className="diary-press px-3 min-h-[34px] rounded-full text-xs font-bold transition-colors"
                  style={{
                    background: active ? 'var(--t-accent)' : 'transparent',
                    color: active ? 'var(--t-on-accent)' : 'var(--t-ink)',
                  }}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Single-line inline ledger readout */}
      <div
        aria-live="polite"
        className="mt-3 pb-2.5 flex items-center justify-between gap-2 text-xs"
        style={{ borderBottom: '1px solid var(--t-line-color)' }}
      >
        {hasData && activePoint ? (
          <>
            <span className="font-semibold truncate diary-tabular">
              {activePoint.readout}
            </span>
            <span className="shrink-0 text-[11px]" style={{ color: 'var(--t-muted)' }}>
              {selectedKey !== null ? 'Selected' : 'Peak'}
            </span>
          </>
        ) : (
          <span style={{ color: 'var(--t-muted)' }}>{emptyMessage}</span>
        )}
      </div>

      {/* Inline SVG Ink Lollipop Chart */}
      {count > 0 && (
        <div className="mt-2 w-full">
          <svg
            viewBox={`0 0 ${vbWidth} ${vbHeight}`}
            className="w-full h-auto block select-none overflow-visible"
            role="img"
            aria-label={title ? `${title} ink rhythm chart` : 'Ink rhythm chart'}
          >
            {/* Subtle mid-height reference hairline */}
            <line
              x1={padX}
              y1={topPad + plotHeight * 0.5}
              x2={vbWidth - padX}
              y2={topPad + plotHeight * 0.5}
              stroke="var(--t-line-color)"
              strokeWidth="1"
              strokeDasharray="3 4"
              opacity="0.65"
            />

            {/* Primary hairline baseline */}
            <line
              x1={padX}
              y1={baselineY}
              x2={vbWidth - padX}
              y2={baselineY}
              stroke="var(--t-line-color)"
              strokeWidth="1"
            />

            {/* Connected horizontal streak brackets underneath active runs */}
            {streakBrackets.map((br, idx) => {
              const startIdx = Math.max(0, Math.min(count - 1, br.startIndex));
              const endIdx = Math.max(startIdx, Math.min(count - 1, br.endIndex));
              const x1 = getX(startIdx);
              const x2 = getX(endIdx);
              if (endIdx === startIdx) {
                return (
                  <circle
                    key={`br-${idx}`}
                    cx={x1}
                    cy={bracketY}
                    r="2"
                    fill="var(--t-accent)"
                    opacity="0.72"
                  />
                );
              }
              return (
                <g key={`br-${idx}`} stroke="var(--t-accent)" strokeWidth="2" strokeLinecap="round">
                  <line x1={x1} y1={bracketY} x2={x2} y2={bracketY} />
                  <line x1={x1} y1={bracketY - 3} x2={x1} y2={bracketY + 1} strokeWidth="1.5" />
                  <line x1={x2} y1={bracketY - 3} x2={x2} y2={bracketY + 1} strokeWidth="1.5" />
                </g>
              );
            })}

            {/* Ink Stems & Lollipop Dots */}
            {points.map((pt, index) => {
              const val = Math.max(0, Number(pt.value) || 0);
              const x = getX(index);
              const ratio = val > 0 ? val / maxValue : 0;
              const stemHeight = val > 0 ? Math.max(8, ratio * plotHeight) : 0;
              const yTop = baselineY - stemHeight;
              const isSelected = activePoint && pt.key === activePoint.key && hasData;
              const showLabel = shouldShowXLabel(index, pt);

              return (
                <g key={pt.key}>
                  {/* Vertical ink stem */}
                  {val > 0 ? (
                    <>
                      <line
                        x1={x}
                        y1={baselineY}
                        x2={x}
                        y2={yTop}
                        stroke={accentColor}
                        strokeWidth={isSelected ? '2.5' : '2'}
                        strokeLinecap="round"
                        opacity={isSelected ? 1 : 0.82}
                      />
                      {isSelected && (
                        <circle
                          cx={x}
                          cy={yTop}
                          r={activeDotRadius + 3.5}
                          fill={accentColor}
                          opacity="0.2"
                        />
                      )}
                      <circle
                        cx={x}
                        cy={yTop}
                        r={isSelected ? activeDotRadius : dotRadius}
                        fill={accentColor}
                      />
                    </>
                  ) : (
                    <circle
                      cx={x}
                      cy={baselineY}
                      r="1.5"
                      fill="var(--t-line-color)"
                      opacity={isSelected ? 1 : 0.75}
                    />
                  )}

                  {/* X-axis tick label */}
                  {showLabel && (
                    <text
                      x={x}
                      y={streakBrackets.length > 0 ? labelY : labelY - 10}
                      textAnchor="middle"
                      fontSize="10.5"
                      fontWeight={isSelected ? '700' : '500'}
                      fill={isSelected ? 'var(--t-ink)' : 'var(--t-muted)'}
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                    >
                      {pt.shortLabel}
                    </text>
                  )}

                  {/* Accessible touch/click hit strip */}
                  <rect
                    x={x - hitWidth / 2}
                    y={topPad - 8}
                    width={hitWidth}
                    height={vbHeight - topPad + 8}
                    fill="transparent"
                    className="cursor-pointer"
                    role="button"
                    tabIndex={0}
                    aria-label={pt.ariaLabel || pt.readout}
                    aria-pressed={Boolean(isSelected)}
                    onClick={() => setSelectedKey(pt.key)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        setSelectedKey(pt.key);
                      }
                    }}
                  />
                </g>
              );
            })}
          </svg>
        </div>
      )}

      {footerNote && (
        <p className="mt-2 text-[11px] leading-relaxed" style={{ color: 'var(--t-muted)' }}>
          {footerNote}
        </p>
      )}
    </section>
  );
}

InkRhythmChart.propTypes = {
  title: PropTypes.string,
  subtitle: PropTypes.string,
  modes: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      label: PropTypes.string.isRequired,
    }),
  ),
  activeMode: PropTypes.string,
  onModeChange: PropTypes.func,
  points: PropTypes.arrayOf(
    PropTypes.shape({
      key: PropTypes.string.isRequired,
      shortLabel: PropTypes.string.isRequired,
      value: PropTypes.number.isRequired,
      readout: PropTypes.string.isRequired,
      ariaLabel: PropTypes.string,
    }),
  ),
  streakBrackets: PropTypes.arrayOf(
    PropTypes.shape({
      startIndex: PropTypes.number.isRequired,
      endIndex: PropTypes.number.isRequired,
      length: PropTypes.number,
    }),
  ),
  accentColor: PropTypes.string,
  emptyMessage: PropTypes.string,
  footerNote: PropTypes.string,
};

export default InkRhythmChart;
