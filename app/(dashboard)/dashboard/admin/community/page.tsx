import { redirect } from "next/navigation";
import { boardAdmin, boardBindings } from "@/lib/job-board/access";
import { communityQueue } from "@/lib/job-board/community-reports";
import type { CommunitySubject } from "@/lib/job-board/community-reports-shared";
import { CommunityModerationActions } from "@/components/community/community-moderation-actions";
import { UploadApprovalActions } from "@/components/community/upload-approval-actions";
import { approvalQueue, type AiReview } from "@/lib/job-board/upload-review";
import { formatDuration, streamPlayerUrl } from "@/lib/job-board/portfolio-shared";
export const dynamic = "force-dynamic";

const when = (time: number) => new Date(time).toISOString().slice(0, 16).replace("T", " ") + " UTC";
const KIND: Record<CommunitySubject, string> = { portfolio_item: "Video", testimonial: "Testimonial", collab_request: "Confirmation request" };
const TABS = [["all", "All"], ["uploads", "Uploads to approve"], ["portfolio_item", "Reported videos"], ["testimonial", "Testimonials"], ["collab_request", "Confirmations"]] as const;
const VERDICT = { approve: ["Looks fine", "border-[#2F7D4F] text-[#2F7D4F] dark:border-[#7FD1A0] dark:text-[#7FD1A0]"], look: ["Look closer", "border-[#B7791F] text-[#8A5A12] dark:border-[#F5D27A] dark:text-[#F5D27A]"], reject: ["Suggests rejecting", "border-[#B0213F] text-[#B0213F] dark:border-[#FF8A8F] dark:text-[#FF8A8F]"] } as const;

/** The AI reviewer's verdict on sampled frames. Advice only: the admin decides. */
function AiVerdict({ review, error }: { review: AiReview | null; error: string | null }) {
  if (!review) return <p className="text-sm text-warm-gray-600">{error ? `AI review failed (${error.slice(0, 120)}). Watch it yourself.` : "AI review pending. It runs within 10 minutes."}</p>;
  const [label, tone] = VERDICT[review.refused ? "look" : review.recommendation ?? "look"];
  return <div className="space-y-1.5 text-sm">
    <p className="flex flex-wrap items-center gap-2"><span className={`inline-flex h-7 items-center rounded-full border px-2.5 text-xs font-semibold ${tone}`}>AI: {label}</span>
      <span className="text-xs text-warm-gray-600">{review.frames} frames · {review.model}{review.refused ? " · declined some questions" : ""}</span></p>
    {review.flags.length > 0 && <ul className="flex flex-wrap gap-1.5">{review.flags.map(flag => <li key={flag.label} className="rounded-[6px] bg-warm-white px-2 py-1 text-xs text-warm-gray-800">{flag.label} <span className="font-mono">{Math.round(flag.probability * 100)}%</span></li>)}</ul>}
    <p className="text-xs text-warm-gray-600">Checks still frames only, not the audio. Watch the video before approving.</p>
  </div>;
}

