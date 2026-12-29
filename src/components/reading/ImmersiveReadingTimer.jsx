import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import PropTypes from 'prop-types';
import { BsArrowLeft, BsController, BsPauseFill, BsPlayFill, BsStopwatch } from 'react-icons/bs';
import { useTimer } from '../../context/TimerContext';
import { useElapsedDisplay, formatClock } from '../../hooks/useElapsedDisplay';
import { useCircularReveal } from '../motion/useCircularReveal';
import { acquireBodyScrollLock } from '../../lib/scrollLock';
import readingPendantLampImg from '../../assets/decor/reading-pendant-lamp.webp';

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
const DIGIT_CELL_EM = 1.12;

const LAMP_NEXT_MODE = {
  warm: 'candlelight',
  candlelight: 'dark',
  dark: 'warm',
};

const LAMP_MODE_LABELS = {
  warm: 'Warm glow',
  candlelight: 'Candlelight',
  dark: 'Night dim',
};

// Deterministic peripheral fireflies: upper lamp cone (top 10-35%) and outer flanks (left 4-24% / 76-94%)
// 9 always visible on mobile + 3 desktop-only (hidden sm:block)
const FIREFLY_SPECS = [
  { id: 'ff-0', left: '14%', top: '24%', size: 20, path: 'a', dur: '13s', delay: '-2.1s', pulse: '4.1s', pulseDelay: '-0.8s', alt: false, desktopOnly: false },
  { id: 'ff-1', left: '84%', top: '22%', size: 18, path: 'b', dur: '17s', delay: '-5.4s', pulse: '5.3s', pulseDelay: '-2.1s', alt: true, desktopOnly: false },
  { id: 'ff-2', left: '8%', top: '52%', size: 22, path: 'c', dur: '19s', delay: '-8.7s', pulse: '4.7s', pulseDelay: '-1.5s', alt: false, desktopOnly: false },
  { id: 'ff-3', left: '88%', top: '56%', size: 16, path: 'a', dur: '11s', delay: '-3.6s', pulse: '3.7s', pulseDelay: '-0.4s', alt: false, desktopOnly: false },
  { id: 'ff-4', left: '22%', top: '16%', size: 15, path: 'b', dur: '21s', delay: '-11.2s', pulse: '6.1s', pulseDelay: '-3.3s', alt: true, desktopOnly: false },
  { id: 'ff-5', left: '76%', top: '15%', size: 17, path: 'c', dur: '15s', delay: '-6.5s', pulse: '5.9s', pulseDelay: '-2.7s', alt: false, desktopOnly: false },
  { id: 'ff-6', left: '11%', top: '72%', size: 19, path: 'b', dur: '17s', delay: '-13.1s', pulse: '4.3s', pulseDelay: '-1.9s', alt: true, desktopOnly: false },
  { id: 'ff-7', left: '85%', top: '74%', size: 24, path: 'a', dur: '21s', delay: '-9.4s', pulse: '6.7s', pulseDelay: '-4.2s', alt: false, desktopOnly: false },
  { id: 'ff-8', left: '34%', top: '19%', size: 14, path: 'c', dur: '13s', delay: '-4.8s', pulse: '3.9s', pulseDelay: '-1.1s', alt: false, desktopOnly: false },
  { id: 'ff-9', left: '66%', top: '20%', size: 16, path: 'a', dur: '19s', delay: '-14.6s', pulse: '5.1s', pulseDelay: '-2.4s', alt: true, desktopOnly: true },
  { id: 'ff-10', left: '17%', top: '42%', size: 18, path: 'c', dur: '11s', delay: '-7.3s', pulse: '6.3s', pulseDelay: '-3.7s', alt: false, desktopOnly: true },
  { id: 'ff-11', left: '81%', top: '40%', size: 20, path: 'b', dur: '15s', delay: '-10.5s', pulse: '4.9s', pulseDelay: '-0.6s', alt: true, desktopOnly: true },
];

