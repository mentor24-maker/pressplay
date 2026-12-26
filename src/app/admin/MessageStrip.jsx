"use client";
/** The admin's one message strip (PP-82, Alphire UX 7.1 and 7.2). The rules for what shows and when are in src/lib/adminMessages.js; every admin form runs its action through useReportedAction below, and none draws a result of its own (src/lib/adminMessages.test.mjs fails if one does). */
import { createContext, useActionState, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { reduce, emptyState, lastsMs, heldError, withSubject, SAVED_MS } from "@/lib/adminMessages";

/** The pages with no admin frame yet: their own error stays beside their form. */
export const isAuthPage = (path) => /^\/admin\/(login|register|accept)(\/|$)/.test(path);

const StoreContext = createContext(null);
const idleStore = { dispatch: () => {}, subscribe: () => () => {}, get: emptyState };

/**
 * The strip's state lives in a small store of its own, not in a React reducer: React holds every update sent from inside a form's action until that action ends, so a "Drafting…" line sent by the action could not show while the step ran (the second review of PP-82 saw it). A store read with useSyncExternalStore shows each event at once, from anywhere.
 * Wraps the admin frame (layout.jsx); the strip itself is drawn by <MessageStrip /> at the top of the page area.
 */
export function MessageProvider({ children }) {
  const store = useMemo(() => {
    let state = emptyState();
    const listeners = new Set();
    return {
      get: () => state,
      subscribe: (fn) => {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
      dispatch: (event) => {
        const next = reduce(state, event);
        if (next === state) return;
        state = next;
        listeners.forEach((fn) => fn());
      },
    };
  }, []);
  const state = useSyncExternalStore(store.subscribe, store.get, store.get);
  // The sign-in, register and accept pages show no strip and keep nothing: an error left open must not greet the next person at this browser (the third review of PP-82).
  const path = usePathname() || "";
  const authPage = isAuthPage(path);
  useEffect(() => {
    if (authPage) store.dispatch({ type: "clear" });
  }, [authPage, store]);
  const current = state.current;
  const ms = lastsMs(current);
  const seq = current?.seq;
  useEffect(() => {
    if (ms === null || seq === undefined) return undefined;
    const timer = setTimeout(() => store.dispatch({ type: "expire", seq }), ms);
    return () => clearTimeout(timer);
  }, [seq, ms, store]);
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

/** The strip's state (redrawing when it changes) and the one way to send it an event. */
function useStrip() {
  const store = useContext(StoreContext) || idleStore;
  const state = useSyncExternalStore(store.subscribe, store.get, store.get);
  return [state, store.dispatch];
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
  const [{ current }, dispatch] = useStrip();
  const slot = useRef(null);
  const hidden = isAuthPage(usePathname() || "");
  // The public site's header sticks to the top of every page, the admin's too, and sits above the strip; the strip sticks just under it, whatever height the header has at this width (the review of PP-82 found it hidden behind it).
  useEffect(() => {
    const header = document.querySelector("header.nav");
    const el = slot.current;
    if (!header || !el) return undefined;
    const place = () => el.style.setProperty("--admin-header-h", `${header.getBoundingClientRect().height}px`);
    place();
    const watcher = typeof ResizeObserver === "function" ? new ResizeObserver(place) : null;
    watcher?.observe(header);
    window.addEventListener("resize", place);
    return () => {
      watcher?.disconnect();
      window.removeEventListener("resize", place);
    };
  }, []);
  return (
    <div className="admin-strip-slot" aria-live="polite" ref={slot}>
      {!hidden && current && current.kind === "saved" && <SavedCard key={current.seq} text={current.text} />}
      {!hidden && current && current.kind !== "saved" && (
        <div key={current.seq} className={`admin-strip admin-strip-${current.kind}`} role={current.kind === "error" ? "alert" : "status"}>
          <span>{current.text}</span>
          {current.kind === "error" && <button type="button" className="btn btn-sm" onClick={() => dispatch({ type: "dismiss" })} aria-label="Close This Message">×</button>}
        </div>
      )}
    </div>
  );
}

/**
 * Runs a form's or button's action and reports its result to the strip. It stands where useActionState stood:
 *   const [state, run, pending, held] = useReportedAction("hide:" + guid, hideAction, { subject: `Story "${title}"` });
 * The reports are sent by the action itself, to the strip's own state in the admin frame, never from an effect inside the form: a Publish or Remove makes the page redraw without the button, and a form that has left the page can no longer send anything (the review of PP-82 found exactly that).
 * - `subject` names the thing, so the message says which game, story, person or page.
 * - `working` is the line shown while the step runs; it goes the moment the step ends, however it ends (done, refused, failed, or the row leaving the page).
 * - `saved: true` makes a success the small card of a Save (Alphire UX 7.2).
 * - `errorText` is the one line the strip gets for a failure whose full list stays beside the form (Today's Five): a string, or a function given the result.
 * The fourth value is the text of this form's own error when another message has taken the strip, to write again beside the form with <HeldError />, else null.
 */
export function useReportedAction(source, action, { subject = "", working = "", saved = false, errorText = "" } = {}) {
  const [all, dispatch] = useStrip();
  // The newest action and options, read when the action runs, so the wrapper below never changes between draws.
  const latest = useRef({ action, subject, working, saved, errorText });
  useEffect(() => {
    latest.current = { action, subject, working, saved, errorText };
  });
  // While this form is on the page it can write its own held error beside itself; once it has left (another page, a row removed) the strip takes the error back.
  useEffect(() => {
    dispatch({ type: "mount", source });
    return () => dispatch({ type: "unmount", source });
  }, [source, dispatch]);
  const reported = useCallback(
    async (previous, formData) => {
      const o = latest.current;
      dispatch({ type: "start", source, text: o.working || withSubject(o.subject, "Working…") });
      let result;
      try {
        result = await o.action(previous, formData);
      } finally {
        dispatch({ type: "end", source });
      }
      if (result?.error) dispatch({ type: "show", source, kind: "error", text: (typeof o.errorText === "function" ? o.errorText(result) : o.errorText) || withSubject(o.subject, result.error) });
      else if (result?.message) dispatch({ type: "show", source, kind: o.saved ? "saved" : "success", text: withSubject(o.subject, result.message) });
      return result;
    },
    [source, dispatch],
  );
  const [state, run, pending] = useActionState(reported, null);
  return [state, run, pending, heldError(all, source)];
}

/** A form's own error, written again beside it when another message took its place in the strip; its × (or trying the action again) removes it. */
export function HeldError({ source, text }) {
  const [, dispatch] = useStrip();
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
  const [, dispatch] = useStrip();
  useEffect(() => {
    dispatch({ type: "show", source, kind: "success", text });
    const url = new URL(window.location.href);
    for (const key of [param, "uid"]) url.searchParams.delete(key);
    // Null, not the current history state: the state holds Next's own record of the address, and keeping it would leave the router believing the marker is still there.
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }, [source, text, param, dispatch]);
  return null;
}
