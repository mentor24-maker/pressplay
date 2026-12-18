"use client";
/** One page's editor form (PP-49). Blocks are edited in the browser and sent whole when you click Save; the server checks every one again. */
import { useState, useActionState } from "react";
import { savePageAction, publishPageAction, unpublishPageAction } from "../actions";
import { BLOCK_TYPES, BLOCK_LABELS, blankBlock, moveBlock, removeBlock } from "@/lib/sitePages";

const wide = { width: "100%", maxWidth: 640 };

export default function PageEditor({ page }) {
  const [title, setTitle] = useState(page.title);
  const [slug, setSlug] = useState(page.slug);
  const [blocks, setBlocks] = useState(page.blocks || []);
  const [adding, setAdding] = useState("heading");
  const [saved, save, saving] = useActionState(savePageAction, null);
  const [changed, change, changing] = useActionState(page.status === "published" ? unpublishPageAction : publishPageAction, null);

  const edit = (i, patch) => setBlocks(blocks.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  const apply = (res) => { if (res.ok) setBlocks(res.blocks); };

  return (
    <>
      <p className="sub">
        {page.status === "published"
          ? <>Published at <a href={`/${page.slug}`}>/{page.slug}</a>. Unsaved changes to the address are not live until you save.</>
          : "Draft: only staff can see it. Save your changes before publishing."}
      </p>
      <form action={save}>
        <input type="hidden" name="id" value={page.id} />
        <input type="hidden" name="updated_at" value={page.updated_at} />
        <input type="hidden" name="blocks" value={JSON.stringify(blocks)} />
        <label style={{ display: "grid", gap: 2, margin: "6px 0" }}>Title<input type="text" name="title" value={title} onChange={(e) => setTitle(e.target.value)} style={wide} /></label>
        <label style={{ display: "grid", gap: 2, margin: "6px 0" }}>Address (slug)<input type="text" name="slug" value={slug} onChange={(e) => setSlug(e.target.value)} style={wide} /></label>

        <h3>Blocks</h3>
        {blocks.length === 0 && <p className="sub">No blocks yet. Add one below.</p>}
        {blocks.map((b, i) => (
          <fieldset key={i} style={{ margin: "12px 0" }}>
            <legend>{i + 1}. {BLOCK_LABELS[b.type] || b.type}</legend>
            {b.type === "heading" && (
              <input type="text" aria-label="Heading text" value={b.text || ""} onChange={(e) => edit(i, { text: e.target.value })} style={wide} />
            )}
            {b.type === "text" && (
              <textarea aria-label="Text (a blank line starts a new paragraph)" rows={5} value={b.text || ""} onChange={(e) => edit(i, { text: e.target.value })} style={wide} />
            )}
            {b.type === "button" && (
              <div style={{ display: "grid", gap: 4 }}>
                <input type="text" aria-label="Button label" placeholder="Label" value={b.label || ""} onChange={(e) => edit(i, { label: e.target.value })} style={wide} />
                <input type="text" aria-label="Button address" placeholder="/know-your-city or https://…" value={b.href || ""} onChange={(e) => edit(i, { href: e.target.value })} style={wide} />
              </div>
            )}
            <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
              <button type="button" onClick={() => apply(moveBlock(blocks, i, -1))} disabled={i === 0}>Move up</button>
              <button type="button" onClick={() => apply(moveBlock(blocks, i, 1))} disabled={i === blocks.length - 1}>Move down</button>
              <button type="button" onClick={() => apply(removeBlock(blocks, i))}>Remove</button>
            </div>
          </fieldset>
        ))}
        <div style={{ display: "flex", gap: 8, alignItems: "center", margin: "12px 0" }}>
          <label>Add block{" "}
            <select value={adding} onChange={(e) => setAdding(e.target.value)}>
              {BLOCK_TYPES.map((t) => <option key={t} value={t}>{BLOCK_LABELS[t]}</option>)}
            </select>
          </label>
          <button type="button" onClick={() => setBlocks([...blocks, blankBlock(adding)])}>Add</button>
        </div>

        <button className="btn" type="submit" disabled={saving}>{saving ? "Saving…" : "Save"}</button>
        {saved?.error && <p role="alert"><strong>{saved.error}</strong></p>}
        {saved?.message && <p role="status">{saved.message}</p>}
      </form>

      <h3>{page.status === "published" ? "Unpublish" : "Publish"}</h3>
      <form action={change}>
        <input type="hidden" name="id" value={page.id} />
        <button className="btn" type="submit" disabled={changing}>{page.status === "published" ? "Unpublish" : "Publish"}</button>
        {changed?.error && <p role="alert"><strong>{changed.error}</strong></p>}
        {changed?.message && <p role="status">{changed.message}</p>}
      </form>
    </>
  );
}