// 8 finite rising fireflies for one-shot goal-reached celebration (all finish within 2000ms)
const GOAL_RISE_SPECS = [
  { id: 'rise-0', left: '10%', size: 12, dxMid: '-10px', dxEnd: '-18px', dur: '1.65s', delay: '0ms', alt: false },
  { id: 'rise-1', left: '22%', size: 15, dxMid: '8px', dxEnd: '-6px', dur: '1.75s', delay: '70ms', alt: true },
  { id: 'rise-2', left: '34%', size: 11, dxMid: '-6px', dxEnd: '12px', dur: '1.55s', delay: '140ms', alt: false },
  { id: 'rise-3', left: '46%', size: 16, dxMid: '11px', dxEnd: '16px', dur: '1.85s', delay: '40ms', alt: false },
  { id: 'rise-4', left: '56%', size: 13, dxMid: '-12px', dxEnd: '-4px', dur: '1.72s', delay: '110ms', alt: true },
  { id: 'rise-5', left: '68%', size: 15, dxMid: '7px', dxEnd: '-14px', dur: '1.75s', delay: '180ms', alt: false },
  { id: 'rise-6', left: '80%', size: 12, dxMid: '-8px', dxEnd: '10px', dur: '1.6s', delay: '90ms', alt: true },
  { id: 'rise-7', left: '90%', size: 14, dxMid: '10px', dxEnd: '18px', dur: '1.7s', delay: '150ms', alt: false },
];

