"use client";
/** The admin's one message strip (PP-82, Alphire UX 7.1 and 7.2). The rules for what shows and when are in src/lib/adminMessages.js; every admin form reports its result through useResult below, and none draws a result of its own (src/lib/adminMessages.test.mjs fails if one does). */
import { createContext, useContext, useEffect, useReducer, useState } from "react";
import { reduce, emptyState, lastsMs, heldError, withSubject, SAVED_MS } from "@/lib/adminMessages";

const StateContext = createContext(emptyState());
const DispatchContext = createContext(() => {});

/** Wraps the admin frame (layout.jsx); the strip itself is drawn by <MessageStrip /> at the top of the page area. */
export function MessageProvider({ children }) {
  const [state, dispatch] = useReducer(reduce, undefined, emptyState);
  const current = state.current;
  const ms = lastsMs(current);
  const seq = current?.seq;
  useEffect(() => {
    if (ms === null || seq === undefined) return undefined;
    const timer = setTimeout(() => dispatch({ type: "expire", seq }), ms);
    return () => clearTimeout(timer);
  }, [seq, ms]);
  return (
    <DispatchContext.Provider value={dispatch}>
      <StateContext.Provider value={state}>{children}</StateContext.Provider>
    </DispatchContext.Provider>
  );
}

/** A Save's small card (Alphire UX 7.2): nothing to close, it fades by itself and goes after three seconds. */
function SavedCard({ text }) {
  const [fading, setFading] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setFading(true), SAVED_MS - 500);
    return () => clearTimeout(timer);
  }, []);
  return <div className={fading ? "admin-saved-card admin-saved-card-fading" : "admin-saved-card"} role="status">{text}</div>;
}

/** The strip: in the page's normal flow (never floating over the work) and kept at the top of the page area while the reader scrolls, so a row's message is visible where they are (an exception to the scroll-to-top in Alphire UX 7.2, in docs/ALPHIRE_UX.md). */
export function MessageStrip() {
  const { current } = useContext(StateContext);
  const dispatch = useContext(DispatchContext);
  return (
    <div className="admin-strip-slot" aria-live="polite">
      {current && current.kind === "saved" && <SavedCard key={current.seq} text={current.text} />}
      {current && current.kind !== "saved" && (
        <div key={current.seq} className={`admin-strip admin-strip-${current.kind}`} role={current.kind === "error" ? "alert" : "status"}>
          <span>{current.text}</span>
          {current.kind === "error" && <button type="button" className="btn btn-sm" onClick={() => dispatch({ type: "dismiss" })} aria-label="Close This Message">×</button>}
        </div>
      )}
    </div>
  );
}

/**
 * Reports one form's or button's result to the strip. Call it with the form's own state and pending flag:
 *   const held = useResult("hide:" + guid, state, pending, { subject: `Story "${title}"` });
 * - `subject` names the thing, so the message says which game, story, person or page.
 * - `working` is the line shown while the step runs; it goes the moment the step ends, however it ends (done, refused, failed, or the row leaving the page).
 * - `saved: true` makes a success the small card of a Save (Alphire UX 7.2).
 * - `errorText` is the one line the strip gets for a failure whose full list stays beside the form (Today's Five).
 * Returns the text of this form's own error when another message has taken the strip, to write again beside the form with <HeldError />, else null.
 */
export function useResult(source, state, pending, { subject = "", working = "", saved = false, errorText = "" } = {}) {
  const all = useContext(StateContext);
  const dispatch = useContext(DispatchContext);

  useEffect(() => {
    if (!pending) return undefined;
    dispatch({ type: "start", source, text: working || withSubject(subject, "Working…") });
    return () => dispatch({ type: "end", source });
  }, [pending, source, subject, working, dispatch]);

  useEffect(() => {
    if (!state) return;
    if (state.error) dispatch({ type: "show", source, kind: "error", text: errorText || withSubject(subject, state.error) });
    else if (state.message) dispatch({ type: "show", source, kind: saved ? "saved" : "success", text: withSubject(subject, state.message) });
    // Only a new result counts, never a re-draw of the same one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return heldError(all, source);
}

/** A form's own error, written again beside it when another message took its place in the strip; its × (or trying the action again) removes it. */
export function HeldError({ source, text }) {
  const dispatch = useContext(DispatchContext);
  if (!text) return null;
  return (
    <p role="alert" className="admin-held-error">
      <strong>{text}</strong>{" "}
      <button type="button" className="btn btn-sm" onClick={() => dispatch({ type: "dismissHeld", source })} aria-label="Close This Message">×</button>
    </p>
  );
}

/** Shows a message that arrived with the page (an address with ?done=…), once: it then takes the marker out of the address, so a reload does not say it again. */
export function ArrivedMessage({ source, text, param = "done" }) {
  const dispatch = useContext(DispatchContext);
  useEffect(() => {
    dispatch({ type: "show", source, kind: "success", text });
    const url = new URL(window.location.href);
    for (const key of [param, "who"]) url.searchParams.delete(key);
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, [source, text, param, dispatch]);
  return null;
}
