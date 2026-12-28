import React, { useMemo } from 'react';
import PropTypes from 'prop-types';

const RATING_SPINE_TONES = Object.freeze({
  5: '#C6862C',
  4.5: '#B8642D',
  4: '#A9492F',
  3.5: '#8C4F27',
  3: '#7A4E48',
  2.5: '#6B7A4B',
  2: '#3F6B5B',
  1.5: '#3D5A6C',
  1: '#5B4B8A',
  0.5: '#4B3A63',
});

/**
 * Ratings distribution rendered as laid-flat horizontal book spines (.diary-spine-bar)
 * ordered 5.0 down to 0.5, paired with an embossed Wax-Seal Average Badge.
 */
export function BookSpineRatingShelf({
  distribution = [],
  avgRating = null,
  ratedCount = 0,
  title = 'Ratings shelf',
  subtitle = 'Ordered from 5.0 down to 0.5 stars',
}) {
  const maxCount = useMemo(
    () => Math.max(1, ...distribution.map((row) => Number(row.count) || 0)),
    [distribution],
  );

  return (
    <section className="diary-surface p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <h3 className="diary-font-head text-base font-semibold">{title}</h3>
          {subtitle && (
            <p className="text-xs mt-0.5" style={{ color: 'var(--t-muted)' }}>
              {subtitle}
            </p>
          )}
        </div>

        {/* Embossed Wax-Seal Average Badge */}
        <div className="flex items-center gap-2 shrink-0">
          {ratedCount > 0 && (
            <span className="text-[11px] font-semibold diary-tabular" style={{ color: 'var(--t-muted)' }}>
              {ratedCount} {ratedCount === 1 ? 'book' : 'books'}
            </span>
          )}
          <div
            className="diary-wax-seal-mini inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold diary-tabular"
            aria-label={
              avgRating !== null
                ? `Average rating ${avgRating.toFixed(1)} out of 5 across ${ratedCount} rated books`
                : 'No rated books yet'
            }
          >
            <span>{avgRating !== null ? avgRating.toFixed(1) : '0.0'}</span>
            <span aria-hidden="true">★</span>
          </div>
        </div>
      </div>

      {ratedCount === 0 ? (
        <p
          className="py-3 text-xs leading-5"
          style={{ borderTop: '1px solid var(--t-line-color)', color: 'var(--t-muted)' }}
        >
          Rate finished books in your library to see your rating spine shelf fill in.
        </p>
      ) : (
        <div className="space-y-2" role="list" aria-label="Rating breakdown from 5.0 to 0.5">
          {distribution.map((row) => {
            const count = Number(row.count) || 0;
            const widthPct = count > 0 ? Math.max(10, Math.round((count / maxCount) * 100)) : 0;
            const tone = RATING_SPINE_TONES[row.rating] || '#8C4F27';
            const ratingLabel = Number(row.rating).toFixed(1);

            return (
              <div
                key={ratingLabel}
                role="listitem"
                className="flex items-center gap-3"
              >
                <span
                  className="w-9 shrink-0 text-right text-xs font-semibold diary-tabular"
                  style={{ color: count > 0 ? 'var(--t-ink)' : 'var(--t-muted)' }}
                >
                  {ratingLabel}
                </span>

                <div className="relative flex-1 h-[15px] flex items-center">
                  {/* Hairline shelf track */}
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[1px]"
                    style={{ background: 'var(--t-line-color)' }}
                  />
                  {/* Laid-flat horizontal book spine */}
                  {count > 0 && (
                    <div
                      className="diary-spine-bar relative z-10 h-[13px]"
                      style={{
                        width: `${widthPct}%`,
                        backgroundColor: tone,
                      }}
                      title={`${ratingLabel} stars: ${count} ${count === 1 ? 'book' : 'books'} (${row.pct}%)`}
                    />
                  )}
                </div>

                <span
                  className="w-8 shrink-0 text-right text-xs font-bold diary-tabular"
                  style={{ color: count > 0 ? 'var(--t-ink)' : 'var(--t-muted)' }}
                >
                  {count}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

BookSpineRatingShelf.propTypes = {
  distribution: PropTypes.arrayOf(
    PropTypes.shape({
      rating: PropTypes.number.isRequired,
      count: PropTypes.number.isRequired,
      pct: PropTypes.number,
    }),
  ),
  avgRating: PropTypes.number,
  ratedCount: PropTypes.number,
  title: PropTypes.string,
  subtitle: PropTypes.string,
};

export default BookSpineRatingShelf;