/** Open reports on portfolio videos, testimonials and confirmation requests (design "Reports and the admin queue"). */
export default async function CommunityReportsPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  if (!await boardAdmin()) redirect("/sign-in");
  const type = (await searchParams).type;
  let queue: Awaited<ReturnType<typeof communityQueue>>;
  let uploads: Awaited<ReturnType<typeof approvalQueue>>;
  try { [queue, uploads] = await Promise.all([communityQueue((await boardBindings()).JOB_BOARD), approvalQueue((await boardBindings()).JOB_BOARD)]); }
  catch { return <p role="alert" className="rounded-2xl bg-surface p-6">The community queue is unavailable. Check that migrations 0022 and 0023 have run.</p>; }
  const showUploads = !type || type === "all" || type === "uploads";
  const shown = type === "uploads" ? [] : type && type !== "all" ? queue.filter(entry => entry.subjectType === type) : queue;
  return <div className="space-y-6">
    <div><h3 className="text-3xl">Community <span className="font-mono text-xl text-warm-gray-500">{uploads.length + queue.length}</span></h3>
      <p className="text-warm-gray-600">Uploaded videos waiting for approval, then reported portfolio videos, testimonials and confirmation requests, oldest first. Custom spaces have <a href="/dashboard/admin/spaces" className="underline underline-offset-4">their own queue</a>.</p></div>
    <nav aria-label="Report type" className="flex flex-wrap gap-1.5">{TABS.map(([value, label]) => <a key={value} href={value === "all" ? "/dashboard/admin/community" : `/dashboard/admin/community?type=${value}`}
      aria-current={(type ?? "all") === value ? "page" : undefined} className="inline-flex h-9 items-center rounded-full border border-field-line px-3.5 text-sm aria-[current=page]:border-ink aria-[current=page]:bg-ink aria-[current=page]:text-on-ink">{label}</a>)}</nav>
    {showUploads && uploads.length > 0 && <section aria-labelledby="uploads-heading" className="space-y-3">
      <h4 id="uploads-heading" className="text-xl">Uploads to approve <span className="font-mono text-base text-warm-gray-500">{uploads.length}</span></h4>
      {uploads.map(upload => <article key={upload.id} className="grid gap-5 rounded-[12px] border border-field-line bg-surface p-5 sm:grid-cols-[160px_minmax(0,1fr)] lg:grid-cols-[200px_minmax(0,1fr)_340px]">
        <iframe src={streamPlayerUrl(upload.streamId)} title={`Video: ${upload.title}`} loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen
          className="aspect-[9/16] w-full max-w-[200px] rounded-[8px] border-0 bg-black" />
        <div className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
          <p className="text-xs font-semibold uppercase tracking-wide text-warm-gray-500">Uploaded video · {when(upload.createdAt)}{upload.durationSeconds ? ` · ${formatDuration(upload.durationSeconds)}` : ""}</p>
          <h5 className="text-lg">{upload.title}</h5>
          <p className="text-sm text-warm-gray-600">{upload.ownerName}{upload.madeFor ? ` · made for ${upload.madeFor}` : ""} · <a href={`/dashboard/admin/users/${encodeURIComponent(upload.ownerUserId)}`} className="underline underline-offset-4">account</a></p>
          <AiVerdict review={upload.aiReview} error={upload.aiError} />
        </div>
        <div className="sm:col-span-2 lg:col-span-1"><UploadApprovalActions id={upload.id} /></div>
      </article>)}
    </section>}
    {showUploads && uploads.length > 0 && shown.length > 0 && <h4 className="text-xl">Reports</h4>}
    {shown.length === 0 && (!showUploads || uploads.length === 0) && <p className="rounded-[12px] border border-field-line bg-surface p-6 text-warm-gray-700">Nothing to review.</p>}
    {shown.map(entry => <article key={`${entry.subjectType}:${entry.subjectId}`} className="grid gap-5 rounded-[12px] border border-field-line bg-surface p-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
        <p className="text-xs font-semibold uppercase tracking-wide text-warm-gray-500">{KIND[entry.subjectType]} · first reported {when(entry.firstReportAt)}</p>
        <h4 className="text-xl">{entry.title}</h4>
        <p className="text-sm text-warm-gray-600">{entry.ownerName} · {entry.detail}{entry.link && <> · <a href={entry.link} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">open</a></>}
          {" · "}<a href={`/dashboard/admin/users/${encodeURIComponent(entry.ownerUserId)}`} className="underline underline-offset-4">account</a></p>
        <ul className="space-y-2">{entry.reports.map(report => <li key={report.id} className="rounded-[8px] border border-field-line px-3.5 py-2.5 text-sm">
          <p className="font-semibold text-warm-gray-900">{report.reasonLabel}</p>
          {report.details && <p className="mt-1 whitespace-pre-wrap text-warm-gray-800">{report.details}</p>}
          <p className="mt-1 text-xs text-warm-gray-600">{when(report.createdAt)} · {report.signedIn ? "signed-in reporter" : "anonymous reporter"}</p>
        </li>)}</ul>
      </div>
      <CommunityModerationActions subjectType={entry.subjectType} subjectId={entry.subjectId} />
    </article>)}
    <p className="text-xs text-warm-gray-600">Approve: the upload shows on the creator’s pages. Reject: it stays hidden and the creator sees “Not approved”. Hide video: off every page, the creator sees “Hidden by moderation”. Revoke confirmation: the job stops counting as verified and the creator sees “Removed by ugc.community”. Remove text only: keeps the confirmation, drops the testimonial. Every action is logged with your email; every action but Keep emails the creator.</p>
  </div>;
}
