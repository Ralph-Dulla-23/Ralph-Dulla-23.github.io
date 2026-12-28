import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import PropTypes from 'prop-types';
import { BsX } from 'react-icons/bs';
import { acquireBodyScrollLock } from '../../lib/scrollLock';
import { useDiaryTheme } from '../../context/DiaryThemeContext';

const FOCUSABLE = 'button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function DiarySheetModal({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxWidth = 540,
  hideHeader = false,
  ariaLabel,
  zIndex = 300,
  initialFocusRef,
}) {
  const { diaryTheme } = useDiaryTheme();
  const titleId = useId();
  const surfaceRef = useRef(null);
  const closeRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const initialFocusRefRef = useRef(initialFocusRef);

  useEffect(() => {
    onCloseRef.current = onClose;
    initialFocusRefRef.current = initialFocusRef;
  });

  useEffect(() => {
    if (!isOpen) return undefined;
    const prevFocus = document.activeElement;
    const releaseScroll = acquireBodyScrollLock();
    const frame = requestAnimationFrame(() => {
      const target = initialFocusRefRef.current?.current || closeRef.current || surfaceRef.current;
      target?.focus?.({ preventScroll: true });
    });

    const onKeyDown = (event) => {
      if (event.defaultPrevented) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current?.();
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
  }, [isOpen]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      data-diary-theme={diaryTheme}
      className="diary-portal diary-sheet-backdrop"
      style={{ zIndex }}
    >
      <div
        aria-hidden="true"
        className="diary-sheet-scrim"
        onClick={() => onCloseRef.current?.()}
      />
      <section
        ref={surfaceRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={!hideHeader && title ? titleId : undefined}
        aria-label={hideHeader || !title ? (ariaLabel || 'Dialog') : undefined}
        className="diary-sheet-surface"
        style={{ maxWidth }}
      >
        <div className="pt-3 pb-1 flex justify-center sm:hidden" aria-hidden="true">
          <span
            className="w-10 h-1 rounded-full"
            style={{ background: 'var(--t-sheet-muted)', opacity: 0.45 }}
          />
        </div>

        {!hideHeader && (
          <header
            className="flex items-start justify-between gap-3 px-5 pt-3 pb-3 shrink-0"
            style={{ borderBottom: '1px solid var(--t-sheet-border)' }}
          >
            <div className="min-w-0">
              {title && (
                <h2
                  id={titleId}
                  className="diary-font-head font-semibold text-xl leading-snug"
                  style={{ color: 'var(--t-sheet-ink)' }}
                >
                  {title}
                </h2>
              )}
              {subtitle && (
                <p className="text-xs mt-0.5" style={{ color: 'var(--t-sheet-muted)' }}>
                  {subtitle}
                </p>
              )}
            </div>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label={`Close ${title || 'dialog'}`}
              className="diary-press shrink-0 min-w-[44px] min-h-[44px] w-11 h-11 rounded-2xl inline-flex items-center justify-center"
              style={{
                background: 'var(--t-sheet-item-bg)',
                color: 'var(--t-sheet-ink)',
                border: '1px solid var(--t-sheet-border)',
              }}
            >
              <BsX className="w-6 h-6" aria-hidden="true" />
            </button>
          </header>
        )}

        <div
          className="diary-sheet-scroll flex-1 min-h-0 overflow-y-auto px-5 py-4"
          style={{
            overscrollBehavior: 'contain',
            WebkitOverflowScrolling: 'touch',
            paddingBottom: footer ? '1rem' : 'calc(1.5rem + env(safe-area-inset-bottom, 0px))',
          }}
        >
          {children}
        </div>

        {footer && (
          <footer
            className="shrink-0 px-5 pt-3 flex items-center justify-end gap-2.5"
            style={{
              background: 'var(--t-sheet-bg)',
              borderTop: '1px solid var(--t-sheet-border)',
              paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom, 0px))',
            }}
          >
            {footer}
          </footer>
        )}
      </section>
    </div>,
    document.body,
  );
}

DiarySheetModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  title: PropTypes.string,
  subtitle: PropTypes.string,
  children: PropTypes.node,
  footer: PropTypes.node,
  maxWidth: PropTypes.number,
  hideHeader: PropTypes.bool,
  ariaLabel: PropTypes.string,
  zIndex: PropTypes.number,
  initialFocusRef: PropTypes.shape({ current: PropTypes.any }),
};

export function DiaryConfirmSheet({
  isOpen,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
  onCancel,
}) {
  return (
    <DiarySheetModal
      isOpen={isOpen}
      onClose={onCancel}
      title={title}
      maxWidth={440}
      zIndex={350}
      footer={
        <>
          <button
            type="button"
            onClick={onCancel}
            className="diary-press min-h-[44px] px-4 rounded-full font-semibold text-sm"
            style={{
              background: 'var(--t-sheet-item-bg)',
              color: 'var(--t-sheet-ink)',
              border: '1px solid var(--t-sheet-border)',
            }}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="diary-press min-h-[44px] px-5 rounded-full font-bold text-sm"
            style={{
              background: destructive ? 'var(--t-sheet-danger-solid, #B42318)' : 'var(--t-sheet-accent)',
              color: destructive ? 'var(--t-on-danger, #FFF8EC)' : 'var(--t-sheet-on-accent)',
            }}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <p className="text-sm leading-relaxed" style={{ color: 'var(--t-sheet-muted)' }}>
        {message}
      </p>
    </DiarySheetModal>
  );
}

DiaryConfirmSheet.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  title: PropTypes.string.isRequired,
  message: PropTypes.string.isRequired,
  confirmLabel: PropTypes.string,
  cancelLabel: PropTypes.string,
  destructive: PropTypes.bool,
  onConfirm: PropTypes.func.isRequired,
  onCancel: PropTypes.func.isRequired,
};

export function DiaryToast({ message, onDismiss, durationMs = 3800 }) {
  const { diaryTheme } = useDiaryTheme();
  const onDismissRef = useRef(onDismiss);
  useEffect(() => {
    onDismissRef.current = onDismiss;
  });

  useEffect(() => {
    if (!message || !durationMs || durationMs <= 0) return undefined;
    const timer = window.setTimeout(() => {
      onDismissRef.current?.();
    }, durationMs);
    return () => window.clearTimeout(timer);
  }, [message, durationMs]);

  if (!message || typeof document === 'undefined') return null;
  return createPortal(
    <div
      data-diary-theme={diaryTheme}
      className="diary-portal pointer-events-none fixed inset-x-0 z-[500] flex justify-center px-4"
      style={{
        top: 'calc(4.5rem + env(safe-area-inset-top, 0px))',
      }}
    >
      <div
        role="status"
        aria-live="polite"
        className="diary-note-enter pointer-events-none w-full sm:w-auto sm:min-w-[280px] sm:max-w-md px-4 py-2.5 rounded-2xl shadow-xl flex items-center justify-between gap-3 text-sm font-semibold"
        style={{
          background: 'var(--t-nav)',
          color: 'var(--t-nav-ink)',
          border: 'var(--t-line)',
        }}
      >
        <span className="min-w-0 flex-1 leading-snug">{message}</span>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss notification"
            className="pointer-events-auto min-w-[44px] min-h-[44px] w-11 h-11 -mr-1.5 rounded-full inline-flex items-center justify-center shrink-0"
            style={{ color: 'var(--t-nav-ink)' }}
          >
            <BsX className="w-5 h-5" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}

DiaryToast.propTypes = {
  message: PropTypes.string,
  onDismiss: PropTypes.func,
  durationMs: PropTypes.number,
};

export default DiarySheetModal;
