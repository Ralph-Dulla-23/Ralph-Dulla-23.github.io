import React, { useState } from 'react';
import PropTypes from 'prop-types';
import { BsController } from 'react-icons/bs';
import { hasImageFailed, markImageFailed } from '../../lib/imageCache';

/**
 * Tactile game cover primitive for Diary surfaces.
 * Uses shared failed-URL tombstones (imageCache.js), 1x1 stub detection,
 * subtle physical case spine highlight, and clean controller fallback.
 */
export function DiaryGameCover({
  game,
  src: srcProp,
  alt: altProp,
  width,
  height,
  className = '',
  style,
  compact = false,
  loading = 'lazy',
  fetchPriority,
  showCaseEdge = true,
}) {
  const resolvedSrc = typeof srcProp === 'string' && srcProp.trim()
    ? srcProp.trim()
    : typeof game?.cover === 'string'
      ? game.cover.trim()
      : typeof game?.coverUrl === 'string'
        ? game.coverUrl.trim()
        : '';

  const [failedSrc, setFailedSrc] = useState('');
  const title = game?.title || altProp || 'Game';
  const showImage = Boolean(resolvedSrc) && failedSrc !== resolvedSrc && !hasImageFailed(resolvedSrc);

  return (
    <div
      className={`relative overflow-hidden select-none flex items-center justify-center ${className}`}
      style={{
        width,
        height,
        background: 'rgba(127, 110, 95, 0.18)',
        ...style,
      }}
    >
      {showImage ? (
        <img
          src={resolvedSrc}
          alt={altProp || `${title} cover`}
          width={typeof width === 'number' ? width : undefined}
          height={typeof height === 'number' ? height : undefined}
          loading={loading}
          fetchPriority={fetchPriority}
          decoding="async"
          className="w-full h-full object-cover"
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
      ) : (
        <div className={`w-full h-full flex flex-col items-center justify-center text-center ${compact ? 'p-1' : 'p-3'}`}>
          <BsController className={compact ? 'w-4 h-4 opacity-70' : 'w-7 h-7 opacity-60 mb-1'} aria-hidden="true" />
          {!compact && (
            <span className="diary-font-head text-[11px] font-semibold line-clamp-2 leading-tight">
              {title}
            </span>
          )}
        </div>
      )}

      {showCaseEdge && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, rgba(0, 0, 0, 0.28) 0%, rgba(255, 255, 255, 0.14) 4%, rgba(0, 0, 0, 0.06) 8%, transparent 18%, transparent 92%, rgba(0, 0, 0, 0.16) 100%)',
            boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.16), inset 0 -1px 2px rgba(0, 0, 0, 0.22)',
          }}
        />
      )}
    </div>
  );
}

DiaryGameCover.propTypes = {
  game: PropTypes.object,
  src: PropTypes.string,
  alt: PropTypes.string,
  width: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
  height: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
  className: PropTypes.string,
  style: PropTypes.object,
  compact: PropTypes.bool,
  loading: PropTypes.oneOf(['lazy', 'eager']),
  fetchPriority: PropTypes.oneOf(['high', 'low', 'auto']),
  showCaseEdge: PropTypes.bool,
};

export default DiaryGameCover;
