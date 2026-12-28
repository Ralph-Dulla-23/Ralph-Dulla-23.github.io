/* eslint-disable react-refresh/only-export-components */
import React, { useState } from 'react';
import PropTypes from 'prop-types';
import { BsController } from 'react-icons/bs';
import {
  getBookCoverUrl,
  getBookSpineStyle,
  normalizeOpenLibraryCoverUrl,
} from '../library/bookSpinePalette';
import { resolveBookRealCover } from '../library/realCoversRegistry';
import { hasImageFailed, markImageFailed } from '../../lib/imageCache';

/**
 * Unified calendar cover resolver used by both CalendarCoverStamp and calendarExport.js.
 * Prioritizes curated offline book covers before falling back to OpenLibrary/explicit URLs.
 */
export function resolveCalendarCoverUrl(item, mediaType = 'book', fallbackSrc = '') {
  const cleanFallback = typeof fallbackSrc === 'string' ? fallbackSrc.trim() : '';
  if (mediaType === 'game') {
    if (typeof item?.cover === 'string' && item.cover.trim()) return item.cover.trim();
    if (typeof item?.coverUrl === 'string' && item.coverUrl.trim()) return item.coverUrl.trim();
    return cleanFallback;
  }
  const curated = resolveBookRealCover(item);
  if (curated) return curated;
  const bookUrl = getBookCoverUrl(item, 'S');
  if (bookUrl) return bookUrl;
  return cleanFallback ? normalizeOpenLibraryCoverUrl(cleanFallback) : '';
}

function getSecondarySpineColor(secondaryItem, fallbackMediaType) {
  if (!secondaryItem) {
    return fallbackMediaType === 'game' ? 'var(--t-chart-gaming)' : 'var(--t-paper-accent)';
  }
  const isGame =
    secondaryItem.mediaType === 'game' ||
    (fallbackMediaType === 'game' && !secondaryItem.author && !secondaryItem.isbn && !secondaryItem.coverId);
  if (isGame) return 'var(--t-chart-gaming)';
  return getBookSpineStyle(secondaryItem).bg;
}

/**
 * Lightweight, 60fps single-<img> cover stamp for the 31–42 cell monthly calendar grid.
 * Avoids heavy hardcover shells, mix-blend-mode textures, filter drop-shadows, and backdrop blurs.
 */
