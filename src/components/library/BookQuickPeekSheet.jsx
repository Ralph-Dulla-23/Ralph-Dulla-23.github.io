import React from 'react';
import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import { BsPlayFill, BsPencil, BsTrash, BsArrowUpRight, BsStarFill, BsX, BsPalette2 } from 'react-icons/bs';
import { DiarySheetModal } from '../ui/DiarySheetModal';
import { DiaryBookCover } from '../ui/DiaryBookCover';
import { useTimer } from '../../context/TimerContext';
import { getBookStableId } from './bookSpinePalette';
import { formatBookSeriesTag } from '../../data/bookSeries';

export function BookQuickPeekSheet({ book, isOpen, onClose, onStartReading, onEdit, onDelete, onCustomizeSpine }) {
  const { activeTimer } = useTimer();
  if (!book) return null;
  const id = getBookStableId(book);
  const total = Number(book.pages) || 0;
  const current = Math.max(0, Number(book.currentPage) || 0);
  const ratio = total > 0 ? Math.max(0, Math.min(1, current / total)) : 0;
  const isCurrentTimer = Boolean(
    activeTimer &&
      activeTimer.mediaType === 'book' &&
      String(activeTimer.itemId) === String(id) &&
      ['running', 'paused'].includes(activeTimer.state),
  );

  const statusText =
    book.status === 'reading' || book.status === 'rereading'
      ? total > 0
        ? `Page ${current} of ${total} (${Math.round(ratio * 100)}%)`
        : `Reading · Page ${current}`
      : book.status === 'completed'
        ? `Finished${total > 0 ? ` · ${total} pages` : ''}`
        : `On the shelf${total > 0 ? ` · ${total} pages` : ''}`;

  return (
    <DiarySheetModal
      isOpen={isOpen}
      onClose={onClose}
      hideHeader
      ariaLabel={book.title}
      maxWidth={460}
      zIndex={320}
    >
      <div className="pt-1 relative">
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${book.title} quick peek`}
          className="diary-press absolute top-0 right-0 min-w-[44px] min-h-[44px] rounded-2xl inline-flex items-center justify-center"
          style={{
            background: 'var(--t-sheet-item-bg)',
            color: 'var(--t-sheet-ink)',
            border: '1px solid var(--t-sheet-border)',
          }}
        >
          <BsX className="w-6 h-6" aria-hidden="true" />
        </button>

        <div className="flex gap-4 pr-12">
          <div className="diary-cover-open shrink-0">
            <DiaryBookCover book={book} width={108} height={162} sheen interactive />
          </div>

          <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
            <div>
              <h2 className="diary-font-head font-semibold text-xl leading-snug line-clamp-3">
                {book.title}
              </h2>
              <p className="text-sm mt-1 truncate" style={{ color: 'var(--t-paper-muted)' }}>
                {book.author || 'Unknown author'}
              </p>
              {formatBookSeriesTag(book) && (
                <p
                  className="text-[11px] font-semibold mt-1 truncate"
                  style={{ color: 'var(--t-paper-accent)' }}
                >
                  {formatBookSeriesTag(book)}
                </p>
              )}
              <p
                className="text-xs font-semibold mt-3 diary-tabular flex items-center gap-1.5"
                style={{ color: 'var(--t-paper-ink)' }}
              >
                {book.status === 'completed' && (
                  <span
                    aria-hidden="true"
                    className="diary-wax-seal-stamp inline-flex items-center justify-center w-[18px] h-[18px] rounded-full shrink-0"
                    style={{
                      background:
                        'radial-gradient(circle at 35% 30%, #e7b865 0%, #c17c3a 58%, #8f4722 100%)',
                      color: '#fff6e3',
                      boxShadow:
                        'inset 0 1px 1px rgba(255, 245, 215, 0.55), inset 0 -1px 2px rgba(66, 26, 10, 0.55), 0 1px 2px rgba(0, 0, 0, 0.28)',
                      border: '1px solid rgba(255, 234, 188, 0.35)',
                    }}
                  >
                    <BsStarFill className="w-2.5 h-2.5" />
                  </span>
                )}
                <span>{statusText}</span>
              </p>
              {Number(book.rating) > 0 && (
                <p className="text-xs font-bold mt-1.5 inline-flex items-center gap-1" style={{ color: 'var(--t-paper-accent)' }}>
                  <BsStarFill className="w-3 h-3" aria-hidden="true" />
                  Rated {book.rating}
                </p>
              )}
              {Array.isArray(book.customShelves) && book.customShelves.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-2">
                  {book.customShelves.slice(0, 3).map((shelf) => (
                    <span
                      key={shelf}
                      className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                      style={{
                        background: 'var(--t-sheet-item-bg)',
                        color: 'var(--t-sheet-ink)',
                        border: '1px solid var(--t-sheet-border)',
                      }}
                    >
                      {shelf}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {total > 0 && (
              <div
                className="h-1.5 rounded-full overflow-hidden mt-3"
                style={{ background: 'rgba(127, 110, 95, 0.24)' }}
              >
                <div
                  className="diary-progress-reveal h-full rounded-full"
                  style={{
                    background: 'var(--t-paper-accent)',
                    '--progress-ratio': ratio,
                    transformOrigin: 'left',
                    transform: `scaleX(${ratio})`,
                  }}
                />
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            onClose();
            onStartReading(book);
          }}
          className="diary-press mt-5 w-full min-h-[50px] rounded-full font-bold text-base inline-flex items-center justify-center gap-2"
          style={{
            background: 'var(--t-paper-accent)',
            color: 'var(--t-paper-on-accent)',
          }}
        >
          <BsPlayFill className="w-5 h-5" aria-hidden="true" />
          {isCurrentTimer
            ? activeTimer.state === 'paused'
              ? 'Resume reading timer'
              : 'Open active timer'
            : 'Start reading'}
        </button>

        <div className={`mt-3 grid gap-2 ${onCustomizeSpine ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}>
          <Link
            to={`/app/books/${encodeURIComponent(id)}`}
            onClick={onClose}
            className="diary-press min-h-[44px] rounded-2xl text-xs font-bold inline-flex items-center justify-center gap-1"
            style={{
              background: 'var(--t-sheet-item-bg)',
              color: 'var(--t-sheet-ink)',
              border: '1px solid var(--t-sheet-border)',
            }}
          >
            Details <BsArrowUpRight aria-hidden="true" />
          </Link>
          {onCustomizeSpine && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onCustomizeSpine(book);
              }}
              className="diary-press min-h-[44px] rounded-2xl text-xs font-bold inline-flex items-center justify-center gap-1.5"
              style={{
                background: 'var(--t-sheet-item-bg)',
                color: 'var(--t-sheet-ink)',
                border: '1px solid var(--t-sheet-border)',
              }}
            >
              <BsPalette2 className="w-3.5 h-3.5" aria-hidden="true" /> Spine
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onClose();
              onEdit(book);
            }}
            className="diary-press min-h-[44px] rounded-2xl text-xs font-bold inline-flex items-center justify-center gap-1.5"
            style={{
              background: 'var(--t-sheet-item-bg)',
              color: 'var(--t-sheet-ink)',
              border: '1px solid var(--t-sheet-border)',
            }}
          >
            <BsPencil className="w-3.5 h-3.5" aria-hidden="true" /> Edit
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onDelete(id);
            }}
            className="diary-press min-h-[44px] rounded-2xl text-xs font-bold inline-flex items-center justify-center gap-1.5"
            style={{
              background: 'var(--t-danger-bg)',
              color: 'var(--t-danger-paper)',
              border: '1px solid var(--t-danger-border)',
            }}
          >
            <BsTrash className="w-3.5 h-3.5" aria-hidden="true" /> Delete
          </button>
        </div>
      </div>
    </DiarySheetModal>
  );
}

BookQuickPeekSheet.propTypes = {
  book: PropTypes.object,
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onStartReading: PropTypes.func.isRequired,
  onEdit: PropTypes.func.isRequired,
  onDelete: PropTypes.func.isRequired,
  onCustomizeSpine: PropTypes.func,
};

export default BookQuickPeekSheet;
