import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import PropTypes from 'prop-types';
import { BsX } from 'react-icons/bs';
import { acquireBodyScrollLock } from '../../lib/scrollLock';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Portal prevents animated/translated route parents from trapping position:fixed. */
export default function DiaryEditorModal({ title, eyebrow = 'Personal library', onClose, children, footer, busy = false }) {
  const headingId = useId();
  const closeRef = useRef(null);
  const panelRef = useRef(null);
  const closeCallback = useRef(onClose);
  const busyRef = useRef(busy);
  useEffect(() => {
    closeCallback.current = onClose;
    busyRef.current = busy;
  });
  useEffect(() => {
    const prevFocus = document.activeElement;
    const releaseScroll = acquireBodyScrollLock();
    closeRef.current?.focus({ preventScroll: true });
    const onKeyDown = (event) => {
      if (event.defaultPrevented) return;
      if (event.key === 'Escape' && !busyRef.current) {
        event.preventDefault();
        closeCallback.current();
      }
      if (event.key === 'Tab' && panelRef.current) {
        const focusable = [...panelRef.current.querySelectorAll(FOCUSABLE)];
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      releaseScroll();
      document.removeEventListener('keydown', onKeyDown);
      prevFocus?.focus?.();
    };
  }, []);

  return createPortal(
    <div
      className="diary-portal diary-editor-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busyRef.current) closeCallback.current();
      }}
    >
      <section ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={headingId} className="diary-editor-panel">
        <header className="diary-editor-header">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-widest" style={{ color: 'var(--t-paper-accent)' }}>
              {eyebrow}
            </p>
            <h2 id={headingId} className="diary-font-head mt-0.5 text-lg font-bold leading-snug" style={{ color: 'var(--t-paper-ink)' }}>
              {title}
            </h2>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} disabled={busy} className="diary-press diary-editor-close" aria-label="Close editor">
            <BsX size={24} aria-hidden="true" />
          </button>
        </header>
        <div className="diary-editor-scroll">{children}</div>
        <footer className="diary-editor-footer">{footer}</footer>
      </section>
    </div>,
    document.body,
  );
}

DiaryEditorModal.propTypes = {
  title: PropTypes.string.isRequired,
  eyebrow: PropTypes.string,
  onClose: PropTypes.func.isRequired,
  children: PropTypes.node,
  footer: PropTypes.node,
  busy: PropTypes.bool,
};