export function CalendarCoverStamp({
  item,
  mediaType = 'book',
  src = '',
  title = '',
  extraCount = 0,
  secondaryItem = null,
  isFinished = false,
  rating = null,
  hasNotes = false,
  dayIndex = 0,
  className = '',
}) {
  const resolvedTitle = title || item?.title || (mediaType === 'game' ? 'Game' : 'Untitled');
  const lookupItem = item || (resolvedTitle ? { title: resolvedTitle } : null);
  const resolvedSrc = resolveCalendarCoverUrl(lookupItem, mediaType, src);

  const [failedSrc, setFailedSrc] = useState('');
  const showImage = Boolean(resolvedSrc) && failedSrc !== resolvedSrc && !hasImageFailed(resolvedSrc);

  const bookSpine = mediaType === 'book' ? getBookSpineStyle(lookupItem) : null;
  const tiltClass =
    typeof dayIndex === 'number'
      ? dayIndex % 2 === 0
        ? 'diary-cal-stamp-tilt-neg'
        : 'diary-cal-stamp-tilt-pos'
      : '';
  const sizeClass = className || 'w-[34px] h-[50px] sm:w-[46px] sm:h-[68px]';
  const showRating = isFinished && typeof rating === 'number' && Number.isFinite(rating) && rating > 0;
  const ratingText = showRating ? (Number.isInteger(rating) ? String(rating) : rating.toFixed(1)) : '';
  const peekingSpineColor = extraCount > 0 ? getSecondarySpineColor(secondaryItem, mediaType) : null;

  return (
    <div className={`relative inline-flex shrink-0 select-none ${sizeClass}`}>
      {/* Peeking 3px spine of the 2nd item logged on the same day */}
      {extraCount > 0 && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-[2px] bottom-[2px] -right-[3px] w-[3px] rounded-r-[2px]"
          style={{
            background: peekingSpineColor,
            boxShadow: 'inset 1px 0 0 rgba(0, 0, 0, 0.22)',
          }}
        />
      )}

      {/* Primary tactile cover stamp */}
      <div
        className={`diary-cal-stamp ${tiltClass} relative w-full h-full overflow-hidden`}
        style={
          mediaType === 'book'
            ? { background: bookSpine?.bg, color: bookSpine?.ink }
            : { background: 'var(--t-chip-bg)', color: 'var(--t-paper-ink)' }
        }
      >
        {showImage ? (
          <img
            src={resolvedSrc}
            alt={`${resolvedTitle} cover`}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover block"
            onError={() => {
              markImageFailed(resolvedSrc);
              setFailedSrc(resolvedSrc);
            }}
            onLoad={(event) => {
              if (event.currentTarget.naturalWidth <= 1 || event.currentTarget.naturalHeight <= 1) {
                markImageFailed(resolvedSrc);
                setFailedSrc(resolvedSrc);
              }
            }}
          />
        ) : mediaType === 'game' ? (
          <div
            className="w-full h-full flex flex-col items-center justify-center p-1 text-center"
            style={{
              background: 'color-mix(in srgb, var(--t-chart-gaming) 22%, var(--t-paper))',
              color: 'var(--t-chart-gaming)',
            }}
          >
            <span
              aria-hidden="true"
              className="w-3/4 h-[2px] rounded-full opacity-40 mb-1"
              style={{ background: 'currentColor' }}
            />
            <BsController className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
          </div>
        ) : (
          <div
            className="w-full h-full flex flex-col justify-between px-1 py-1 sm:px-1.5 sm:py-1.5 text-center"
            style={{ fontFamily: bookSpine?.fontFamily || 'var(--t-head)' }}
          >
            <span
              aria-hidden="true"
              className="block w-full h-[1px] opacity-40"
              style={{ background: bookSpine?.ink }}
            />
            <span className="text-[7px] sm:text-[8px] font-semibold leading-[1.15] line-clamp-2 break-words">
              {resolvedTitle}
            </span>
            <span
              aria-hidden="true"
              className="block w-full h-[1px] opacity-40"
              style={{ background: bookSpine?.ink }}
            />
          </div>
        )}

        {/* Subtle 1px left spine crease overlay */}
        <span
          aria-hidden="true"
          className="diary-cal-stamp-spine pointer-events-none absolute inset-0"
        />

        {/* Subtle rating pill when finished with rating */}
        {showRating && (
          <span
            className="pointer-events-none absolute bottom-[2px] left-1/2 -translate-x-1/2 px-1 py-[1px] rounded-full text-[7px] sm:text-[8px] font-bold leading-none whitespace-nowrap"
            style={{
              background: 'var(--t-badge-bg)',
              color: 'var(--t-badge-ink)',
            }}
          >
            <span style={{ color: 'var(--t-star)' }} aria-hidden="true">★</span>
            {ratingText}
          </span>
        )}
      </div>

      {/* Miniature Gold Wax Seal on top-right when finished */}
      {isFinished && (
        <span
          aria-label="Finished"
          title="Finished"
          className="diary-wax-seal-mini pointer-events-none absolute -top-1.5 -right-1.5 z-10 w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full flex items-center justify-center text-[8px] sm:text-[9px] font-bold leading-none"
        >
          ★
        </span>
      )}

      {/* Multi-item count pill on bottom-right */}
      {extraCount > 0 && (
        <span
          aria-label={`${extraCount} more`}
          className="pointer-events-none absolute -bottom-1 -right-1.5 z-10 px-1 py-[1px] rounded-full text-[7px] sm:text-[8px] font-bold leading-none diary-tabular"
          style={{
            background: 'var(--t-badge-bg)',
            color: 'var(--t-badge-ink)',
            boxShadow: '0 0 0 1px var(--t-paper)',
          }}
        >
          +{extraCount}
        </span>
      )}

      {/* Tiny 5px ink bookmark diamond in bottom-left when notes exist on this day */}
      {hasNotes && (
        <span
          aria-label="Has notes"
          title="Notes logged"
          className="pointer-events-none absolute -bottom-0.5 -left-0.5 z-10 w-[5px] h-[5px] rotate-45"
          style={{
            background: 'var(--t-paper-accent)',
            boxShadow: '0 0 0 1px var(--t-paper)',
          }}
        />
      )}
    </div>
  );
}

CalendarCoverStamp.propTypes = {
  item: PropTypes.object,
  mediaType: PropTypes.oneOf(['book', 'game']),
  src: PropTypes.string,
  title: PropTypes.string,
  extraCount: PropTypes.number,
  secondaryItem: PropTypes.object,
  isFinished: PropTypes.bool,
  rating: PropTypes.number,
  hasNotes: PropTypes.bool,
  dayIndex: PropTypes.number,
  className: PropTypes.string,
};

export default CalendarCoverStamp;
