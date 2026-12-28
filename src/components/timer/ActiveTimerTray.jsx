import React from 'react';
import { useElapsedDisplay } from '../../hooks/useElapsedDisplay';
import { useTimer } from '../../context/TimerContext';
import { DiaryBookCover } from '../ui/DiaryBookCover';
import { DiaryGameCover } from '../ui/DiaryGameCover';
import {
  BsPlayFill,
  BsPauseFill,
  BsCheck2Circle,
} from 'react-icons/bs';

function formatDuration(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;

  const pad = (n) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

export default function ActiveTimerTray() {
  const { activeTimer, pauseTimer, resumeTimer, openReview, focusVisible, showFocus } = useTimer();
  const elapsed = useElapsedDisplay(activeTimer, !focusVisible);

  if (!activeTimer || (activeTimer.state !== 'running' && activeTimer.state !== 'paused')) {
    return null;
  }

  const isRunning = activeTimer.state === 'running';
  const isBook = activeTimer.mediaType === 'book';
  const goalMinutes = Number(activeTimer.goalMinutes) || 0;
  const goalProgress = goalMinutes > 0 ? Math.min(1, elapsed / (goalMinutes * 60)) : 0;
  const beaconColor = isRunning
    ? (isBook ? 'var(--t-accent)' : 'var(--t-timer-game-beacon)')
    : 'var(--t-timer-paused-beacon)';
  const bookRecord = isBook
    ? {
        id: activeTimer.itemId,
        title: activeTimer.itemTitle,
        author: activeTimer.itemAuthor,
        cover: activeTimer.itemCover,
      }
    : null;

  return (
    <aside
      data-active-timer-tray
      inert={focusVisible}
      aria-hidden={focusVisible}
      role="region"
      aria-label="Active activity timer mini tray"
      className={`fixed left-3 right-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-[min(440px,calc(100vw-2rem))] z-40 rounded-[24px] overflow-hidden px-3 py-2 flex items-center justify-between gap-2.5 diary-mini-timer ${focusVisible ? 'pointer-events-none' : ''}`}
      style={{
        bottom: 'calc(5.85rem + env(safe-area-inset-bottom, 0px))',
        background: 'var(--t-surface-elevated)',
        color: 'var(--t-ink)',
        border: 'var(--t-line)',
        boxShadow: '0 14px 32px rgba(0, 0, 0, 0.36), inset 0 1px 0 rgba(255, 244, 222, 0.08)',
      }}
    >
      <span className="sr-only" aria-live="polite">
        {isRunning ? 'Timer running' : 'Timer paused'}
      </span>

      {/* Left: Tactile 3D Book Cover / Game Cover & Live Clock */}
      <button type="button" className="flex items-center gap-3 min-w-0 flex-1 text-left rounded-2xl py-0.5 pr-1 diary-press"
        aria-label={`Expand ${isBook ? 'reading' : 'gaming'} timer for ${activeTimer.itemTitle}`}
        onClick={(event) => {
          const bounds = event.currentTarget.closest('[data-active-timer-tray]')?.getBoundingClientRect();
          showFocus(bounds ? { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 } : null);
        }}
      >
        {isBook ? (
          <DiaryBookCover
            book={bookRecord}
            size="S"
            width={34}
            height={48}
            compact
          />
        ) : (
          <DiaryGameCover
            game={{
              id: activeTimer.itemId,
              title: activeTimer.itemTitle,
              cover: activeTimer.itemCover,
            }}
            width={34}
            height={48}
            compact
            className="rounded-[8px] shrink-0"
            style={{
              border: '1px solid var(--t-line-color)',
              boxShadow: '0 6px 12px rgba(0, 0, 0, 0.28)',
            }}
          />
        )}

        <div className="min-w-0 flex-1">
          <p className="diary-font-head text-[13px] font-semibold leading-tight truncate" style={{ color: 'var(--t-ink)' }}>
            {activeTimer.itemTitle}
          </p>
          <div className="flex items-center gap-1.5 mt-1 min-w-0">
            <span
              aria-hidden="true"
              className={`inline-block w-2 h-2 rounded-full shrink-0 diary-tray-beacon ${isRunning && !focusVisible ? 'diary-tray-beacon-running' : ''}`}
              style={{
                color: beaconColor,
                background: beaconColor,
              }}
            />
            <span className="text-xs font-semibold diary-tabular shrink-0" style={{ color: 'var(--t-ink)' }}>
              {formatDuration(elapsed)}
            </span>
            <span className="text-[11px] truncate" style={{ color: 'var(--t-muted)' }}>
              · {isRunning ? 'Tap to open' : 'Paused'}
            </span>
          </div>
        </div>
      </button>

      {/* Right: Pause/Resume + Finish Controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={isRunning ? pauseTimer : resumeTimer}
          className="diary-timer-control diary-press min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center cursor-pointer"
          style={{
            background: 'rgba(127, 110, 95, 0.2)',
            color: 'var(--t-ink)',
            border: '1px solid var(--t-line-color)',
          }}
          title={isRunning ? 'Pause timer' : 'Resume timer'}
          aria-label={isRunning ? 'Pause timer' : 'Resume timer'}
        >
          {isRunning ? <BsPauseFill className="w-5 h-5" /> : <BsPlayFill className="w-5 h-5 ml-0.5" />}
        </button>

        <button
          type="button"
          onClick={openReview}
          className="diary-press min-h-[44px] px-4 rounded-full text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm"
          style={{
            background: 'var(--t-accent)',
            color: 'var(--t-on-accent)',
          }}
          title="Review and save session"
          aria-label="Review and save session"
        >
          <BsCheck2Circle className="w-4 h-4" aria-hidden="true" />
          <span>Finish</span>
        </button>
      </div>

      {/* Hairline goal progress thread flush along bottom edge */}
      {goalMinutes > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-4 bottom-0 h-[2px] rounded-full overflow-hidden"
          style={{ background: 'rgba(127, 110, 95, 0.22)' }}
        >
          <div
            className="h-full w-full rounded-full transition-transform duration-700"
            style={{
              background: 'var(--t-accent)',
              transformOrigin: 'left',
              transform: `scaleX(${goalProgress})`,
            }}
          />
        </div>
      )}
    </aside>
  );
}
