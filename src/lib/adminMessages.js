/** What the admin's one message strip shows, and when (PP-82, Alphire UX 7.1 to 7.3). Pure rules, no screen: src/app/admin/MessageStrip.jsx draws them and src/lib/adminMessages.test.mjs checks them.
 *
 * A message belongs to a *source*: the one form or button that made it ("hide:<guid>"). The strip shows one message at a time.
 *  - an error stays until its × is pressed;
 *  - success and information close after four seconds, and a Save's small card after three;
 *  - a working line ("Drafting…") stays until its step ends, and comes back if another message covered it first (a step that is still running is never forgotten);
 *  - an error is never lost: when another message takes the strip, the error is "held" and its own form writes it again in red beside itself, until its × is pressed or the same action is tried again.
 */

export const SUCCESS_MS = 4000;
export const SAVED_MS = 3000;

/** The kinds a message can have, and how long each one lasts on its own (null = until something ends it). */
export const KINDS = { error: null, working: null, success: SUCCESS_MS, info: SUCCESS_MS, saved: SAVED_MS };

export const emptyState = () => ({ seq: 0, current: null, held: {}, running: {} });

/** The working line of the newest step still running, or null: what the strip goes back to when the message on top of it closes. */
function backToWorking(running) {
  let latest = null;
  for (const [source, r] of Object.entries(running)) if (!latest || r.seq > latest.seq) latest = { seq: r.seq, source, kind: "working", text: r.text };
  return latest;
}

/** How long a message lasts before it closes by itself, in milliseconds, or null when it stays. */
export function lastsMs(message) {
  return message ? KINDS[message.kind] ?? null : null;
}

/** Puts the thing's name in front of a message: Story "Title": Hidden from the public site. */
export function withSubject(subject, text) {
  const t = String(text || "").trim();
  if (!t) return "";
  return subject ? `${subject}: ${t}` : t;
}

/**
 * The next state after one event. Events:
 *   { type: "show", source, kind, text }  a result: error, success, info or saved
 *   { type: "start", source, text }       the action began: its working line takes the strip, and an old error of the same source is cleared (it is being tried again)
 *   { type: "end", source }               the action ended, however it ended: its working line goes
 *   { type: "dismiss" }                   the strip's × (an error is then gone for good, held copy too)
 *   { type: "dismissHeld", source }       the × beside a form's own repeated error
 *   { type: "expire", seq }               the timer of the message numbered seq ran out
 */
export function reduce(state, event) {
  switch (event.type) {
    case "show": {
      const seq = state.seq + 1;
      const held = { ...state.held };
      if (event.kind === "error") held[event.source] = { text: event.text, seq };
      else delete held[event.source];
      // A result of its own means that source's step is over.
      const running = { ...state.running };
      delete running[event.source];
      return { seq, held, running, current: { seq, source: event.source, kind: event.kind, text: event.text } };
    }
    case "start": {
      const seq = state.seq + 1;
      const held = { ...state.held };
      delete held[event.source];
      const running = { ...state.running, [event.source]: { seq, text: event.text } };
      return { seq, held, running, current: { seq, source: event.source, kind: "working", text: event.text } };
    }
    case "end": {
      if (!state.running[event.source]) return state;
      const running = { ...state.running };
      delete running[event.source];
      const c = state.current;
      const gone = c && c.kind === "working" && c.source === event.source;
      return { ...state, running, current: gone ? backToWorking(running) : c };
    }
    case "dismiss": {
      const c = state.current;
      if (!c) return state;
      const held = { ...state.held };
      if (c.kind === "error" && held[c.source]?.seq === c.seq) delete held[c.source];
      return { ...state, held, current: backToWorking(state.running) };
    }
    case "dismissHeld": {
      if (!state.held[event.source]) return state;
      const held = { ...state.held };
      delete held[event.source];
      const c = state.current;
      return { ...state, held, current: c && c.kind === "error" && c.source === event.source ? backToWorking(state.running) : c };
    }
    case "expire": {
      const c = state.current;
      if (c && c.seq === event.seq && lastsMs(c) !== null) return { ...state, current: backToWorking(state.running) };
      return state;
    }
    default:
      return state;
  }
}

/** The error a form must write again beside itself: it has one held, and the strip is no longer showing it. Null otherwise (so nothing is shown twice). */
export function heldError(state, source) {
  const h = state.held[source];
  if (!h) return null;
  const c = state.current;
  if (c && c.kind === "error" && c.source === source && c.seq === h.seq) return null;
  return h.text;
}
