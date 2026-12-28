import React, { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { useTimer } from '../../context/TimerContext';
import { getCurrentLocalDateKey } from '../../domain/dates';
import { formatClock } from '../../hooks/useElapsedDisplay';
import { DiarySheetModal } from '../ui/DiarySheetModal';
import {
  BsCheck2,
  BsTrash3,
  BsArrowCounterclockwise,
  BsExclamationTriangle,
  BsKeyboard,
  BsPlus,
  BsDash,
} from 'react-icons/bs';

function computeSteppedEndPage(currentEndPage, step, minStartPage = 0, totalPages = null) {
  const parsedMin = Number(minStartPage);
  const safeMin = Math.max(0, Number.isFinite(parsedMin) ? Math.floor(parsedMin) : 0);
  const parsedMax = Number(totalPages);
  const safeMax =
    totalPages !== null && totalPages !== undefined && Number.isFinite(parsedMax) && parsedMax > 0
      ? Math.floor(parsedMax)
      : Number.MAX_SAFE_INTEGER;
  const effectiveMax = Math.max(safeMin, safeMax);
  const parsedCurrent =
    currentEndPage === '' || currentEndPage === null || currentEndPage === undefined
      ? Number.NaN
      : Number(currentEndPage);
  const base = Number.isFinite(parsedCurrent) ? Math.floor(parsedCurrent) : safeMin;
  const delta = Number.isFinite(Number(step)) ? Math.trunc(Number(step)) : 0;
  return Math.max(safeMin, Math.min(effectiveMax, base + delta));
}

function getStoredDraft(timer) {
  try {
    const stored = JSON.parse(sessionStorage.getItem(`diary-session-draft-${timer.sessionId}`) || 'null');
    return stored && stored.timerId === timer.timerId ? stored : null;
  } catch {
    return null;
  }
}

// DiarySheetModal supplies accessible role="dialog" and aria-modal="true" semantics.
function ReviewForm({ activeTimer, cancelReview, saveSession, discardTimer }) {
  const isBook = activeTimer.mediaType === 'book';
  const isSaving = activeTimer.state === 'saving';
  const duration = Math.max(0, Math.floor((Number(activeTimer.accumulatedActiveMs) || 0) / 1000));
  const originalPage = Math.max(0, Number(activeTimer.fromPage) || 0);
  const totalPages = Number(activeTimer.totalPages) > 0 ? Number(activeTimer.totalPages) : null;
  const draft = getStoredDraft(activeTimer);

  const [startPage, setStartPage] = useState(draft?.startPage ?? originalPage);
  const [endPage, setEndPage] = useState(draft?.endPage ?? originalPage);
  const [sessionDate, setSessionDate] = useState(draft?.date ?? getCurrentLocalDateKey());
  const [notes, setNotes] = useState(draft?.notes ?? '');
  const [keyboardMode, setKeyboardMode] = useState(false);
  const [errorMsg, setErrorMsg] = useState(activeTimer.saveError || '');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const hasEditedRef = useRef(false);

  const start = Number(startPage);
  const end = Number(endPage);
  const validRange =
    Number.isInteger(start) &&
    Number.isInteger(end) &&
    start >= 0 &&
    end >= start &&
    (totalPages === null || end <= totalPages);
  const pagesRead = validRange ? end - start : 0;

  useEffect(() => {
    if (!hasEditedRef.current) return;
    try {
      sessionStorage.setItem(
        `diary-session-draft-${activeTimer.sessionId}`,
        JSON.stringify({
          timerId: activeTimer.timerId,
          startPage,
          endPage,
          date: sessionDate,
          notes,
        }),
      );
    } catch {
      // WebView private mode may block session storage.
    }
  }, [activeTimer.sessionId, activeTimer.timerId, startPage, endPage, sessionDate, notes]);

  const changeStart = (value) => {
    hasEditedRef.current = true;
    setStartPage(value);
    setErrorMsg('');
  };
  const changeEnd = (value) => {
    hasEditedRef.current = true;
    setEndPage(value);
    setErrorMsg('');
  };
  const changeDate = (value) => {
    hasEditedRef.current = true;
    setSessionDate(value);
  };
  const changeNotes = (value) => {
    hasEditedRef.current = true;
    setNotes(value);
  };
  const adjustEnd = (step) => {
    hasEditedRef.current = true;
    setErrorMsg('');
    setEndPage((prev) => computeSteppedEndPage(prev, step, startPage, totalPages));
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (isSaving) return;
    if (isBook && !validRange) {
      setErrorMsg(
        totalPages === null
          ? 'Ending page must be a whole number equal to or greater than starting page.'
          : `Ending page must be between ${start} and ${totalPages}.`,
      );
      return;
    }
    setErrorMsg('');
    try {
      const result = await saveSession({
        startPage: start,
        endPage: end,
        notes,
        date: sessionDate || getCurrentLocalDateKey(),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Manila',
      });
      if (result?.success) {
        try {
          sessionStorage.removeItem(`diary-session-draft-${activeTimer.sessionId}`);
        } catch {
          // WebView private mode may block session storage.
        }
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Session could not be saved. Your draft is still here.');
    }
  };

  return (
    <DiarySheetModal
      isOpen
      onClose={() => {
        if (!isSaving) cancelReview();
      }}
      title={isBook ? 'What page are you on?' : 'Save gaming session'}
      subtitle={`${activeTimer.itemTitle} · ${formatClock(duration)} active`}
      maxWidth={480}
    >
      <form
        id="diary-save-session-form"
        aria-label="Save session review form"
        onSubmit={handleSave}
        className="diary-review-entrance space-y-5"
      >
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl p-3.5" style={{ background: 'rgba(127, 110, 95, 0.1)' }}>
            <p className="text-xs" style={{ color: 'var(--t-paper-muted)' }}>Active time</p>
            <p className="diary-font-head diary-tabular text-xl font-semibold mt-1" style={{ color: 'var(--t-paper-accent)' }}>
              {formatClock(duration)}
            </p>
          </div>
          <div className="rounded-2xl p-3.5" style={{ background: 'rgba(127, 110, 95, 0.1)' }}>
            <p className="text-xs" style={{ color: 'var(--t-paper-muted)' }}>{isBook ? 'Pages read' : 'Activity'}</p>
            <p className="diary-font-head diary-tabular text-xl font-semibold mt-1" style={{ color: 'var(--t-paper-accent)' }}>
              {isBook ? pagesRead : 'Gaming'}
            </p>
          </div>
        </div>

        {isBook && (
          <div className="rounded-2xl p-4" style={{ background: 'rgba(127, 110, 95, 0.08)', border: '1px solid var(--t-line-color)' }}>
            <div className="flex justify-between items-center mb-3">
              <span className="text-xs font-semibold" style={{ color: 'var(--t-paper-muted)' }}>
                Started at page {startPage}
              </span>
              <button
                type="button"
                onClick={() => setKeyboardMode((v) => !v)}
                className="text-xs font-bold underline underline-offset-4 inline-flex items-center gap-1 min-h-[44px]"
                style={{ color: 'var(--t-paper-ink)' }}
              >
                <BsKeyboard aria-hidden="true" />
                {keyboardMode ? 'Use stepper' : 'Use keyboard'}
              </button>
            </div>

            {keyboardMode ? (
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs font-semibold">
                  Start page
                  <input
                    aria-label="Start page"
                    type="number"
                    inputMode="numeric"
                    min="0"
                    max={totalPages ?? undefined}
                    value={startPage}
                    onChange={(e) => changeStart(e.target.value)}
                    className="diary-paper-input mt-1.5 py-2.5 px-3 text-base"
                  />
                </label>
                <label className="text-xs font-semibold">
                  End page
                  <input
                    aria-label="End page"
                    type="number"
                    inputMode="numeric"
                    min={startPage}
                    max={totalPages ?? undefined}
                    value={endPage}
                    onChange={(e) => changeEnd(e.target.value)}
                    className="diary-paper-input mt-1.5 py-2.5 px-3 text-base"
                  />
                </label>
              </div>
            ) : (
              <div className="diary-page-selector flex items-center justify-center gap-5 my-2">
                <button
                  type="button"
                  onClick={() => adjustEnd(-1)}
                  aria-label="One page less"
                  className="w-14 h-14 rounded-full flex items-center justify-center text-2xl select-none touch-manipulation"
                  style={{ border: '2px solid var(--t-paper-ink)', color: 'var(--t-paper-ink)' }}
                >
                  <BsDash />
                </button>
                <div className="text-center min-w-[110px]">
                  <p className="diary-font-head diary-tabular text-5xl font-semibold leading-none">{endPage}</p>
                  {totalPages && (
                    <p className="text-xs mt-1.5" style={{ color: 'var(--t-paper-muted)' }}>
                      of {totalPages}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => adjustEnd(1)}
                  aria-label="One page more"
                  className="w-14 h-14 rounded-full flex items-center justify-center text-2xl select-none touch-manipulation"
                  style={{ background: 'var(--t-paper-accent)', color: 'var(--t-paper-on-accent)' }}
                >
                  <BsPlus />
                </button>
              </div>
            )}

            <div className="flex items-center justify-center gap-2.5 mt-4">
              <button
                type="button"
                onClick={() => adjustEnd(-10)}
                className="diary-press rounded-full px-4 min-h-[44px] text-xs font-bold select-none touch-manipulation"
                style={{ background: 'rgba(127, 110, 95, 0.14)', color: 'var(--t-paper-ink)' }}
              >
                −10 pages
              </button>
              <button
                type="button"
                onClick={() => adjustEnd(10)}
                className="diary-press rounded-full px-4 min-h-[44px] text-xs font-bold select-none touch-manipulation"
                style={{ background: 'rgba(127, 110, 95, 0.14)', color: 'var(--t-paper-ink)' }}
              >
                +10 pages
              </button>
            </div>
          </div>
        )}

        <div>
          <label htmlFor="session-date" className="block text-xs font-bold mb-1.5" style={{ color: 'var(--t-paper-muted)' }}>
            Session date
          </label>
          <input
            id="session-date"
            type="date"
            value={sessionDate}
            onChange={(e) => changeDate(e.target.value)}
            className="diary-paper-input px-3.5 py-2.5"
          />
        </div>

        <div>
          <label htmlFor="session-reflection" className="block text-xs font-bold mb-1.5" style={{ color: 'var(--t-paper-muted)' }}>
            {isBook ? 'Reading notes (private, optional)' : 'Gaming notes (private, optional)'}
          </label>
          <textarea
            id="session-reflection"
            value={notes}
            onChange={(e) => changeNotes(e.target.value)}
            rows="3"
            placeholder="A thought or quote worth remembering..."
            className="diary-paper-input resize-y rounded-2xl p-3.5 text-sm"
          />
        </div>

        {errorMsg && (
          <p
            className="p-3 rounded-xl text-sm font-semibold"
            role="alert"
            style={{
              background: 'var(--t-danger-bg)',
              color: 'var(--t-danger-paper)',
              border: '1px solid var(--t-danger-border)',
            }}
          >
            {errorMsg}
          </p>
        )}

        <div className="space-y-2.5 pt-1">
          <button
            type="submit"
            disabled={isSaving}
            className="diary-press w-full min-h-[52px] rounded-full font-bold text-base inline-flex items-center justify-center gap-2 disabled:opacity-50"
            style={{
              background: 'var(--t-paper-accent)',
              color: 'var(--t-paper-on-accent)',
            }}
          >
            <BsCheck2 className="text-lg" aria-hidden="true" />
            {isSaving ? 'Saving session...' : 'Save session'}
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={isSaving}
              onClick={cancelReview}
              className="diary-press rounded-full min-h-[44px] text-xs font-bold inline-flex justify-center gap-1.5 items-center"
              style={{ background: 'rgba(127, 110, 95, 0.14)', color: 'var(--t-paper-ink)' }}
            >
              <BsArrowCounterclockwise aria-hidden="true" /> {isBook ? 'Keep reading' : 'Keep playing'}
            </button>

            {confirmDiscard ? (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => {
                  try {
                    sessionStorage.removeItem(`diary-session-draft-${activeTimer.sessionId}`);
                  } catch {
                    // WebView private mode may block session storage.
                  }
                  discardTimer();
                }}
                className="diary-press rounded-full min-h-[44px] text-xs font-bold"
                style={{ background: 'var(--t-danger-paper)', color: 'var(--t-on-danger, #FFF8EC)' }}
              >
                Confirm discard
              </button>
            ) : (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setConfirmDiscard(true)}
                className="diary-press rounded-full min-h-[44px] text-xs font-bold inline-flex justify-center gap-1.5 items-center"
                style={{
                  background: 'var(--t-danger-bg)',
                  color: 'var(--t-danger-paper)',
                  border: '1px solid var(--t-danger-border)',
                }}
              >
                <BsTrash3 aria-hidden="true" /> Discard
              </button>
            )}
          </div>
        </div>
      </form>
    </DiarySheetModal>
  );
}

ReviewForm.propTypes = {
  activeTimer: PropTypes.object.isRequired,
  cancelReview: PropTypes.func.isRequired,
  saveSession: PropTypes.func.isRequired,
  discardTimer: PropTypes.func.isRequired,
};

export default function ActivityTimerReviewModal() {
  const { activeTimer, isModalOpen, timerConflict, resolveConflict, cancelReview, saveSession, discardTimer } = useTimer();

  if (timerConflict) {
    return (
      <DiarySheetModal
        isOpen
        onClose={() => resolveConflict('keep')}
        title="A timer is already active"
        maxWidth={400}
        zIndex={360}
      >
        <div className="text-center space-y-4">
          <BsExclamationTriangle className="text-3xl mx-auto" style={{ color: 'var(--t-paper-accent)' }} aria-hidden="true" />
          <p className="text-sm leading-relaxed" style={{ color: 'var(--t-paper-muted)' }}>
            You have an active session for <strong>{timerConflict.current?.itemTitle}</strong>. Replacing it will discard unsaved time.
          </p>
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={() => resolveConflict('keep')}
              className="diary-press w-full min-h-[46px] rounded-full text-sm font-bold"
              style={{ background: 'rgba(127, 110, 95, 0.14)', color: 'var(--t-paper-ink)' }}
            >
              Keep existing session
            </button>
            <button
              type="button"
              onClick={() => resolveConflict('replace')}
              className="diary-press w-full min-h-[46px] rounded-full text-sm font-bold"
              style={{ background: 'var(--t-danger-paper)', color: 'var(--t-on-danger, #FFF8EC)' }}
            >
              Discard it and start another
            </button>
          </div>
        </div>
      </DiarySheetModal>
    );
  }

  if (!activeTimer || !['review', 'saving'].includes(activeTimer.state) || !isModalOpen) return null;
  return (
    <ReviewForm
      key={activeTimer.sessionId || activeTimer.timerId}
      activeTimer={activeTimer}
      cancelReview={cancelReview}
      saveSession={saveSession}
      discardTimer={discardTimer}
    />
  );
}
