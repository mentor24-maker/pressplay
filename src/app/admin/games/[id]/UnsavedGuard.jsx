"use client";
/** Shares one fact between a game's edit form and its Publish button (PP-118): does the form hold changes that are not saved yet? Publish works on the saved copy, so it stays off while this is true. Outside this provider (the Games list) nothing is ever unsaved. */
import { createContext, useContext, useState, useMemo } from "react";

const Ctx = createContext({ unsaved: false, setUnsaved: () => {} });

export function UnsavedProvider({ children }) {
  const [unsaved, setUnsaved] = useState(false);
  const value = useMemo(() => ({ unsaved, setUnsaved }), [unsaved]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useUnsaved = () => useContext(Ctx);

/** True when any field differs from the saved copy. Each field carries its saved value in data-saved (a radio: "1" when it is the saved choice), so putting a field back counts as no change. */
export function formIsDirty(form) {
  if (!form) return false;
  for (const el of form.elements) {
    if (el.dataset?.saved === undefined) continue;
    if (el.type === "radio" ? el.checked !== (el.dataset.saved === "1") : el.value !== el.dataset.saved) return true;
  }
  return false;
}

export const UNSAVED_TEXT = "You have unsaved changes. Save them first: publishing works on the saved copy.";
