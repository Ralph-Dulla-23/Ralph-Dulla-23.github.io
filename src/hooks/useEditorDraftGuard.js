import { useCallback, useEffect, useRef, useState } from 'react';

/** A baseline for the current edit session, captured once open and hydrated (ready). */
export function useEditorDraftGuard(isOpen, signature, closeEditor, ready = true) {
  const baseline = useRef(null);
  const captured = useRef(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);

  if (isOpen !== prevIsOpen) {
    setPrevIsOpen(isOpen);
    if (!isOpen) {
      setConfirmDiscard(false);
    }
  }

  useEffect(() => {
    if (!isOpen) {
      baseline.current = null;
      captured.current = false;
    } else if (ready && !captured.current) {
      baseline.current = signature;
      captured.current = true;
    }
  }, [isOpen, ready, signature]);

  const requestClose = useCallback(() => {
    if (baseline.current !== null && signature !== baseline.current) {
      setConfirmDiscard(true);
    } else {
      closeEditor();
    }
  }, [signature, closeEditor]);

  const discard = useCallback(() => {
    setConfirmDiscard(false);
    closeEditor();
  }, [closeEditor]);

  const keepEditing = useCallback(() => {
    setConfirmDiscard(false);
  }, []);

  return { confirmDiscard, requestClose, discard, keepEditing };
}
