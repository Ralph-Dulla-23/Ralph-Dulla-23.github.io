import React, { useEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import { createPortal } from 'react-dom';
import { acquireBodyScrollLock } from '../../lib/scrollLock';

export default function ConfirmDiscardDialog({ onStay, onDiscard }) {
  const stayRef = useRef(onStay);
  const cardRef = useRef(null);

  useEffect(() => {
    stayRef.current = onStay;
  });

  useEffect(() => {
    const prevFocus = document.activeElement;
    const releaseScroll = acquireBodyScrollLock();
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        stayRef.current();
      } else if (event.key === 'Tab' && cardRef.current) {
        const items = [...cardRef.current.querySelectorAll('button:not(:disabled)')];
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
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      releaseScroll();
      window.removeEventListener('keydown', onKeyDown, true);
      prevFocus?.focus?.();
    };
  }, []);

  return createPortal(
    <div
      className="diary-portal diary-discard-overlay"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onStay();
      }}
    >
      <div
        ref={cardRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="discard-title"
        aria-describedby="discard-copy"
        className="diary-discard-card"
      >
        <p className="text-xs font-extrabold uppercase tracking-widest" style={{ color: 'var(--t-paper-accent)' }}>
          Unsaved changes
        </p>
        <h2 id="discard-title" className="diary-font-head mt-2 text-xl font-bold" style={{ color: 'var(--t-paper-ink)' }}>
          Discard your edits?
        </h2>
        <p id="discard-copy" className="mt-2 text-sm leading-6" style={{ color: 'var(--t-paper-muted)' }}>
          You have changed this entry. Leaving now will lose those unsaved changes.
        </p>
        <div className="mt-6 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={onDiscard}
            className="diary-press min-h-12 rounded-full px-3 text-sm font-bold"
            style={{
              background: 'var(--t-danger-bg)',
              color: 'var(--t-danger-paper)',
              border: '1px solid var(--t-danger-border)',
            }}
          >
            Discard
          </button>
          <button
            type="button"
            autoFocus
            onClick={onStay}
            className="diary-press min-h-12 rounded-full px-3 text-sm font-bold"
            style={{
              background: 'var(--t-paper-accent)',
              color: 'var(--t-paper-on-accent)',
            }}
          >
            Keep editing
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

ConfirmDiscardDialog.propTypes = {
  onStay: PropTypes.func.isRequired,
  onDiscard: PropTypes.func.isRequired,
};