const TimerFireflyField = React.memo(function TimerFireflyField({ isBook, isRunning, lampMode }) {
  const playState = isRunning && lampMode !== 'dark' ? 'running' : 'paused';
  const specs = isBook ? FIREFLY_SPECS : FIREFLY_SPECS.slice(0, 5);

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden diary-ff-field ${!isRunning ? 'is-paused' : ''} ${lampMode === 'dark' ? 'is-dark' : ''}`}
    >
      {specs.map((spec, index) => {
        const dimmedOut = lampMode === 'candlelight' && index >= 5;
        return (
          <span
            key={spec.id}
            className={`absolute diary-ff-path diary-ff-path-${spec.path} ${spec.desktopOnly ? 'hidden sm:block' : ''}`}
            style={{
              left: spec.left,
              top: spec.top,
              width: `${spec.size}px`,
              height: `${spec.size}px`,
              '--ff-dur': spec.dur,
              '--ff-delay': spec.delay,
              animationPlayState: playState,
              opacity: dimmedOut ? 0 : isBook ? 1 : 0.72,
              transition: 'opacity 500ms ease',
            }}
          >
            <span
              className="diary-ff-core"
              style={{
                background: `radial-gradient(circle, var(--t-ff-core) 0%, ${spec.alt ? 'var(--t-ff-alt)' : 'var(--t-ff-glow)'} 36%, transparent 72%)`,
                '--ff-pulse': spec.pulse,
                '--ff-pulse-delay': spec.pulseDelay,
                animationPlayState: playState,
              }}
            />
          </span>
        );
      })}
    </div>
  );
});

TimerFireflyField.propTypes = {
  isBook: PropTypes.bool.isRequired,
  isRunning: PropTypes.bool.isRequired,
  lampMode: PropTypes.oneOf(['warm', 'candlelight', 'dark']).isRequired,
};

function OdometerClock({ clockText }) {
  return (
    <div
      className="diary-font-head diary-tabular flex justify-center items-center font-semibold select-none tracking-tight"
      style={{
        fontSize: 'clamp(3.75rem, 17.5vw, 7.5rem)',
        lineHeight: `${DIGIT_CELL_EM}em`,
        textShadow: '0 8px 32px rgba(0, 0, 0, 0.35)',
      }}
      aria-hidden="true"
    >
      {clockText.split('').map((ch, idx) => {
        if (ch === ':') {
          return (
            <span
              key={`sep-${idx}`}
              className="inline-block text-center opacity-75"
              style={{ width: '0.36em', height: `${DIGIT_CELL_EM}em` }}
            >
              :
            </span>
          );
        }
        const digit = Number(ch) || 0;
        return (
          <span
            key={`d-${idx}`}
            className="inline-block overflow-hidden text-center"
            style={{ width: '0.64em', height: `${DIGIT_CELL_EM}em` }}
          >
            <span
              className="diary-odometer-strip block"
              style={{ transform: `translate3d(0, ${-digit * DIGIT_CELL_EM}em, 0)` }}
            >
              {DIGITS.map((d) => (
                <span key={d} className="block" style={{ height: `${DIGIT_CELL_EM}em` }}>
                  {d}
                </span>
              ))}
            </span>
          </span>
        );
      })}
    </div>
  );
}

OdometerClock.propTypes = {
  clockText: PropTypes.string.isRequired,
};

function FocusContents({ activeTimer }) {
  const { focusVisible, focusOrigin, minimizeFocus, pauseTimer, resumeTimer, setTimerGoalMinutes, openReview } = useTimer();
  const { surfaceRef, closeWithReveal } = useCircularReveal(focusOrigin, minimizeFocus);
  const isBook = activeTimer.mediaType === 'book';
  const elapsed = useElapsedDisplay(activeTimer);
  const [editingGoal, setEditingGoal] = useState(false);
  const [lampMode, setLampMode] = useState('warm');
  const [isPulling, setIsPulling] = useState(false);
  const [lampPillVisible, setLampPillVisible] = useState(false);
  const [lampAnnouncement, setLampAnnouncement] = useState('');

  const goalMinutes = Math.max(0, Number(activeTimer.goalMinutes) || 0);
  const isRunning = activeTimer.state === 'running';
  const playState = isRunning ? 'running' : 'paused';
  const goalReached = goalMinutes > 0 && elapsed >= goalMinutes * 60;
  const goalProgress = goalMinutes > 0 ? Math.min(1, elapsed / (goalMinutes * 60)) : 0;
  const clockText = formatClock(elapsed);

  const prevGoalReachedRef = useRef(goalReached);
  const [celebrating, setCelebrating] = useState(false);

  const pullTimerRef = useRef(null);
  const pullRafRef = useRef(null);
  const pillTimerRef = useRef(null);
  const celebrateStartRef = useRef(null);
  const celebrateEndRef = useRef(null);

  useEffect(() => {
    const wasReached = prevGoalReachedRef.current;
    prevGoalReachedRef.current = goalReached;
    if (!wasReached && goalReached) {
      if (celebrateStartRef.current) clearTimeout(celebrateStartRef.current);
      if (celebrateEndRef.current) clearTimeout(celebrateEndRef.current);
      celebrateStartRef.current = setTimeout(() => setCelebrating(true), 0);
      celebrateEndRef.current = setTimeout(() => setCelebrating(false), 2000);
    }
  }, [goalReached]);

  useEffect(() => {
    return () => {
      if (pullTimerRef.current) clearTimeout(pullTimerRef.current);
      if (pullRafRef.current) cancelAnimationFrame(pullRafRef.current);
      if (pillTimerRef.current) clearTimeout(pillTimerRef.current);
      if (celebrateStartRef.current) clearTimeout(celebrateStartRef.current);
      if (celebrateEndRef.current) clearTimeout(celebrateEndRef.current);
    };
  }, []);

  const cycleLampMode = useCallback(() => {
    try {
      navigator.vibrate?.(10);
    } catch {
      // Ignore environments where Vibration API is unavailable or blocked
    }
    setLampMode((prev) => {
      const next = LAMP_NEXT_MODE[prev] || 'warm';
      setLampAnnouncement(`Lamp set to ${LAMP_MODE_LABELS[next]}`);
      return next;
    });
    if (pullTimerRef.current) clearTimeout(pullTimerRef.current);
    if (pullRafRef.current) cancelAnimationFrame(pullRafRef.current);
    setIsPulling(false);
    pullRafRef.current = requestAnimationFrame(() => {
      setIsPulling(true);
      pullTimerRef.current = setTimeout(() => setIsPulling(false), 650);
    });
    if (pillTimerRef.current) clearTimeout(pillTimerRef.current);
    setLampPillVisible(true);
    pillTimerRef.current = setTimeout(() => setLampPillVisible(false), 1400);
  }, []);

  useEffect(() => {
    if (!focusVisible) return undefined;
    const releaseScroll = acquireBodyScrollLock();
    const keyHandler = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeWithReveal();
      }
    };
    window.addEventListener('keydown', keyHandler);
    return () => {
      releaseScroll();
      window.removeEventListener('keydown', keyHandler);
    };
  }, [focusVisible, closeWithReveal]);

  if (!focusVisible || typeof document === 'undefined') return null;

  const nextLampMode = LAMP_NEXT_MODE[lampMode] || 'warm';
  const haloOpacity = lampMode === 'dark' ? 0.12 : lampMode === 'candlelight' ? 0.42 : isRunning ? 1 : 0.65;
  const haloScale = lampMode === 'dark' ? 0.76 : lampMode === 'candlelight' ? 0.84 : isRunning ? 1 : 0.88;

  return createPortal(
    <section
      ref={surfaceRef}
      role="dialog"
      aria-modal="true"
      aria-label={isBook ? 'Focused reading timer' : 'Focused gaming timer'}
      className="diary-portal diary-timer-focus fixed inset-0 z-[120] flex flex-col overflow-y-auto"
      style={{
        background: 'var(--t-timer-bg)',
        color: 'var(--t-timer-ink)',
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
    >
      {/* Overhead hand-painted antique brass reading lamp & 3-step dimmer halo */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 w-[560px] h-[560px] rounded-full"
        style={{
          opacity: haloOpacity,
          transform: `translate3d(-50%, -50%, 0) scale(${haloScale})`,
          transition: 'opacity 600ms ease, transform 650ms var(--t-ease-expo)',
        }}
      >
        <div
          className={`absolute left-1/2 top-1/2 w-full h-full rounded-full diary-decor-glow ${celebrating ? 'diary-goal-blooming' : ''}`}
          style={{
            background: 'radial-gradient(circle, var(--t-lamp), transparent 68%)',
            transform: 'translate3d(-50%, -50%, 0)',
            animationPlayState: celebrating ? 'running' : playState,
          }}
        />
      </div>

      <button
        type="button"
        onClick={cycleLampMode}
        aria-label={`Reading lamp: ${LAMP_MODE_LABELS[lampMode]}. Tap to switch to ${LAMP_MODE_LABELS[nextLampMode]}.`}
        title={`Lamp: ${LAMP_MODE_LABELS[lampMode]} (tap to dim)`}
        className={`cursor-pointer select-none absolute top-0 left-1/2 -translate-x-1/2 z-20 w-[124px] sm:w-[144px] min-w-[44px] min-h-[44px] bg-transparent border-0 p-0 rounded-b-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 ${isPulling ? 'diary-lamp-pulling' : ''}`}
      >
        <img
          src={readingPendantLampImg}
          alt=""
          aria-hidden="true"
          width={172}
          height={230}
          decoding="async"
          className="block w-full h-auto pointer-events-none select-none"
          style={{
            filter:
              lampMode === 'dark'
                ? 'drop-shadow(0 8px 16px rgba(0, 0, 0, 0.35)) brightness(0.72)'
                : lampMode === 'candlelight'
                  ? 'drop-shadow(0 10px 18px rgba(232, 168, 76, 0.18)) brightness(0.88)'
                  : 'drop-shadow(0 12px 22px rgba(232, 168, 76, 0.28))',
            transition: 'filter 500ms ease',
          }}
        />
      </button>

      {/* Non-intrusive transient lamp dimmer feedback */}
      <span className="sr-only" aria-live="polite">
        {lampAnnouncement}
      </span>
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute top-[178px] sm:top-[206px] left-1/2 -translate-x-1/2 z-20 whitespace-nowrap px-2.5 py-0.5 rounded-full text-[11px] font-semibold tracking-wide transition-opacity duration-300 ${lampPillVisible ? 'opacity-85' : 'opacity-0'}`}
        style={{
          background: 'rgba(127, 110, 95, 0.24)',
          border: '1px solid currentColor',
        }}
      >
        {LAMP_MODE_LABELS[lampMode]}
      </div>

      {/* Organic peripheral firefly field (memoized to ignore 1s clock ticks) */}
      <TimerFireflyField isBook={isBook} isRunning={isRunning} lampMode={lampMode} />

      {/* Top Bar */}
      <div className="relative z-10 flex items-center justify-between px-5 pt-4 max-w-xl w-full mx-auto shrink-0">
        <button
          type="button"
          onClick={closeWithReveal}
          className="diary-press min-h-[44px] px-4 rounded-full flex items-center gap-2 text-xs font-bold"
          style={{ border: '1px solid currentColor', color: 'inherit' }}
          aria-label={`Minimize ${isBook ? 'reading' : 'gaming'} timer`}
        >
          <BsArrowLeft aria-hidden="true" /> Minimize
        </button>

        {!editingGoal ? (
          <button
            type="button"
            onClick={() => setEditingGoal(true)}
            className="diary-press min-h-[44px] px-3.5 rounded-full flex items-center gap-1.5 text-xs font-bold opacity-85"
            style={{ border: '1px solid currentColor' }}
          >
            <BsStopwatch aria-hidden="true" />
            {goalMinutes ? `${goalMinutes}m goal` : 'Time goal'}
          </button>
        ) : (
          <div className="flex gap-2 items-center text-xs">
            <label htmlFor="reading-time-goal" className="sr-only">Minutes</label>
            <input
              id="reading-time-goal"
              type="number"
              min="0"
              max="1440"
              inputMode="numeric"
              value={goalMinutes}
              onChange={(e) => setTimerGoalMinutes(Math.max(0, Math.min(1440, Number(e.target.value) || 0)))}
              className="w-16 rounded-full px-3 py-2 text-sm text-center font-bold"
              style={{ background: 'var(--t-paper)', color: 'var(--t-paper-ink)' }}
            />
            <button
              type="button"
              onClick={() => setEditingGoal(false)}
              className="diary-press min-h-[40px] px-3.5 rounded-full font-bold"
              style={{ background: 'var(--t-timer-btn)', color: 'var(--t-on-timer-btn)' }}
            >
              Set
            </button>
          </div>
        )}
      </div>

      {/* Main Centered Focus Stage */}
      <div className="relative z-10 flex-1 min-h-0 flex flex-col justify-center items-center px-5 pt-24 sm:pt-28 pb-6 diary-focus-content">
        {!isBook && (
          <div
            className="w-20 h-28 rounded-2xl overflow-hidden flex items-center justify-center shadow-2xl shrink-0 mb-5"
            style={{ background: 'rgba(127, 110, 95, 0.22)' }}
          >
            {activeTimer.itemCover ? (
              <img src={activeTimer.itemCover} alt={activeTimer.itemTitle} width={80} height={112} decoding="async" className="w-full h-full object-cover" />
            ) : (
              <BsController className="w-9 h-9 opacity-75" />
            )}
          </div>
        )}

        <div className="text-center w-full max-w-xl">
          <h2 className="diary-font-head text-lg sm:text-2xl font-semibold leading-snug line-clamp-2 opacity-90 max-w-md mx-auto">
            {activeTimer.itemTitle}
          </h2>
          <div className="mt-4 sm:mt-5" aria-label={`${elapsed} seconds of active ${isBook ? 'reading' : 'gaming'}`}>
            <OdometerClock clockText={clockText} />
            <span className="sr-only">{clockText}</span>
          </div>
          <p role="status" className="text-xs sm:text-sm opacity-75 mt-3">
            {isBook
              ? `Started at page ${activeTimer.fromPage ?? 0}${activeTimer.totalPages ? ` of ${activeTimer.totalPages}` : ''} · ${isRunning ? 'Reading' : 'Paused'}`
              : isRunning
                ? 'Gaming in progress'
                : 'Paused'}
          </p>
          {goalMinutes > 0 && (
            <div className="relative mt-5 w-56 mx-auto">
              {celebrating && (
                <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-2">
                  {GOAL_RISE_SPECS.map((spec) => (
                    <span
                      key={spec.id}
                      className="pointer-events-none absolute bottom-1 rounded-full diary-ff-rise"
                      style={{
                        left: spec.left,
                        width: `${spec.size}px`,
                        height: `${spec.size}px`,
                        background: `radial-gradient(circle, var(--t-ff-core) 0%, ${spec.alt ? 'var(--t-ff-alt)' : 'var(--t-ff-glow)'} 38%, transparent 72%)`,
                        '--ff-dx-mid': spec.dxMid,
                        '--ff-dx-end': spec.dxEnd,
                        '--ff-rise-dur': spec.dur,
                        '--ff-rise-delay': spec.delay,
                      }}
                    />
                  ))}
                </div>
              )}
              <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(127, 110, 95, 0.3)' }}>
                <div
                  className="h-full rounded-full transition-transform duration-700"
                  style={{
                    background: 'var(--t-timer-btn)',
                    transformOrigin: 'left',
                    transform: `scaleX(${goalProgress})`,
                  }}
                />
              </div>
              {goalReached && (
                <p className="text-xs font-bold mt-1.5" style={{ color: 'var(--t-timer-btn)' }}>
                  Session goal reached!
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Action Pill Buttons */}
      <div className="relative z-10 max-w-md w-full mx-auto px-6 pb-8 pt-2 flex gap-3 shrink-0">
        <button
          type="button"
          onClick={isRunning ? pauseTimer : resumeTimer}
          aria-label={isRunning ? `Pause ${isBook ? 'reading' : 'gaming'} timer` : `Resume ${isBook ? 'reading' : 'gaming'} timer`}
          className="diary-timer-control diary-press flex-1 h-[58px] rounded-full font-bold text-base inline-flex items-center justify-center gap-2 shadow-xl"
          style={{
            background: 'var(--t-timer-btn)',
            color: 'var(--t-on-timer-btn)',
          }}
        >
          {isRunning ? (
            <>
              <BsPauseFill key="pause" className="diary-control-icon w-6 h-6" aria-hidden="true" />
              Pause
            </>
          ) : (
            <>
              <BsPlayFill key="play" className="diary-control-icon w-6 h-6" aria-hidden="true" />
              Resume
            </>
          )}
        </button>

        <button
          type="button"
          onClick={openReview}
          className="diary-press flex-1 h-[58px] rounded-full font-bold text-base inline-flex items-center justify-center gap-2"
          style={{
            border: '2px solid currentColor',
            background: 'transparent',
            color: 'inherit',
          }}
        >
          Finish
        </button>
      </div>
    </section>,
    document.body,
  );
}

FocusContents.propTypes = {
  activeTimer: PropTypes.object.isRequired,
};

export default function ImmersiveReadingTimer() {
  const { activeTimer, focusVisible } = useTimer();
  if (!focusVisible || !activeTimer || !['running', 'paused'].includes(activeTimer.state)) return null;
  return <FocusContents key={activeTimer.timerId} activeTimer={activeTimer} />;
}
