import React, { useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import { BsPlus, BsX, BsCheck2, BsSearch } from 'react-icons/bs';
import { CalendarCoverStamp } from '../calendar/CalendarCoverStamp';
import { DiarySheetModal } from '../ui/DiarySheetModal';
import { formatDurationMinutes } from '../../domain/dates';
import { normalizeBookStatus } from '../../domain/status';
import { getBookStableId } from '../library/bookSpinePalette';

function formatShortDate(dateKey) {
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return '';
  const dt = new Date(`${dateKey}T12:00:00`);
  if (Number.isNaN(dt.getTime())) return dateKey;
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatStatusLabel(status) {
  switch (status) {
    case 'reading':
      return 'Reading';
    case 'rereading':
      return 'Rereading';
    case 'paused':
      return 'Paused';
    case 'want-to-read':
      return 'To read';
    default:
      return status || 'Book';
  }
}

/**
 * Editorial monthly reading list with three sections:
 * 1. Finished this month
 * 2. In progress this month (with honest start% -> end% ribbon)
 * 3. Planned for this month (Monthly TBR + DiarySheetModal picker)
 */
export function MonthBooksShelf({
  monthKey,
  monthLabel,
  scope = 'combined',
  finishedInMonth = [],
  inProgressInMonth = [],
  plannedBooks = [],
  plannedBookIds = [],
  allBooks = [],
  onTogglePlannedBook,
  savingPlan = false,
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const plannedIdSet = useMemo(() => new Set(plannedBookIds.map(String)), [plannedBookIds]);

  const pickerCandidates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (allBooks || [])
      .filter((book) => {
        if (!book) return false;
        const id = String(book.id ?? getBookStableId(book));
        const status = normalizeBookStatus(book.status);
        const eligible =
          plannedIdSet.has(id) ||
          status === 'want-to-read' ||
          status === 'reading' ||
          status === 'rereading' ||
          status === 'paused';
        if (!eligible) return false;
        if (!q) return true;
        const title = String(book.title || '').toLowerCase();
        const author = String(book.author || '').toLowerCase();
        return title.includes(q) || author.includes(q);
      })
      .sort((a, b) => {
        const aId = String(a.id ?? getBookStableId(a));
        const bId = String(b.id ?? getBookStableId(b));
        const aPlanned = plannedIdSet.has(aId) ? 0 : 1;
        const bPlanned = plannedIdSet.has(bId) ? 0 : 1;
        if (aPlanned !== bPlanned) return aPlanned - bPlanned;
        return String(a.title || '').localeCompare(String(b.title || ''));
      });
  }, [allBooks, plannedIdSet, searchQuery]);

  const showBooksSections = scope !== 'games';

  return (
    <div className="space-y-4">
      {/* 1. Finished this month */}
      <section className="diary-surface p-4 sm:p-5">
        <div className="flex items-baseline justify-between gap-2 mb-3">
          <h3 className="diary-font-head text-base font-semibold">
            Finished in {monthLabel}
          </h3>
          <span className="text-xs font-semibold diary-tabular" style={{ color: 'var(--t-muted)' }}>
            {finishedInMonth.length} {finishedInMonth.length === 1 ? 'title' : 'titles'}
          </span>
        </div>

        {finishedInMonth.length === 0 ? (
          <p className="text-xs leading-5" style={{ color: 'var(--t-muted)' }}>
            No completed {scope === 'games' ? 'games' : scope === 'books' ? 'books' : 'books or games'} dated in {monthLabel}.
          </p>
        ) : (
          <ul className="divide-y" style={{ borderColor: 'var(--t-line-color)' }}>
            {finishedInMonth.map((entry) => {
              const href =
                entry.mediaType === 'game'
                  ? `/app/games/${encodeURIComponent(entry.id)}`
                  : `/app/books/${encodeURIComponent(entry.id)}`;
              return (
                <li
                  key={`${entry.mediaType}-${entry.id}`}
                  className="py-2.5 first:pt-0 last:pb-0"
                  style={{ borderColor: 'var(--t-line-color)' }}
                >
                  <Link
                    to={href}
                    className="flex items-center gap-3 group rounded-xl py-0.5"
                  >
                    <CalendarCoverStamp
                      item={entry.item}
                      mediaType={entry.mediaType}
                      src={entry.coverUrl}
                      title={entry.title}
                      isFinished
                      rating={entry.rating}
                      className="w-[40px] h-[58px]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold leading-snug truncate group-hover:underline">
                        {entry.title}
                      </p>
                      {entry.author && (
                        <p className="text-xs truncate mt-0.5" style={{ color: 'var(--t-muted)' }}>
                          {entry.author}
                        </p>
                      )}
                      <div className="mt-1 flex items-center flex-wrap gap-x-2.5 gap-y-0.5 text-[11px] diary-tabular" style={{ color: 'var(--t-muted)' }}>
                        {entry.finishedOn && <span>Finished {formatShortDate(entry.finishedOn)}</span>}
                        {entry.pages > 0 && <span>{entry.pages.toLocaleString()}p</span>}
                      </div>
                    </div>
                    {entry.rating !== null && (
                      <span
                        className="shrink-0 text-xs font-bold diary-tabular inline-flex items-center gap-0.5"
                        style={{ color: 'var(--t-accent)' }}
                      >
                        <span style={{ color: 'var(--t-star)' }} aria-hidden="true">★</span>
                        {Number.isInteger(entry.rating) ? entry.rating : entry.rating.toFixed(1)}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* 2. In progress this month */}
      {showBooksSections && (
        <section className="diary-surface p-4 sm:p-5">
          <div className="flex items-baseline justify-between gap-2 mb-3">
            <h3 className="diary-font-head text-base font-semibold">In progress this month</h3>
            <span className="text-xs font-semibold diary-tabular" style={{ color: 'var(--t-muted)' }}>
              {inProgressInMonth.length} {inProgressInMonth.length === 1 ? 'book' : 'books'}
            </span>
          </div>

          {inProgressInMonth.length === 0 ? (
            <p className="text-xs leading-5" style={{ color: 'var(--t-muted)' }}>
              Log reading sessions to see active books and monthly page progress here.
            </p>
          ) : (
            <ul className="divide-y" style={{ borderColor: 'var(--t-line-color)' }}>
              {inProgressInMonth.map((entry) => {
                const hasPctSpan = entry.startPct !== null && entry.endPct !== null;
                return (
                  <li
                    key={entry.id}
                    className="py-2.5 first:pt-0 last:pb-0"
                    style={{ borderColor: 'var(--t-line-color)' }}
                  >
                    <Link
                      to={`/app/books/${encodeURIComponent(entry.id)}`}
                      className="flex items-center gap-3 group"
                    >
                      <CalendarCoverStamp
                        item={entry.item}
                        mediaType="book"
                        src={entry.coverUrl}
                        title={entry.title}
                        className="w-[38px] h-[54px]"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold leading-snug truncate group-hover:underline">
                          {entry.title}
                        </p>
                        {entry.author && (
                          <p className="text-xs truncate mt-0.5" style={{ color: 'var(--t-muted)' }}>
                            {entry.author}
                          </p>
                        )}
                        <div className="mt-1.5 flex items-center flex-wrap gap-2 text-[11px] diary-tabular">
                          {hasPctSpan && (
                            <span
                              className="inline-flex items-center px-2 py-0.5 rounded-full font-bold"
                              style={{
                                background: 'var(--t-cal-streak-bg)',
                                color: 'var(--t-ink)',
                                border: '1px solid var(--t-cal-streak-line)',
                              }}
                            >
                              {entry.startPct}% → {entry.endPct}%
                            </span>
                          )}
                          <span style={{ color: 'var(--t-muted)' }}>
                            {entry.pagesReadInMonth > 0
                              ? `${entry.pagesReadInMonth.toLocaleString()}p read`
                              : formatDurationMinutes(entry.minutesInMonth)}
                            {entry.pagesReadInMonth > 0 && entry.minutesInMonth > 0
                              ? ` · ${formatDurationMinutes(entry.minutesInMonth)}`
                              : ''}
                          </span>
                        </div>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {/* 3. Planned for this month (Monthly TBR) */}
      {showBooksSections && (
        <section className="diary-surface p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="min-w-0">
              <h3 className="diary-font-head text-base font-semibold">Planned for {monthLabel}</h3>
              <p className="text-xs mt-0.5" style={{ color: 'var(--t-muted)' }}>
                Monthly TBR shelf with estimated reading time at your pace
              </p>
            </div>
            {onTogglePlannedBook && (
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="diary-press shrink-0 inline-flex items-center gap-1 rounded-full px-3 min-h-[38px] text-xs font-bold"
                style={{
                  background: 'var(--t-chip-bg)',
                  color: 'var(--t-ink)',
                  border: '1px solid var(--t-line-color)',
                }}
              >
                <BsPlus className="w-4 h-4" aria-hidden="true" />
                Plan a book
              </button>
            )}
          </div>

          {plannedBooks.length === 0 ? (
            <p className="text-xs leading-5" style={{ color: 'var(--t-muted)' }}>
              No books planned for {monthLabel} yet. Tap Plan a book to set a light monthly reading stack.
            </p>
          ) : (
            <div className="flex gap-3 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
              {plannedBooks.map((pb) => (
                <div
                  key={pb.id}
                  className="relative w-[124px] shrink-0 rounded-xl p-2.5 flex flex-col gap-2"
                  style={{
                    background: 'var(--t-chip-bg)',
                    border: '1px solid var(--t-line-color)',
                  }}
                >
                  {onTogglePlannedBook && (
                    <button
                      type="button"
                      disabled={savingPlan}
                      onClick={() => onTogglePlannedBook(monthKey, pb.id)}
                      aria-label={`Remove ${pb.title} from ${monthLabel} plan`}
                      className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full inline-flex items-center justify-center"
                      style={{ background: 'var(--t-surface)', color: 'var(--t-muted)' }}
                    >
                      <BsX className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                  <Link
                    to={`/app/books/${encodeURIComponent(pb.id)}`}
                    className="flex flex-col items-start gap-2 min-w-0"
                  >
                    <CalendarCoverStamp
                      item={pb.book}
                      mediaType="book"
                      src={pb.coverUrl}
                      title={pb.title}
                      className="w-[46px] h-[68px]"
                    />
                    <div className="min-w-0 w-full">
                      <p className="text-xs font-semibold leading-snug line-clamp-2">{pb.title}</p>
                      <p className="text-[11px] mt-0.5 diary-tabular" style={{ color: 'var(--t-muted)' }}>
                        {pb.estimatedHours !== null
                          ? `~${pb.estimatedHours}h est.`
                          : pb.pages > 0
                            ? `${pb.pages}p`
                            : formatStatusLabel(pb.status)}
                      </p>
                    </div>
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Monthly TBR Picker Modal */}
      <DiarySheetModal
        isOpen={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title={`Plan books for ${monthLabel}`}
        subtitle="Choose titles from your to-read, reading, or paused shelves."
      >
        <div className="space-y-3">
          <div className="relative">
            <BsSearch
              className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: 'var(--t-paper-muted)' }}
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter books by title or author..."
              aria-label="Filter books to plan"
              className="diary-paper-input pl-9 pr-3 py-2.5"
            />
          </div>

          {pickerCandidates.length === 0 ? (
            <p className="text-xs py-4 text-center" style={{ color: 'var(--t-paper-muted)' }}>
              No matching want-to-read, reading, or paused books found.
            </p>
          ) : (
            <ul className="divide-y" style={{ borderColor: 'var(--t-sheet-border)' }}>
              {pickerCandidates.slice(0, 60).map((book) => {
                const id = String(book.id ?? getBookStableId(book));
                const isPlanned = plannedIdSet.has(id);
                const status = normalizeBookStatus(book.status);
                return (
                  <li
                    key={id}
                    className="py-2.5 flex items-center justify-between gap-3"
                    style={{ borderColor: 'var(--t-sheet-border)' }}
                  >
                    <div className="min-w-0 flex items-center gap-3">
                      <CalendarCoverStamp
                        item={book}
                        mediaType="book"
                        title={book.title}
                        className="w-[34px] h-[50px]"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{book.title || 'Untitled Book'}</p>
                        <p className="text-xs truncate" style={{ color: 'var(--t-paper-muted)' }}>
                          {book.author ? `${book.author} · ` : ''}{formatStatusLabel(status)}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={savingPlan}
                      onClick={() => onTogglePlannedBook?.(monthKey, id)}
                      aria-pressed={isPlanned}
                      className="diary-press shrink-0 min-h-[38px] px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1"
                      style={{
                        background: isPlanned ? 'var(--t-paper-accent)' : 'var(--t-chip-bg)',
                        color: isPlanned ? 'var(--t-paper-on-accent)' : 'var(--t-paper-ink)',
                        border: '1px solid var(--t-sheet-border)',
                      }}
                    >
                      {isPlanned ? (
                        <>
                          <BsCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Planned
                        </>
                      ) : (
                        <>
                          <BsPlus className="w-4 h-4" aria-hidden="true" />
                          Plan
                        </>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </DiarySheetModal>
    </div>
  );
}

MonthBooksShelf.propTypes = {
  monthKey: PropTypes.string.isRequired,
  monthLabel: PropTypes.string.isRequired,
  scope: PropTypes.oneOf(['combined', 'books', 'games']),
  finishedInMonth: PropTypes.array,
  inProgressInMonth: PropTypes.array,
  plannedBooks: PropTypes.array,
  plannedBookIds: PropTypes.array,
  allBooks: PropTypes.array,
  onTogglePlannedBook: PropTypes.func,
  savingPlan: PropTypes.bool,
};

export default MonthBooksShelf;
