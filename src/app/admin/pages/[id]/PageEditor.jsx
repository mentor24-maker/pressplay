"use client";
/** One page's editor form (PP-49). Blocks are edited in the browser and sent whole when you click Save; the server checks every one again. */
import Link from "next/link";
import { useState, useActionState } from "react";
import { savePageAction, publishPageAction, unpublishPageAction } from "../actions";
import { CATEGORY_LABELS } from "@/lib/categories";
import { HEADLINES_MAX, BLOCK_TYPES, BLOCK_LABELS, blankBlock, moveBlock, removeBlock } from "@/lib/sitePages";

const wide = { width: "100%", maxWidth: 640 };

export default function PageEditor({ page, gameOptions = [] }) {
  const [title, setTitle] = useState(page.title);
  const [slug, setSlug] = useState(page.slug);
  const [blocks, setBlocks] = useState(page.blocks || []);
  const [adding, setAdding] = useState("heading");
  const [updatedAt, setUpdatedAt] = useState(page.updated_at);
  const [lastSaved, setLastSaved] = useState(() => JSON.stringify([page.title, page.slug, page.blocks || []]));
  const [saved, save, saving] = useActionState(async (prev, formData) => {
    const res = await savePageAction(prev, formData);
    if (res?.updatedAt) {
      setUpdatedAt(res.updatedAt);
      setLastSaved(JSON.stringify([formData.get("title"), formData.get("slug"), JSON.parse(formData.get("blocks") || "[]")]));
    }
    return res;
  }, null);
  const dirty = JSON.stringify([title, slug, blocks]) !== lastSaved;
  // Publish and Unpublish also move updated_at; keep it, or the next Save is refused as "changed since you opened it".
  const statusAction = page.status === "published" ? unpublishPageAction : publishPageAction;
  const [changed, change, changing] = useActionState(async (prev, formData) => {
    const res = await statusAction(prev, formData);
    if (res?.updatedAt) setUpdatedAt(res.updatedAt);
    return res;
  }, null);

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
      <form action={save}>
        <input type="hidden" name="id" value={page.id} />
        <input type="hidden" name="updated_at" value={updatedAt} />
        <input type="hidden" name="blocks" value={JSON.stringify(blocks)} />
        <label style={{ display: "grid", gap: 2, margin: "6px 0" }}>Title<input type="text" name="title" value={title} onChange={(e) => setTitle(e.target.value)} style={wide} /></label>
        <label style={{ display: "grid", gap: 2, margin: "6px 0" }}>Address (Slug)<input type="text" name="slug" value={slug} onChange={(e) => setSlug(e.target.value)} style={wide} /></label>

        <h3>Blocks</h3>
        {blocks.length === 0 && <p className="sub">No blocks yet. Add one below.</p>}
        {blocks.map((b, i) => (
          <fieldset key={i} style={{ margin: "12px 0" }}>
            <legend>{i + 1}. {BLOCK_LABELS[b.type] || b.type}</legend>
            {b.type === "heading" && (
              <input type="text" aria-label="Heading Text" value={b.text || ""} onChange={(e) => edit(i, { text: e.target.value })} style={wide} />
            )}
            {b.type === "text" && (
              <textarea aria-label="Text (A Blank Line Starts a New Paragraph)" rows={5} value={b.text || ""} onChange={(e) => edit(i, { text: e.target.value })} style={wide} />
            )}
            {b.type === "button" && (
              <div style={{ display: "grid", gap: 4 }}>
                <input type="text" aria-label="Button Label" placeholder="Label" value={b.label || ""} onChange={(e) => edit(i, { label: e.target.value })} style={wide} />
                <input type="text" aria-label="Button Address" placeholder="/know-your-city or https://…" value={b.href || ""} onChange={(e) => edit(i, { href: e.target.value })} style={wide} />
              </div>
            )}
            {b.type === "game" && (
              <select aria-label="Game (Published Games Only)" value={String(b.gameId ?? "")} onChange={(e) => edit(i, { gameId: e.target.value })} style={wide}>
                <option value="">Pick a Published Game…</option>
                {gameOptions.map((g) => <option key={g.id} value={String(g.id)}>{g.label}</option>)}
                {b.gameId && !gameOptions.some((g) => String(g.id) === String(b.gameId)) && <option value={String(b.gameId)}>Game #{b.gameId} (no longer published)</option>}
              </select>
            )}
            {b.type === "headlines" && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <label>How Many (1 to {HEADLINES_MAX}){" "}
                  <input type="number" min={1} max={HEADLINES_MAX} value={b.count ?? ""} onChange={(e) => edit(i, { count: e.target.value === "" ? "" : Number(e.target.value) })} style={{ width: 70 }} />
                </label>
                <label>Category{" "}
                  <select value={b.category || "all"} onChange={(e) => edit(i, { category: e.target.value })}>
                    <option value="all">All</option>
                    {Object.entries(CATEGORY_LABELS).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
                  </select>
                </label>
              </div>
            )}
            <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
              <button type="button" onClick={() => apply(moveBlock(blocks, i, -1))} disabled={i === 0}>Move Up</button>
              <button type="button" onClick={() => apply(moveBlock(blocks, i, 1))} disabled={i === blocks.length - 1}>Move Down</button>
              <button type="button" onClick={() => apply(removeBlock(blocks, i))}>Remove</button>
            </div>
          </fieldset>
        ))}
        {/* Outside the save form's ownership (form= names no form), so React's form reset after Save cannot change the choice. */}
        <div style={{ display: "flex", gap: 8, alignItems: "center", margin: "12px 0" }}>
            <label>Add Block{" "}
              <select form="add-block-not-a-form" value={adding} onChange={(e) => setAdding(e.target.value)}>
                {BLOCK_TYPES.map((t) => <option key={t} value={t}>{BLOCK_LABELS[t]}</option>)}
              </select>
            </label>
            <button type="button" form="add-block-not-a-form" onClick={() => setBlocks([...blocks, blankBlock(adding)])}>Add</button>
        </div>
        <button className="btn" type="submit" disabled={saving}>{saving ? "Saving…" : "Save"}</button>
        {saved?.error && <p role="alert"><strong>{saved.error}</strong></p>}
        {saved?.message && <p role="status">{saved.message}</p>}
      </form>

      <h3>{page.status === "published" ? "Unpublish" : "Publish"}</h3>
      <form action={change}>
        <input type="hidden" name="id" value={page.id} />
        <button className="btn" type="submit" disabled={changing || dirty}>{page.status === "published" ? "Unpublish" : "Publish"}</button>
        {dirty && <p className="sub">You have unsaved changes. Save them first: {page.status === "published" ? "unpublishing" : "publishing"} works on the saved copy.</p>}
        {changed?.error && <p role="alert"><strong>{changed.error}</strong></p>}
        {changed?.message && <p role="status">{changed.message}</p>}
      </form>
    </>
  );
}
