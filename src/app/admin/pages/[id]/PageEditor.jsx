"use client";
/** One page's editor form (PP-49). Blocks are edited in the browser and sent whole when you click Save; the server checks every one again. */
import Link from "next/link";
import { useState } from "react";
import { savePageAction, publishPageAction, unpublishPageAction } from "../actions";
import { useReportedAction, HeldError } from "../../MessageStrip";
import { CATEGORY_LABELS } from "@/lib/categories";
import { HEADLINES_MAX, BLOCK_TYPES, BLOCK_LABELS, blankBlock, moveBlock, removeBlock } from "@/lib/sitePages";

export default function PageEditor({ page, gameOptions = [] }) {
  const [title, setTitle] = useState(page.title);
  const [slug, setSlug] = useState(page.slug);
  const [blocks, setBlocks] = useState(page.blocks || []);
  const [adding, setAdding] = useState("heading");
  const [updatedAt, setUpdatedAt] = useState(page.updated_at);
  const [lastSaved, setLastSaved] = useState(() => JSON.stringify([page.title, page.slug, page.blocks || []]));
  const subject = `Page "${page.title}"`;
  const [saved, save, saving, heldSave] = useReportedAction(`page:${page.id}:save`, async (prev, formData) => {
    const res = await savePageAction(prev, formData);
    if (res?.updatedAt) {
      setUpdatedAt(res.updatedAt);
      setLastSaved(JSON.stringify([formData.get("title"), formData.get("slug"), JSON.parse(formData.get("blocks") || "[]")]));
    }
    return res;
  }, { subject, saved: true });
  const dirty = JSON.stringify([title, slug, blocks]) !== lastSaved;
  // Publish and Unpublish also move updated_at; keep it, or the next Save is refused as "changed since you opened it".
  const statusAction = page.status === "published" ? unpublishPageAction : publishPageAction;
  const [changed, change, changing, heldChange] = useReportedAction(`page:${page.id}:status`, async (prev, formData) => {
    const res = await statusAction(prev, formData);
    if (res?.updatedAt) setUpdatedAt(res.updatedAt);
    return res;
  }, { subject });

  const edit = (i, patch) => setBlocks(blocks.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  const apply = (res) => { if (res.ok) setBlocks(res.blocks); };

  return (
    <>
      <p><Link href={`/admin/pages/${page.id}/preview`}>Preview</Link> (shows the saved copy, draft or published)</p>
      <p className="sub">
        {page.status === "published"
          ? <>Published at <a href={`/${page.slug}`}>/{page.slug}</a>. Unsaved changes to the address are not live until you save.</>
          : "Draft: only staff can see it. Save your changes before publishing."}
      </p>
      <form action={save} className="form">
        <input type="hidden" name="id" value={page.id} />
        <input type="hidden" name="updated_at" value={updatedAt} />
        <input type="hidden" name="blocks" value={JSON.stringify(blocks)} />
        <label className="field"><span>Title</span><input type="text" name="title" value={title} onChange={(e) => setTitle(e.target.value)} className="w-short" /></label>
        <label className="field"><span>Address (Slug)</span><input type="text" name="slug" value={slug} onChange={(e) => setSlug(e.target.value)} className="w-short" /></label>

        <h3>Blocks</h3>
        {blocks.length === 0 && <p className="sub">No blocks yet. Add one below.</p>}
        {blocks.map((b, i) => (
          <fieldset key={i}>
            <legend>{i + 1}. {BLOCK_LABELS[b.type] || b.type}</legend>
            {b.type === "heading" && (
              <label className="field"><span>Heading Text</span><input type="text" value={b.text || ""} onChange={(e) => edit(i, { text: e.target.value })} className="w-long" /></label>
            )}
            {b.type === "text" && (
              <label className="field"><span>Text</span><textarea rows={5} value={b.text || ""} onChange={(e) => edit(i, { text: e.target.value })} className="w-long" /><span className="field-hint">A blank line starts a new paragraph.</span></label>
            )}
            {b.type === "button" && (
              <>
                <label className="field"><span>Button Label</span><input type="text" placeholder="Label" value={b.label || ""} onChange={(e) => edit(i, { label: e.target.value })} className="w-short" /></label>
                <label className="field"><span>Button Address</span><input type="text" placeholder="/know-your-city or https://…" value={b.href || ""} onChange={(e) => edit(i, { href: e.target.value })} className="w-long" /></label>
              </>
            )}
            {b.type === "game" && (
              <label className="field"><span>Game (Published Games Only)</span><select value={String(b.gameId ?? "")} onChange={(e) => edit(i, { gameId: e.target.value })} className="w-long">
                <option value="">Pick a Published Game…</option>
                {gameOptions.map((g) => <option key={g.id} value={String(g.id)}>{g.label}</option>)}
                {b.gameId && !gameOptions.some((g) => String(g.id) === String(b.gameId)) && <option value={String(b.gameId)}>Game #{b.gameId} (no longer published)</option>}
              </select></label>
            )}
            {b.type === "headlines" && (
              <div className="btn-row">
                <label className="field-inline"><span>How Many (1 to {HEADLINES_MAX})</span>
                  <input type="number" min={1} max={HEADLINES_MAX} value={b.count ?? ""} onChange={(e) => edit(i, { count: e.target.value === "" ? "" : Number(e.target.value) })} className="w-number" />
                </label>
                <label className="field-inline"><span>Category</span>
                  <select value={b.category || "all"} onChange={(e) => edit(i, { category: e.target.value })}>
                    <option value="all">All</option>
                    {Object.entries(CATEGORY_LABELS).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
                  </select>
                </label>
              </div>
            )}
            {b.type === "ask" && (
              <>
                <label className="field"><span>Heading</span><input type="text" maxLength={200} value={b.heading || ""} onChange={(e) => edit(i, { heading: e.target.value })} className="w-long" /></label>
                <label className="field"><span>Introduction (Optional)</span><textarea rows={3} maxLength={500} value={b.intro || ""} onChange={(e) => edit(i, { intro: e.target.value })} className="w-long" /><span className="field-hint">Up to 500 characters, shown above the form.</span></label>
              </>
            )}
            {b.type === "newsletter" && (
              <>
                <label className="field"><span>Heading</span><input type="text" maxLength={200} value={b.heading || ""} onChange={(e) => edit(i, { heading: e.target.value })} className="w-long" /></label>
                <label className="field"><span>Consent Sentence</span><textarea rows={3} maxLength={300} value={b.consent || ""} onChange={(e) => edit(i, { consent: e.target.value })} className="w-long" /><span className="field-hint">Required, up to 300 characters. Shown under the email box and saved with each signup. Changing it does not change what earlier signups saw.</span></label>
              </>
            )}
            {b.type === "sponsor" && (
              <>
                <label className="field"><span>Business Name</span><input type="text" maxLength={80} value={b.name || ""} onChange={(e) => edit(i, { name: e.target.value })} className="w-long" /></label>
                <label className="field"><span>Message</span><textarea rows={3} maxLength={300} value={b.message || ""} onChange={(e) => edit(i, { message: e.target.value })} className="w-long" /><span className="field-hint">Required, plain text, up to 300 characters. Readers see "Paid sponsor" above it; that label cannot be changed.</span></label>
                <label className="field"><span>Link</span><input type="text" placeholder="https://…" value={b.href || ""} onChange={(e) => edit(i, { href: e.target.value })} className="w-long" /><span className="field-hint">Required, a full https:// address.</span></label>
                <div className="btn-row">
                  <label className="field-inline"><span>Start Date</span><input type="date" value={b.start || ""} onChange={(e) => edit(i, { start: e.target.value })} /></label>
                  <label className="field-inline"><span>End Date</span><input type="date" value={b.end || ""} onChange={(e) => edit(i, { end: e.target.value })} /></label>
                </div>
                <p className="field-hint">Both dates count, in Mountain time: the message runs from midnight at the start of the Start Date until midnight at the end of the End Date. On a quiet page it may appear a few minutes late.</p>
              </>
            )}
            <div className="btn-row">
              <button type="button" className="btn" onClick={() => apply(moveBlock(blocks, i, -1))} disabled={i === 0}>Move Up</button>
              <button type="button" className="btn" onClick={() => apply(moveBlock(blocks, i, 1))} disabled={i === blocks.length - 1}>Move Down</button>
              <button type="button" className="btn btn-danger" onClick={() => apply(removeBlock(blocks, i))}>Remove</button>
            </div>
          </fieldset>
        ))}
        {/* Outside the save form's ownership (form= names no form), so React's form reset after Save cannot change the choice. */}
        <div className="btn-row">
            <label className="field-inline"><span>Add Block</span>
              <select form="add-block-not-a-form" value={adding} onChange={(e) => setAdding(e.target.value)}>
                {BLOCK_TYPES.map((t) => <option key={t} value={t}>{BLOCK_LABELS[t]}</option>)}
              </select>
            </label>
            <button type="button" className="btn" form="add-block-not-a-form" onClick={() => setBlocks([...blocks, blankBlock(adding)])}>Add</button>
        </div>
        <button className="btn btn-save" type="submit" disabled={saving}>{saving ? "Saving…" : "Save"}</button>
        <HeldError source={`page:${page.id}:save`} text={heldSave} />
      </form>

      <h3>{page.status === "published" ? "Unpublish" : "Publish"}</h3>
      <form action={change} className="form">
        <input type="hidden" name="id" value={page.id} />
        <button className={`btn ${page.status === "published" ? "" : "btn-save"}`} type="submit" disabled={changing || dirty}>{page.status === "published" ? "Unpublish" : "Publish"}</button>
        {dirty && <p className="sub">You have unsaved changes. Save them first: {page.status === "published" ? "unpublishing" : "publishing"} works on the saved copy.</p>}
        <HeldError source={`page:${page.id}:status`} text={heldChange} />
      </form>
    </>
  );
}
