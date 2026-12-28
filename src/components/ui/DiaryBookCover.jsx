import React, { useState } from 'react';
import PropTypes from 'prop-types';
import { getBookCoverUrl, getBookSpineStyle, normalizeOpenLibraryCoverUrl } from '../library/bookSpinePalette';
import { resolveBookRealCover } from '../library/realCoversRegistry';
import { hasImageFailed, markImageFailed } from '../../lib/imageCache';
import bookHardcoverShellImg from '../../assets/decor/book-hardcover-shell.webp';
import bookCoverTextureImg from '../../assets/decor/book-cover-texture.webp';

/**
 * Tactile 3D illustrated hardcover book cover for all Diary surfaces.
 * Composites real book artwork cleanly onto a painted hardcover shell (with cloth spine ridge,
 * layered cream page block on the right edge, and matte book-jacket grain/hinge lighting).
 */
export function DiaryBookCover({
  book,
  src: srcProp,
  size = 'M',
  width,
  height,
  className = '',
  style,
  compact = false,
  showCrease = true,
  loading = 'lazy',
  fetchPriority,
  sheen = false,
  interactive = false,
}) {
  const curatedCover = !srcProp ? resolveBookRealCover(book) : '';
  const resolvedSrc = curatedCover || normalizeOpenLibraryCoverUrl(srcProp || getBookCoverUrl(book, size));
  const [failedSrc, setFailedSrc] = useState('');
  const spine = getBookSpineStyle(book);
  const showImage =
    Boolean(resolvedSrc) && failedSrc !== resolvedSrc && !hasImageFailed(resolvedSrc);
  const title = book?.title || 'Untitled book';
  const author = book?.author || '';

  return (
    <div
      className={`relative shrink-0 select-none ${interactive ? 'diary-cover-hinge ' : ''}${className}`}
      style={{
        width,
        height,
        filter: 'drop-shadow(0 8px 14px rgba(0, 0, 0, 0.42)) drop-shadow(0 2px 3px rgba(0, 0, 0, 0.36))',
        ...style,
      }}
    >
      {/* Painted 3D physical hardcover shell: cloth spine ridge (left) + layered cream page edges (right) */}
      <img
        src={bookHardcoverShellImg}
        alt=""
        aria-hidden="true"
        decoding="async"
        className="pointer-events-none select-none absolute inset-0 w-full h-full object-fill"
      />

      {/* Front hardcover board artwork window aligned pixel-for-pixel to the painted shell */}
      <div
        className="absolute overflow-hidden"
        style={{
          left: '6.8%',
          right: '6.8%',
          top: '1.3%',
          bottom: '1.7%',
          borderRadius: '1px 3px 3px 1px',
          background: spine.background,
          color: spine.ink,
        }}
      >
        {showImage ? (
          <img
            src={resolvedSrc}
            alt={`${title} cover`}
            width={typeof width === 'number' ? width : undefined}
            height={typeof height === 'number' ? height : undefined}
            loading={loading}
            fetchPriority={fetchPriority}
            decoding="async"
            className="diary-cover-image w-full h-full object-cover"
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
          <div
            className={`w-full h-full flex flex-col justify-between ${compact ? 'p-1.5 pl-2' : 'p-2.5 pl-3'}`}
            style={{ fontFamily: spine.fontFamily }}
          >
            <div className={`${compact ? 'text-[9px]' : 'text-xs'} font-semibold leading-tight line-clamp-3`}>
              {title}
            </div>
            {!compact && author && (
              <div className="text-[10px] opacity-80 truncate">{author}</div>
            )}
          </div>
        )}

        {/* Tactile matte gouache paper grain, hinge groove, and warm candlelight sheen */}
        {showCrease && (
          <>
            <img
              src={bookCoverTextureImg}
              alt=""
              aria-hidden="true"
              decoding="async"
              className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover"
              style={{ mixBlendMode: 'soft-light', opacity: 0.72 }}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'linear-gradient(90deg, rgba(16, 10, 6, 0.36) 0%, rgba(255, 240, 210, 0.14) 5.5%, rgba(16, 10, 6, 0.08) 10%, transparent 22%, transparent 90%, rgba(16, 10, 6, 0.18) 100%)',
              }}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background: 'rgba(42, 26, 12, 0.06)',
                boxShadow:
                  'inset 0 1px 0 rgba(255, 240, 210, 0.22), inset 0 -2px 4px rgba(0, 0, 0, 0.24)',
              }}
            />
          </>
        )}
        {sheen && (
          <span
            aria-hidden="true"
            className="diary-cover-sheen-sweep pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(105deg, transparent 22%, rgba(255, 240, 206, 0.28) 48%, rgba(255, 248, 226, 0.08) 62%, transparent 80%)',
            }}
          />
        )}
      </div>
    </div>
  );
}

DiaryBookCover.propTypes = {
  book: PropTypes.object,
  src: PropTypes.string,
  size: PropTypes.oneOf(['S', 'M', 'L']),
  width: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
  height: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
  className: PropTypes.string,
  style: PropTypes.object,
  compact: PropTypes.bool,
  showCrease: PropTypes.bool,
  loading: PropTypes.oneOf(['lazy', 'eager']),
  fetchPriority: PropTypes.oneOf(['high', 'low', 'auto']),
  sheen: PropTypes.bool,
  interactive: PropTypes.bool,
};

export default DiaryBookCover;
