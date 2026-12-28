/**
 * PressPlay Today — admin Reader Questions (PP-99).
 *
 * What readers sent through an Ask the Newsroom block, newest first, with a
 * status list on each row (New, Following Up, Closed; ./QuestionStatus.jsx).
 * Nothing here is ever shown publicly. The sign-in check runs before this page,
 * in src/proxy.js, and again here (../gate.jsx). Reads `reader_questions`
 * (every page of 1,000 rows); a failed read says so, never an empty inbox.
 */
import { listQuestions, STATUS_LABELS } from "@/lib/readerQuestions";
import { formatStoryTime } from "@/lib/storyTime";
import { schemaHint } from "@/lib/schemaHint";
import { adminGate, supabaseHost } from "../gate";
import TitleRow from "../TitleRow";
import AdminTable from "../AdminTable";
import QuestionStatus from "./QuestionStatus";

export const dynamic = "force-dynamic";

const COLUMNS = [
  { key: "question", label: "Question", long: true },
  { key: "from", label: "From", long: true }, // name over email in one column, so the table fits a 1280 px window without sideways scrolling
  { key: "page", label: "Page", long: true },
  { key: "received", label: "Received", type: "date" },
  { key: "status", label: "Status" },
];

export default async function AdminQuestions() {
  const { refused, supabase } = await adminGate({ page: "questions", what: "see the reader questions" });
  if (refused) return refused;
  const host = supabaseHost();
  const res = await listQuestions(supabase).catch((e) => ({ error: { message: e?.message || "unknown error" } }));

  if (res.error) {
    return (
      <>
        <TitleRow title="Query Failed" />
        <p className="sub">
          The app reached Supabase at <code>{host}</code> but could not read the reader questions.
        </p>
        <div className="setup">
          <p><strong>{res.error.message}</strong>{res.error.code ? ` (${res.error.code})` : ""}</p>
          {schemaHint(res.error) ? <p>{schemaHint(res.error)}</p> : null}
        </div>
      </>
    );
  }

  const { rows } = res;
  return (
    <>
      <TitleRow title="Reader Questions" note="Questions and story ideas readers sent through an Ask the Newsroom block, newest first." />
      {rows.length > 0 && (
        <AdminTable
          columns={COLUMNS}
          rows={rows.map((q) => ({
            id: q.id,
            values: {
              question: q.question,
              from: `${q.name || ""} ${q.email || ""}`.trim(),
              page: q.page,
              received: Date.parse(q.created_at),
              status: STATUS_LABELS[q.status] || q.status,
            },
            cells: {
              question: q.question,
              from: q.name || q.email ? <>{q.name || null}{q.name && q.email ? <br /> : null}{q.email || null}</> : "—",
              page: q.page,
              received: formatStoryTime(q.created_at),
              status: <QuestionStatus id={q.id} status={q.status} who={q.name || `question ${q.id}`} />,
            },
          }))}
          initialSort={{ key: "received", dir: "desc" }}
          search="Questions"
        />
      )}
      {!rows.length && <p>No questions have been sent yet.</p>}
    </>
  );
}
