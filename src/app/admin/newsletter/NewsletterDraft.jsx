"use client";
/** The newsletter draft (PP-98): a subject box, an introduction box, a live preview and two copy buttons. Edits are not saved. The subject is in neither copy: a mail service keeps it in a box of its own. */
import { useState } from "react";
import { toHtml, toText } from "@/lib/newsletterDraft";
import { useReportedAction, HeldError } from "../MessageStrip";

export default function NewsletterDraft({ stories, initialSubject, initialIntro }) {
  // Only what the editor typed is kept (null = untouched), so an untouched box follows the stories when they change.
  const [typedSubject, setSubject] = useState(null);
  const [typedIntro, setIntro] = useState(null);
  const subject = typedSubject ?? initialSubject;
  const intro = typedIntro ?? initialIntro;
  const [refused, setRefused] = useState({ html: false, text: false }); // which kinds the browser refused; each box draws the current text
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
      setRefused((r) => ({ ...r, [kind]: false }));
      return { message: kind === "html" ? "Copied the email as HTML." : "Copied the email as plain text." };
    } catch {
      setRefused((r) => ({ ...r, [kind]: true }));
      return { error: "The browser would not copy. The text is shown below to copy by hand." };
    }
  }
  const [, runHtml, pendingHtml, heldHtml] = useReportedAction("copy-html", () => copy("html"), { subject: "Newsletter Draft" });
  const [, runText, pendingText, heldText] = useReportedAction("copy-text", () => copy("text"), { subject: "Newsletter Draft" });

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
        <form action={runHtml}><button type="submit" className="btn" disabled={pendingHtml}>Copy as Email HTML</button><HeldError source="copy-html" text={heldHtml} /></form>
        <form action={runText}><button type="submit" className="btn" disabled={pendingText}>Copy as Plain Text</button><HeldError source="copy-text" text={heldText} /></form>
      </div>
      {refused.html && (
        <label className="field">
          <span>Email HTML to Copy by Hand</span>
          <textarea rows={8} readOnly value={html} onFocus={(e) => e.target.select()} className="w-long" />
        </label>
      )}
      {refused.text && (
        <label className="field">
          <span>Plain Text to Copy by Hand</span>
          <textarea rows={8} readOnly value={text} onFocus={(e) => e.target.select()} className="w-long" />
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
