"use client";
/** The newsletter draft (PP-98): a subject box, an introduction box, a live preview and two copy buttons. Edits are not saved. The subject is in neither copy: a mail service keeps it in a box of its own. */
import { useState } from "react";
import { toHtml, toText } from "@/lib/newsletterDraft";
import { useReportedAction } from "../MessageStrip";

export default function NewsletterDraft({ stories, initialSubject, initialIntro }) {
  const [subject, setSubject] = useState(initialSubject);
  const [intro, setIntro] = useState(initialIntro);
  const [byHand, setByHand] = useState(null); // which kind ("html" or "text") the browser refused; the box draws the current text
  const html = toHtml({ intro, stories });
  const text = toText({ intro, stories });

  async function copy(kind) {
    try {
      if (!navigator.clipboard) throw new Error("no clipboard");
      if (kind === "html" && typeof ClipboardItem === "function" && navigator.clipboard.write) {
        // Both kinds on the clipboard: an editor takes the formatted email, a plain text box takes the code.
        await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([html], { type: "text/plain" }) })]);
      } else {
        await navigator.clipboard.writeText(kind === "html" ? html : text);
      }
      setByHand(null);
      return { message: kind === "html" ? "Copied the email as HTML." : "Copied the email as plain text." };
    } catch {
      setByHand(kind);
      return { error: "The browser would not copy. The text is shown below to copy by hand." };
    }
  }
  const [, runHtml, pendingHtml] = useReportedAction("copy-html", () => copy("html"), { subject: "Newsletter Draft" });
  const [, runText, pendingText] = useReportedAction("copy-text", () => copy("text"), { subject: "Newsletter Draft" });

  return (
    <div className="form">
      <label className="field">
        <span>Subject</span>
        <input type="text" value={subject} onChange={(e) => setSubject(e.target.value)} className="w-long" />
      </label>
      <label className="field">
        <span>Introduction</span>
        <textarea rows={5} value={intro} onChange={(e) => setIntro(e.target.value)} className="w-long" />
      </label>
      <p className="sub">Changes here are not saved: reloading the page brings back the starting wording. Copy the subject from its box; neither copy includes it.</p>
      <div className="btn-row">
        <form action={runHtml}><button type="submit" className="btn" disabled={pendingHtml}>Copy as Email HTML</button></form>
        <form action={runText}><button type="submit" className="btn" disabled={pendingText}>Copy as Plain Text</button></form>
      </div>
      {byHand && (
        <label className="field">
          <span>{byHand === "html" ? "Email HTML to Copy by Hand" : "Plain Text to Copy by Hand"}</span>
          <textarea rows={8} readOnly value={byHand === "html" ? html : text} onFocus={(e) => e.target.select()} className="w-long" />
        </label>
      )}
      <h2>Preview</h2>
      <p className="sub">Subject: {subject}</p>
      <div
        onClick={(e) => {
          // A headline link opens in a new tab so the editor's unsaved edits stay here.
          const a = e.target.closest && e.target.closest("a");
          if (!a) return;
          e.preventDefault();
          window.open(a.href, "_blank", "noopener,noreferrer");
        }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}
