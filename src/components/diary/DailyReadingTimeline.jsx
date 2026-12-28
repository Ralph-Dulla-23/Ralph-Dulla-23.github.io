import PropTypes from 'prop-types';
import { useMemo } from 'react';
import { calculateDailyReadingTimeline } from '../../domain/selectors/dailyReadingTimeline.js';

export default function DailyReadingTimeline({ books, sessions }) {
  const { daily, streak, totalMinutes, totalPages } = useMemo(
    () => calculateDailyReadingTimeline(books, sessions),
    [books, sessions],
  );
  const maxMinutes = Math.max(1, ...daily.map(({ minutes }) => minutes));
  const maxPages = Math.max(0, ...daily.map(({ pages }) => pages));

  return (
    <section aria-label="Daily reading statistics" className="diary-surface p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="diary-font-head text-base font-bold">Daily Reading Timeline</h3>
          <p className="mt-1 text-xs" style={{ color: 'var(--t-muted)' }}>
            Last 14 days · Actual recorded sessions
          </p>
        </div>
        <span
          className="rounded-full px-3 py-1.5 text-xs font-bold shrink-0"
          style={{ background: 'var(--t-accent)', color: 'var(--t-on-accent)' }}
        >
          {streak} day streak
        </span>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3">
        <div className="rounded-2xl p-3" style={{ background: 'rgba(127, 110, 95, 0.1)', border: '1px solid var(--t-line-color)' }}>
          <p className="text-xs font-semibold" style={{ color: 'var(--t-muted)' }}>Reading time</p>
          <p className="diary-font-head diary-tabular mt-1 text-xl font-bold">
            {Math.round(totalMinutes)} <span className="text-xs font-medium">min</span>
          </p>
        </div>
        <div className="rounded-2xl p-3" style={{ background: 'rgba(127, 110, 95, 0.1)', border: '1px solid var(--t-line-color)' }}>
          <p className="text-xs font-semibold" style={{ color: 'var(--t-muted)' }}>Pages logged</p>
          <p className="diary-font-head diary-tabular mt-1 text-xl font-bold">
            {totalPages} <span className="text-xs font-medium">pages</span>
          </p>
        </div>
      </div>

      <div
        className="mt-5 grid items-end gap-1.5"
        style={{ gridTemplateColumns: `repeat(${daily.length}, minmax(0, 1fr))` }}
        role="img"
        aria-label={`Last 14 days: ${Math.round(totalMinutes)} minutes and ${totalPages} pages`}
      >
        {daily.map((day) => {
          const ratio = day.minutes > 0 ? Math.max(0.04, Math.min(1, day.minutes / maxMinutes)) : 0;
          return (
            <div
              key={day.date}
              className="flex min-w-0 flex-col items-center gap-1.5"
              title={`${day.date}: ${Math.round(day.minutes)} minutes, ${day.pages} pages`}
            >
              <div className="flex h-24 w-full max-w-5 items-end rounded-md overflow-hidden" style={{ background: 'rgba(127, 110, 95, 0.16)' }}>
                <div className="diary-bar-grow h-full w-full flex items-end">
                  <div
                    className="h-full w-full rounded-md motion-safe:transition-transform motion-safe:duration-300"
                    style={{
                      transform: `scaleY(${ratio})`,
                      transformOrigin: 'bottom',
                      background: 'var(--t-accent)',
                    }}
                  />
                </div>
              </div>
              <span className="text-[9px] diary-tabular" style={{ color: 'var(--t-muted)' }}>
                {Number(day.date.slice(-2))}
              </span>
            </div>
          );
        })}
      </div>

      <p className="mt-2 text-[11px]" style={{ color: 'var(--t-muted)' }}>
        Each bar represents minutes read that day. Highest daily pages logged: {Math.round(maxPages)}.
      </p>
    </section>
  );
}

DailyReadingTimeline.propTypes = { books: PropTypes.array.isRequired, sessions: PropTypes.array.isRequired };
