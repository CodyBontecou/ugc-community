import { redirect } from "next/navigation";
import { boardAdmin, boardBindings } from "@/lib/job-board/access";
import { REPORT_REASONS, moderationQueue } from "@/lib/job-board/space-moderation";
import { CustomSpaceFrame } from "@/components/job-board/custom-space-frame";
import { SpaceModerationActions } from "@/components/job-board/space-moderation-actions";
export const dynamic = "force-dynamic";

const when = (time: number | null) => time ? new Date(time).toISOString().slice(0, 16).replace("T", " ") + " UTC" : "";

/** Reported, auto-hidden and resubmitted creator spaces. The space renders in the same sandbox as on profiles. */
export default async function SpaceModerationPage() {
  if (!await boardAdmin()) redirect("/sign-in");
  let queue: Awaited<ReturnType<typeof moderationQueue>>;
  try { queue = await moderationQueue((await boardBindings()).JOB_BOARD); }
  catch { return <p role="alert" className="rounded-2xl bg-surface p-6">The custom space queue is unavailable. Check the job-board binding and migrations 0012–0014.</p>; }
  return <div className="space-y-8">
    <div><h3 className="text-3xl">Custom spaces</h3><p className="text-warm-gray-600">Spaces with open reports, hidden automatically after reports, or edited by their creator since being hidden. Oldest first.</p></div>
    {queue.length === 0 && <p className="rounded-2xl border border-warm-gray-200 bg-surface p-6 text-warm-gray-700">Nothing to review.</p>}
    {queue.map(item => <article key={item.userId} className="space-y-4 rounded-[28px] border border-warm-gray-200 bg-surface p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h4 className="text-2xl">{item.name}</h4>
        <div className="flex flex-wrap gap-3 text-sm">
          <a href={`/creator-profile/${item.shareId}`} target="_blank" rel="noopener" className="underline">Shared profile</a>
          {item.publicSlug && <a href={`/ugc-creators/${item.publicSlug}`} target="_blank" rel="noopener" className="underline">Public page</a>}
          <a href={`/dashboard/admin/users/${encodeURIComponent(item.userId)}`} className="underline">Account</a>
        </div>
      </div>
      <p className="flex flex-wrap gap-2 text-xs font-semibold">
        <span className={`rounded-full px-3 py-1 ${item.moderation === "hidden" ? "bg-[#FFF6F8] text-[#B0213F]" : "bg-[#EFFAF4] text-[#1F5A3D]"}`}>{item.moderation === "hidden" ? "Hidden" : "Shown"}</span>
        {!item.enabled && <span className="rounded-full bg-warm-gray-100 px-3 py-1 text-warm-gray-700">Switched off by creator</span>}
        {item.reviewRequestedAt && <span className="rounded-full bg-butter-soft px-3 py-1 text-amber-deep">Creator edited it {when(item.reviewRequestedAt)}: review requested</span>}
      </p>
      {item.note && <p className="rounded-2xl bg-warm-gray-50 px-4 py-3 text-sm text-warm-gray-800"><strong>Note to creator:</strong> {item.note}</p>}
      {item.reports.length > 0 && <div><p className="mb-2 font-semibold">{item.reports.length} open report{item.reports.length === 1 ? "" : "s"}</p>
        <ul className="space-y-2">{item.reports.map(report => <li key={report.id} className="rounded-2xl border border-warm-gray-200 px-4 py-3 text-sm">
          <p className="font-semibold text-warm-gray-900">{REPORT_REASONS[report.reason]}</p>
          {report.details && <p className="mt-1 whitespace-pre-wrap text-warm-gray-800">{report.details}</p>}
          <p className="mt-1 text-xs text-warm-gray-600">{when(report.createdAt)} · {report.signedIn ? "signed-in reporter" : "anonymous reporter"} · from {report.page.split(":")[0]} page</p>
        </li>)}</ul></div>}
      <div className="rounded-[24px] bg-warm-gray-100 p-3">{item.html.trim()
        ? <CustomSpaceFrame title={`${item.name}’s space, for review`} html={item.html} css={item.css} videos={item.videos} />
        : <p className="p-4 text-sm text-warm-gray-700">The creator deleted this space. It stays hidden if they make a new one.</p>}</div>
      <details><summary className="cursor-pointer text-sm font-medium">View code</summary>
        <pre className="mt-2 max-h-80 overflow-auto rounded-2xl bg-[#1A1614] p-4 text-xs text-[#FFE8E3]">{item.html}{"\n\n/* CSS */\n"}{item.css}</pre></details>
      <SpaceModerationActions userId={item.userId} hidden={item.moderation === "hidden"} />
    </article>)}
  </div>;
}
