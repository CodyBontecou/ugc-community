import { redirect } from "next/navigation";
import { boardAdmin, boardBindings } from "@/lib/job-board/access";
import type { BoardJob } from "@/lib/job-board/model";
import { STATS_FIELDS } from "@/lib/job-board/search";
import { ReviewForm } from "@/components/job-board/review-form";
import { clarificationsFor, type Clarification } from "@/lib/job-board/clarifications";
import { HELD_APPROVAL } from "@/lib/job-board/held-sql.mjs";
import { unconfirmedEmails } from "@/lib/job-board/listing-emails";
import { changesByEdit } from "@/lib/job-board/listing-edits";
import type { EditChange } from "@/lib/job-board/edit-changes.mjs";
import { JOB_REPORT_REASONS, openJobReports, type OpenJobReport } from "@/lib/job-board/job-reports";
function OpenReports({ reports }: { reports?: OpenJobReport[] }) {
  if (!reports?.length) return null;
  return <div className="mt-3 rounded-[8px] border border-[#F2B8C6] bg-[#FFF6F8] px-4 py-3 text-sm text-[#B0213F] dark:border-[#6B2A3A] dark:bg-[#2A1519] dark:text-[#FF9DB0]"><p className="font-semibold">{reports.length} open report{reports.length === 1 ? "" : "s"}. Saving a review resolves them.</p>
    <ul className="mt-1 space-y-1">{reports.map((report, index) => <li key={index}>⚑ {JOB_REPORT_REASONS[report.reason]}{report.details ? `: ${report.details}` : ""} <span className="text-xs">({report.created_at.slice(0, 10)})</span></li>)}</ul></div>;
}
function EditChanges({ jobId, changes }: { jobId: string; changes?: EditChange[] }) {
  return <div aria-label="Changes to a live listing" className="mt-3 rounded-[8px] border border-warm-gray-200 px-4 py-3 text-sm [overflow-wrap:anywhere]">
    <p className="font-semibold">Changes to a <a href={`/jobs/${encodeURIComponent(jobId)}`} className="underline">live listing</a>. It stays up as it is until you approve them.</p>
    {changes?.length ? <dl className="mt-2 space-y-2">{changes.map(change => <div key={change.field}><dt className="font-medium">{change.label}</dt><dd className="whitespace-pre-line text-warm-gray-600"><del>{change.from || "(empty)"}</del></dd><dd className="whitespace-pre-line">{change.to || "(empty)"}</dd></div>)}</dl> : <p className="mt-1">No differences from the live listing.</p>}</div>;
}
function Clarifications({ rounds }: { rounds?: Clarification[] }) {
  if (!rounds?.length) return null;
  return <div aria-label="Clarification history" className="mt-3 rounded-[8px] border border-warm-gray-200 px-4 py-3 text-sm"><p className="font-semibold">Asked the brand for changes</p>
    <ol className="mt-1 space-y-2">{rounds.map(round => <li key={round.id}><span className="text-xs text-warm-gray-600">Round {round.round} · asked {round.created_at.slice(0, 10)} by {round.created_by} · {round.sent_at ? `emailed ${round.sent_at.slice(0, 10)}` : "not emailed yet"} · {round.answered_at ? `answered ${round.answered_at.slice(0, 10)}` : `lapses ${round.expires_at.slice(0, 10)}`}{round.outcome && round.outcome !== "answered" ? ` · ${round.outcome}` : ""}</span>
      <ul className="list-disc pl-5">{round.questions.map((question, index) => <li key={index}><span className="font-medium">{question.field}:</span> {question.message}</li>)}</ul></li>)}</ol></div>;
}
export const dynamic = "force-dynamic";
function ReviewFlags({ value }: { value?: string }) {
  let flags: { code: string; message: string }[] = [];
  try { flags = JSON.parse(value || "[]"); } catch { /* older rows */ }
  if (!flags.length) return null;
  return <ul aria-label="Review flags" className="mt-3 space-y-1 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">{flags.map(flag => <li key={flag.code}>⚑ {flag.message}</li>)}</ul>;
}
export default async function OpportunityReviewPage({ searchParams }: { searchParams: Promise<{ page?: string; show?: string }> }) {
  if (!await boardAdmin()) redirect("/sign-in");
  try {
    const db = (await boardBindings()).JOB_BOARD;
    const params = await searchParams;
    const page = Math.max(1, Math.floor(Number(params.page) || 1));
    // Approved listings that wait for the brand to confirm an address need no review: they're only behind a link.
    const waiting = params.show === "waiting", held = `(status='pending_review' AND ${HELD_APPROVAL})`;
    // Listings with open reports come first within their status.
    const rows = await db.prepare(`SELECT *, ${STATS_FIELDS}, (SELECT group_concat(tag) FROM board_job_tags t WHERE t.job_id=board_jobs.id) AS tags FROM board_jobs WHERE ${waiting ? held : `NOT ${held}`}
      ORDER BY CASE status WHEN 'pending_review' THEN 0 WHEN 'needs_changes' THEN 1 WHEN 'published' THEN 2 ELSE 3 END,
        EXISTS (SELECT 1 FROM board_job_reports r WHERE r.job_id=board_jobs.id AND r.resolved_at IS NULL) DESC, updated_at DESC LIMIT 20 OFFSET ?`).bind((page - 1) * 20).all<BoardJob>();
    const reports = await openJobReports(db, rows.results.map(job => job.id));
    const rounds = await clarificationsFor(db, rows.results.map(job => job.id));
    const edits = await changesByEdit(db, rows.results.filter(job => ["pending_review", "needs_changes"].includes(job.status)));
    const counts = await db.prepare(`SELECT COUNT(*) AS total, COALESCE(SUM(status='pending_review' AND NOT ${held}), 0) AS pending, COALESCE(SUM(${held}), 0) AS held, COALESCE(SUM(status='needs_changes'), 0) AS changes, COALESCE(SUM(status='published'), 0) AS published FROM board_jobs`).first<{ total: number; pending: number; held: number; changes: number; published: number }>();
    const total = counts?.total || 0, heldCount = counts?.held || 0, shown = waiting ? heldCount : total - heldCount, show = waiting ? "&show=waiting" : "";
    const unconfirmed = new Map(waiting ? await Promise.all(rows.results.map(async job => [job.id, (await unconfirmedEmails(db, job.id)).emails] as const)) : []);
    return <div className="space-y-8">
      <div className="grid sm:grid-cols-4 gap-4">{[["Awaiting review", counts?.pending], ["Needs changes", counts?.changes], ["Published", counts?.published], ["All listings", total]].map(([label, value]) => <div key={String(label)} className="p-5 rounded-2xl bg-surface border border-warm-gray-200"><p className="text-3xl font-medium mb-2">{value || 0}</p><p className="text-sm text-warm-gray-600">{label}</p></div>)}</div>
      <div><h3 className="text-3xl">{waiting ? "Approved, waiting on the brand" : "Review queue & listings"}</h3>
        {waiting ? <p className="mt-2 text-sm text-warm-gray-600">You approved these. Each goes live by itself once the brand confirms its address. <a href="?" className="underline">Back to the review queue</a></p>
          : heldCount > 0 && <p className="mt-2 text-sm text-warm-gray-600"><a href="?show=waiting" className="underline">{heldCount} approved, waiting on the brand</a></p>}</div>
      {waiting && !rows.results.length && <p className="text-sm text-warm-gray-600">Nothing is waiting.</p>}
      {rows.results.map(job => <article key={job.id} id={`job-${job.id}`} className="scroll-mt-24 rounded-[12px] border border-warm-gray-200 bg-surface p-6"><div className="flex flex-wrap gap-3 text-xs text-warm-gray-600 mb-3"><span>{waiting ? `${job.edit_of ? "edit " : ""}approved, waiting for the brand to confirm ${unconfirmed.get(job.id)?.join(" and ") || "its address"}` : job.edit_of ? `edit ${job.edit_applied_at ? "approved" : job.status}` : job.status}</span><span>Submitted {job.created_at.slice(0, 10)}</span>{job.status === "published" && <span title="Distinct sessions in the last 90 days that allowed analytics. Only admins see this.">{Number(job.view_count) || 0} views · {Number(job.apply_count) || 0} clicked apply</span>}</div><h4 className="text-2xl mb-3">{job.company}: {job.title}</h4><p className="text-sm text-warm-gray-600">Private submission contact: {job.submitter_email || "Not provided"}. Contact ownership is not automatically verified.</p>{job.company_website && <p className="text-sm text-warm-gray-600 mt-1">Brand website: <a href={job.company_website} target="_blank" rel="noopener noreferrer" className="underline">{job.company_website}</a></p>}<ReviewFlags value={job.review_flags} />{edits.has(job.id) && <EditChanges jobId={job.edit_of!} changes={edits.get(job.id)!.changes} />}<OpenReports reports={reports.get(job.id)} /><Clarifications rounds={rounds.get(job.id)} />{(!job.edit_of || edits.has(job.id)) && <details className="mt-4"><summary className="cursor-pointer font-medium">{job.edit_of ? "Review these changes" : "Review and edit listing"}</summary><ReviewForm job={job} /></details>}</article>)}
      <nav className="flex justify-between text-sm" aria-label="Review pagination">{page > 1 ? <a href={`?page=${page - 1}${show}`} className="underline">Previous</a> : <span />}{page * 20 < shown && <a href={`?page=${page + 1}${show}`} className="underline">Next</a>}</nav>
    </div>;
  } catch { return <p role="alert" className="p-6 bg-surface rounded-2xl">The review queue is temporarily unavailable. Check the job-board binding and migrations.</p>; }
}
