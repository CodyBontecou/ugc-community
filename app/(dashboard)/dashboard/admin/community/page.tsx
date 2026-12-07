import { redirect } from "next/navigation";
import { boardAdmin, boardBindings } from "@/lib/job-board/access";
import { communityQueue } from "@/lib/job-board/community-reports";
import type { CommunitySubject } from "@/lib/job-board/community-reports-shared";
import { CommunityModerationActions } from "@/components/community/community-moderation-actions";
export const dynamic = "force-dynamic";

const when = (time: number) => new Date(time).toISOString().slice(0, 16).replace("T", " ") + " UTC";
const KIND: Record<CommunitySubject, string> = { portfolio_item: "Video", testimonial: "Testimonial", collab_request: "Confirmation request", profile_images: "Profile images" };
const TABS = [["all", "All"], ["portfolio_item", "Videos"], ["testimonial", "Testimonials"], ["collab_request", "Confirmations"], ["profile_images", "Profile images"]] as const;

/** Open reports on portfolio videos, testimonials, confirmation requests and profile images (design "Reports and the admin queue"). */
export default async function CommunityReportsPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  if (!await boardAdmin()) redirect("/sign-in");
  const type = (await searchParams).type;
  let queue: Awaited<ReturnType<typeof communityQueue>>;
  try { queue = await communityQueue((await boardBindings()).JOB_BOARD); }
  catch { return <p role="alert" className="rounded-2xl bg-surface p-6">The community reports queue is unavailable. Check that migration 0022 has run.</p>; }
  const shown = type && type !== "all" ? queue.filter(entry => entry.subjectType === type) : queue;
  return <div className="space-y-6">
    <div><h3 className="text-3xl">Community reports <span className="font-mono text-xl text-warm-gray-500">{queue.length}</span></h3>
      <p className="text-warm-gray-600">Reported portfolio videos, testimonials, confirmation requests and profile images, oldest first. Custom spaces have <a href="/dashboard/admin/spaces" className="underline underline-offset-4">their own queue</a>.</p></div>
    <nav aria-label="Report type" className="flex flex-wrap gap-1.5">{TABS.map(([value, label]) => <a key={value} href={value === "all" ? "/dashboard/admin/community" : `/dashboard/admin/community?type=${value}`}
      aria-current={(type ?? "all") === value ? "page" : undefined} className="inline-flex h-9 items-center rounded-full border border-field-line px-3.5 text-sm aria-[current=page]:border-ink aria-[current=page]:bg-ink aria-[current=page]:text-on-ink">{label}</a>)}</nav>
    {shown.length === 0 && <p className="rounded-[12px] border border-field-line bg-surface p-6 text-warm-gray-700">Nothing to review.</p>}
    {shown.map(entry => <article key={`${entry.subjectType}:${entry.subjectId}`} className="grid gap-5 rounded-[12px] border border-field-line bg-surface p-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
        <p className="text-xs font-semibold uppercase tracking-wide text-warm-gray-500">{KIND[entry.subjectType]} · first reported {when(entry.firstReportAt)}</p>
        <h4 className="text-xl">{entry.title}</h4>
        <p className="text-sm text-warm-gray-600">{entry.ownerName} · {entry.detail}{entry.link && <> · <a href={entry.link} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">open</a></>}
          {" · "}<a href={`/dashboard/admin/users/${encodeURIComponent(entry.ownerUserId)}`} className="underline underline-offset-4">account</a></p>
        {entry.images && <div className="flex flex-wrap items-end gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- Admin preview from R2. */}
          {entry.images.photo && <figure><img src={entry.images.photo} alt={`${entry.ownerName}’s profile photo`} className="size-24 !h-24 rounded-full border border-field-line object-cover" /><figcaption className="mt-1 text-xs text-warm-gray-600">Photo{entry.images.photoHidden ? " · hidden" : ""}</figcaption></figure>}
          {/* eslint-disable-next-line @next/next/no-img-element -- Admin preview from R2. */}
          {entry.images.header && <figure><img src={entry.images.header} alt={`${entry.ownerName}’s header image`} className="!h-24 w-72 rounded-[8px] border border-field-line object-cover" /><figcaption className="mt-1 text-xs text-warm-gray-600">Header{entry.images.headerHidden ? " · hidden" : ""}</figcaption></figure>}
        </div>}
        <ul className="space-y-2">{entry.reports.map(report => <li key={report.id} className="rounded-[8px] border border-field-line px-3.5 py-2.5 text-sm">
          <p className="font-semibold text-warm-gray-900">{report.reasonLabel}</p>
          {report.details && <p className="mt-1 whitespace-pre-wrap text-warm-gray-800">{report.details}</p>}
          <p className="mt-1 text-xs text-warm-gray-600">{when(report.createdAt)} · {report.signedIn ? "signed-in reporter" : "anonymous reporter"}</p>
        </li>)}</ul>
      </div>
      <CommunityModerationActions subjectType={entry.subjectType} subjectId={entry.subjectId} />
    </article>)}
    <p className="text-xs text-warm-gray-600">Hide video: off every page, the creator sees “Hidden by moderation”. Revoke confirmation: the job stops counting as verified and the creator sees “Removed by ugc.community”. Remove text only: keeps the confirmation, drops the testimonial. Hide photo / header: the profile falls back to initials or the default cover until the creator uploads another. Every action is logged with your email; every action but Keep emails the creator.</p>
  </div>;
}
