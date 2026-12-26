"use client";
/**
 * The admin's one "Are you sure?" dialog (PP-83, Alphire UX 9.1 to 9.3), used instead of the browser's own box and the old in-row question.
 * It is controlled: the caller holds `open` (true while the question shows) and draws the go-ahead button as `goAhead`, so the button's words and colour stay where the screen is written (Alphire UX 3.9: Retire and the removals red, Approve and Publish green, Unpublish blue).
 *   <ConfirmDialog open={asking} onClose={() => setAsking(false)} title='Retire "Moon Landing"?'
 *     goAhead={<button type="submit" className="btn btn-danger">Retire</button>}>
 *     It leaves the public site for good.
 *   </ConfirmDialog>
 * Cancel, the corner × and Escape all close it and change nothing. It is the browser's own modal <dialog>, so the keyboard stays inside it while it is open and goes back to the button that opened it when it closes (and after the step, through useReturnFocus).
 * Put it inside the form it belongs to, so the go-ahead button submits that form. Close it (set `open` false) when the step starts, not on the go-ahead's click: closing on the click can redraw the form before it is sent.
 */
import { useEffect, useId, useRef } from "react";

/**
 * Gives the keyboard back to the opening button once the step ends. The opener is switched off while the step runs, so the dialog cannot hand focus back to it on close; this does it afterwards, if the button is still on the page and nothing else has the keyboard.
 *   const opener = useReturnFocus(pending), then ref={opener} on the opening button
 */
export function useReturnFocus(pending) {
  const opener = useRef(null);
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !pending) {
      const el = opener.current;
      if (el && el.isConnected && !el.disabled && (!document.activeElement || document.activeElement === document.body)) el.focus();
    }
    was.current = pending;
  }, [pending]);
  return opener;
}

export default function ConfirmDialog({ open, onClose, title, goAhead, children }) {
  const dialog = useRef(null);
  const cancel = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
      // The safe choice has the keyboard first, so Enter or Space never goes ahead by accident.
      cancel.current?.focus();
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);
  return (
    <dialog ref={dialog} className="admin-dialog" aria-labelledby={titleId} onClose={onClose}>
      <div className="admin-dialog-head">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close">×</button>
      </div>
      <p className="admin-dialog-body">{children}</p>
      <div className="btn-row admin-dialog-foot">
        <button type="button" className="btn" ref={cancel} onClick={onClose}>Cancel</button>
        {goAhead}
      </div>
    </dialog>
  );
}
