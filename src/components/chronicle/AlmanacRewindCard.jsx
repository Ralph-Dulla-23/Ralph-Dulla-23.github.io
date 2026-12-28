import React, { useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import { BsChevronLeft, BsChevronRight, BsDownload } from 'react-icons/bs';
import { CalendarCoverStamp } from '../calendar/CalendarCoverStamp';
import { downloadRewindCard } from '../../domain/rewindCard';
import { useDiaryTheme } from '../../context/DiaryThemeContext';
import { useDiaryToast } from '../diary/DiaryShell';
import { recordClientError } from '../../lib/errorTelemetry';

const FAN_ROTATIONS = [-6, -3, 0, 3, 6];

/**
 * Atmospheric Year in Stories keepsake card with its own visible < YYYY > year stepper,
 * fanned row of up to 5 top-rated covers from that year, 3 headline figures, top genre,
 * and 1-tap Save Year Card (PNG) export.
 */
export function AlmanacRewindCard({
  year,
  onYearChange,
  booksFinished = 0,
  gamesFinished = 0,
  readingMinutes = 0,
  gamingMinutes = 0,
  totalPages = 0,
  topRatedItems = [],
  topGenre = '',
}) {
  const { diaryTheme } = useDiaryTheme();
  const notify = useDiaryToast();
  const [exporting, setExporting] = useState(false);

  const currentYear = new Date().getFullYear();
  const safeYear = Number(year) || currentYear;
  const totalLoggedHours = Math.round(((Number(readingMinutes) || 0) + (Number(gamingMinutes) || 0)) / 60);

  const fannedCovers = useMemo(() => {
    return (topRatedItems || []).slice(0, 5);
  }, [topRatedItems]);

  const handleSaveCard = async () => {
    setExporting(true);
    try {
      const rewindPayload = {
        year: String(safeYear),
        booksCompleted: Math.max(0, Number(booksFinished) || 0),
        gamesCompleted: Math.max(0, Number(gamesFinished) || 0),
        pages: Math.max(0, Number(totalPages) || 0),
        bookMinutes: Math.max(0, Number(readingMinutes) || 0),
        gameMinutes: Math.max(0, Number(gamingMinutes) || 0),
      };
      const res = await downloadRewindCard(rewindPayload, diaryTheme);
      notify(res?.message || `Year in Stories ${safeYear} PNG saved.`);
    } catch (err) {
      recordClientError('AlmanacRewindCard.downloadRewindCard', err);
      notify(`Could not export year card: ${err?.message || 'Try again.'}`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <section
      aria-label={`Year in Stories ${safeYear} keepsake`}
      className="p-5 sm:p-6 overflow-hidden"
      style={{
        background: 'var(--t-timer-bg)',
        color: 'var(--t-timer-ink)',
        border: 'var(--t-line)',
        borderRadius: 'var(--t-radius)',
      }}
    >
      {/* Top row: Eyebrow + Visible < YYYY > Year Stepper */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] opacity-75">
            Almanac keepsake
          </p>
          <h3 className="diary-font-head text-2xl sm:text-3xl font-semibold mt-0.5">
            Year in Stories
          </h3>
        </div>

        <div
          className="inline-flex items-center gap-1 rounded-full px-1 py-1"
          style={{
            background: 'rgba(127, 110, 95, 0.2)',
            border: '1px solid rgba(255, 255, 255, 0.16)',
          }}
        >
          <button
            type="button"
            onClick={() => onYearChange?.(safeYear - 1)}
            aria-label={`Previous rewind year ${safeYear - 1}`}
            className="diary-press w-9 h-9 rounded-full inline-flex items-center justify-center"
            style={{ color: 'var(--t-timer-ink)' }}
          >
            <BsChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <span className="diary-font-head diary-tabular text-base font-bold px-2 min-w-[54px] text-center">
            {safeYear}
          </span>
          <button
            type="button"
            onClick={() => onYearChange?.(safeYear + 1)}
            disabled={safeYear >= currentYear}
            aria-label={`Next rewind year ${safeYear + 1}`}
            className="diary-press w-9 h-9 rounded-full inline-flex items-center justify-center disabled:opacity-35"
            style={{ color: 'var(--t-timer-ink)' }}
          >
            <BsChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Fanned row of up to 5 top-rated covers from this year */}
      {fannedCovers.length > 0 && (
        <div
          className="mt-5 mb-4 flex items-center justify-center py-2"
          aria-label={`Top-rated covers from ${safeYear}`}
        >
          <div className="flex items-end justify-center">
            {fannedCovers.map((entry, idx) => {
              const offset = idx - Math.floor((fannedCovers.length - 1) / 2);
              const rot = FAN_ROTATIONS[Math.min(FAN_ROTATIONS.length - 1, Math.max(0, offset + 2))];
              return (
                <div
                  key={`${entry.mediaType || 'book'}-${entry.id || idx}`}
                  style={{
                    marginLeft: idx === 0 ? 0 : '-10px',
                    transform: `rotate(${rot}deg) translateY(${Math.abs(offset) * 3}px)`,
                    zIndex: 10 - Math.abs(offset),
                  }}
                >
                  <CalendarCoverStamp
                    item={entry.item}
                    mediaType={entry.mediaType || 'book'}
                    src={entry.coverUrl}
                    title={entry.title}
                    isFinished
                    rating={entry.rating}
                    className="w-[48px] h-[70px] sm:w-[56px] sm:h-[82px]"
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 3 Headline Figures */}
      <div
        className="mt-4 pt-4 grid grid-cols-3 gap-3"
        style={{ borderTop: '1px solid rgba(255, 255, 255, 0.16)' }}
      >
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wider opacity-75">Books finished</p>
          <p className="diary-font-head diary-tabular text-2xl sm:text-3xl font-bold mt-0.5">
            {booksFinished}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wider opacity-75">Games finished</p>
          <p className="diary-font-head diary-tabular text-2xl sm:text-3xl font-bold mt-0.5">
            {gamesFinished}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wider opacity-75">Logged hours</p>
          <p className="diary-font-head diary-tabular text-2xl sm:text-3xl font-bold mt-0.5">
            {totalLoggedHours}h
          </p>
        </div>
      </div>

      {/* Footer: Top Genre + 1-tap Save Year Card (PNG) */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs opacity-85">
          {topGenre ? (
            <span>
              Top genre: <strong>{topGenre}</strong>
            </span>
          ) : (
            <span>Verified reading and gaming sessions only</span>
          )}
        </div>

        <button
          type="button"
          disabled={exporting}
          onClick={handleSaveCard}
          className="diary-press inline-flex items-center gap-2 min-h-[44px] rounded-full px-4 text-xs font-bold disabled:opacity-60"
          style={{
            background: 'var(--t-timer-btn)',
            color: 'var(--t-on-timer-btn)',
          }}
        >
          <BsDownload className="w-3.5 h-3.5" aria-hidden="true" />
          {exporting ? 'Saving PNG...' : 'Save Year Card (PNG)'}
        </button>
      </div>
    </section>
  );
}

AlmanacRewindCard.propTypes = {
  year: PropTypes.number.isRequired,
  onYearChange: PropTypes.func,
  booksFinished: PropTypes.number,
  gamesFinished: PropTypes.number,
  readingMinutes: PropTypes.number,
  gamingMinutes: PropTypes.number,
  totalPages: PropTypes.number,
  topRatedItems: PropTypes.array,
  topGenre: PropTypes.string,
};

export default AlmanacRewindCard;
