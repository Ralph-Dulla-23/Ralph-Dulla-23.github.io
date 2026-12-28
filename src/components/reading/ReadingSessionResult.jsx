import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { BsCheck2Circle, BsArrowRight } from 'react-icons/bs';
import { useNavigate } from 'react-router-dom';
import { useTimer } from '../../context/TimerContext';
import { DiaryBookCover } from '../ui/DiaryBookCover';
import { DiaryGameCover } from '../ui/DiaryGameCover';
import { acquireBodyScrollLock } from '../../lib/scrollLock';

const FOCUSABLE =
  'button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export default function ReadingSessionResult() {
  const { lastSessionResult: result, closeSessionResult } = useTimer();
  const navigate = useNavigate();
  const surfaceRef = useRef(null);
  const closeRef = useRef(closeSessionResult);

  useEffect(() => {
    closeRef.current = closeSessionResult;
  });

  useEffect(() => {
    if (!result) return undefined;
    const prevFocus = document.activeElement;
    const releaseScroll = acquireBodyScrollLock();
    const frame = requestAnimationFrame(() => {
      const items = surfaceRef.current?.querySelectorAll(FOCUSABLE);
      const target = items?.[0] || surfaceRef.current;
      target?.focus?.({ preventScroll: true });
    });

    const onKeyDown = (event) => {
      if (event.defaultPrevented) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current?.();
        return;
      }
      if (event.key !== 'Tab' || !surfaceRef.current) return;
      const items = Array.from(surfaceRef.current.querySelectorAll(FOCUSABLE));
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', onKeyDown);
      releaseScroll();
      prevFocus?.focus?.();
    };
  }, [result]);

  if (!result || typeof document === 'undefined') return null;

  const isBook = result.mediaType === 'book';
  const minutes = result.activeSeconds / 60;
  const pages = result.pagesRead;
  const canCalculateSpeed = isBook && pages > 0 && minutes > 0;
  const perHour = canCalculateSpeed ? (pages * 60) / minutes : null;
  const remaining =
    isBook && result.totalPages && result.endPage !== null
      ? Math.max(0, result.totalPages - result.endPage)
      : null;
  const remainingMinutes = canCalculateSpeed && remaining !== null ? (remaining * 60) / perHour : null;
  const timeText =
    result.activeSeconds >= 3600
      ? `${Math.floor(result.activeSeconds / 3600)}h ${Math.round((result.activeSeconds % 3600) / 60)}m`
      : `${result.activeSeconds === 0 ? 0 : Math.max(1, Math.round(minutes))}m`;

  const bookRecord = isBook
    ? {
        id: result.itemId,
        title: result.itemTitle,
        author: result.itemAuthor,
        cover: result.itemCover,
      }
    : null;

  const handleOpenDetail = () => {
    closeSessionResult();
    navigate(
      isBook
        ? `/app/books/${encodeURIComponent(result.itemId)}`
        : `/app/games/${encodeURIComponent(result.itemId)}`,
    );
  };

  return createPortal(
    <section
      ref={surfaceRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-results-title"
      className="diary-portal diary-results-entrance fixed inset-0 z-[130] overflow-y-auto"
      style={{
        background: 'var(--t-paper)',
        color: 'var(--t-paper-ink)',
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
    >
      <div className="max-w-lg mx-auto px-6 pt-12 pb-12 min-h-full flex flex-col">
        <p className="text-xs font-bold tracking-widest uppercase" style={{ color: 'var(--t-paper-muted)' }}>
          Saved to your diary
        </p>
        <h1 id="session-results-title" className="diary-font-head text-3xl font-semibold mt-1.5">
          {isBook ? 'Reading session saved' : 'Gaming session saved'}
        </h1>
        <p className="text-sm mt-1" style={{ color: 'var(--t-paper-muted)' }}>
          {result.date}
        </p>

        {isBook ? (
          <div className="diary-result-cover mx-auto my-9 flex justify-center">
            <DiaryBookCover book={bookRecord} size="M" width={128} height={176} loading="eager" />
          </div>
        ) : (
          <div className="diary-result-cover mx-auto my-9 flex justify-center">
            <DiaryGameCover
              game={{
                id: result.itemId,
                title: result.itemTitle,
                cover: result.itemCover,
              }}
              width={128}
              height={176}
              loading="eager"
              className="rounded-2xl"
              style={{ boxShadow: '0 14px 28px rgba(0,0,0,0.28)' }}
            />
          </div>
        )}

        <p className="diary-font-head text-center font-semibold text-xl mb-6">{result.itemTitle}</p>

        <div className="diary-result-stats space-y-3">
          <div className="rounded-2xl px-5 py-4" style={{ background: 'rgba(127, 110, 95, 0.1)' }}>
            <p className="text-sm">
              {isBook ? 'You read' : 'You played for'}{' '}
              <strong className="diary-font-head diary-tabular text-xl" style={{ color: 'var(--t-paper-accent)' }}>
                {isBook && pages !== null ? `${pages} pages in ${timeText}` : timeText}
              </strong>
            </p>
          </div>
          {canCalculateSpeed && (
            <div className="rounded-2xl px-5 py-4 text-sm" style={{ background: 'rgba(127, 110, 95, 0.1)' }}>
              Your reading pace{' '}
              <strong className="diary-font-head diary-tabular block text-xl mt-0.5" style={{ color: 'var(--t-paper-accent)' }}>
                {perHour.toFixed(1)} pages/hour
              </strong>
            </div>
          )}
          {remaining !== null && (
            <div className="rounded-2xl px-5 py-4 text-sm" style={{ background: 'rgba(127, 110, 95, 0.1)' }}>
              <strong className="diary-font-head diary-tabular text-xl" style={{ color: 'var(--t-paper-accent)' }}>
                {remaining}
              </strong>{' '}
              pages remaining
              {remainingMinutes !== null ? ` · about ${Math.round(remainingMinutes)} minutes at this pace` : ''}
            </div>
          )}
        </div>

        {result.progressWarning && (
          <p
            role="alert"
            className="mt-4 p-3 rounded-xl text-sm font-medium"
            style={{
              background: 'var(--t-danger-bg)',
              color: 'var(--t-danger-paper)',
              border: '1px solid var(--t-danger-border)',
            }}
          >
            Session saved, but book progress needs attention: {result.progressWarning}
          </p>
        )}

        <div className="mt-auto pt-10 space-y-2.5">
          <button
            type="button"
            onClick={handleOpenDetail}
            className="diary-press w-full min-h-[52px] rounded-full text-base font-bold flex items-center justify-center gap-2"
            style={{
              background: 'var(--t-paper-accent)',
              color: 'var(--t-paper-on-accent)',
            }}
          >
            <BsCheck2Circle aria-hidden="true" /> Open {isBook ? 'book' : 'game'} <BsArrowRight aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={closeSessionResult}
            className="diary-press w-full min-h-[44px] rounded-full text-xs font-bold"
            style={{ background: 'rgba(127, 110, 95, 0.14)', color: 'var(--t-paper-ink)' }}
          >
            Stay here
          </button>
        </div>
      </div>
    </section>,
    document.body,
  );
}
