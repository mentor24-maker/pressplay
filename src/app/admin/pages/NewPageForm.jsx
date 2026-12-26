"use client";
/** The "New Page" form on /admin/pages (PP-49). */
import { createPageAction } from "./actions";
import TitleRow from "../TitleRow";
import { useReportedAction, HeldError } from "../MessageStrip";

export default function NewPageForm() {
  const [state, run, pending, held] = useReportedAction("page:new", createPageAction, { subject: "New page" });
  return (
    <>
      <TitleRow title="Pages">
        <button className="btn btn-primary" type="submit" form="new-page-form" disabled={pending}>{pending ? "Creating…" : "New Page"}</button>
      </TitleRow>
      <form id="new-page-form" action={run} key={state?.nonce} className="form" style={{ margin: "12px 0 24px" }}>
        <h3 style={{ margin: 0 }}>New Page</h3>
        <label className="field"><span>Title</span><input type="text" name="title" defaultValue={state?.values?.title || ""} className="w-short" /></label>
        <label className="field"><span>Address (Slug)</span><input type="text" name="slug" defaultValue={state?.values?.slug || ""} placeholder="about-us" className="w-short" /></label>
        <HeldError source="page:new" text={held} />
      </form>
    </>
  );
}
