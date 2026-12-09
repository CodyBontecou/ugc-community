import { redirect } from "next/navigation";
import { boardAdmin, boardBindings } from "@/lib/job-board/access";
import { inviteActivity } from "@/lib/job-board/invites";
import { SPAM_THRESHOLD } from "@/lib/job-board/invite-review";
import { InviteBlockButton } from "@/components/job-board/invite-block-button";
export const dynamic = "force-dynamic";

const when = (iso: string) => iso.slice(0, 16).replace("T", " ") + " UTC";

/** Invites to apply per listing, with Jev's spam check. Nothing is blocked automatically: stopping a brand is here. */
export default async function InvitesAdminPage() {
  if (!await boardAdmin()) redirect("/sign-in");
  let rows: Awaited<ReturnType<typeof inviteActivity>>;
  try { rows = await inviteActivity((await boardBindings()).JOB_BOARD); }
  catch { return <p role="alert" className="rounded-2xl bg-surface p-6">Invites are unavailable. Check that migration 0034 is applied.</p>; }
  return <div className="space-y-6">
    <div><h3 className="text-3xl">Invites to apply</h3>
      <p className="text-warm-gray-600">Listings that invited creators. Jev checks each listing after 3 invites and again as more go out or one is reported. A flag at {Math.round(SPAM_THRESHOLD * 100)}% emails the admins once; it never blocks anything.</p></div>
    {rows.length === 0 && <p className="rounded-2xl border border-warm-gray-200 bg-surface p-6 text-warm-gray-700">No invites yet.</p>}
    {rows.map(row => <article key={row.jobId} className={`space-y-3 rounded-[12px] border bg-surface p-5 ${row.flagged ? "border-[#F5C2C4]" : "border-warm-gray-200"}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h4 className="text-xl"><a href={`/jobs/${encodeURIComponent(row.jobId)}`} className="underline underline-offset-4">{row.title}</a> <span className="text-warm-gray-600">· {row.company}</span></h4>
        <span className="text-xs text-warm-gray-600">Last invite {when(row.lastInviteAt)}</span>
      </div>
      <p className="flex flex-wrap gap-2 text-xs font-semibold">
        {row.flagged && <span className="rounded-full bg-[#FFF6F8] px-3 py-1 text-[#B0213F]">Flagged by Jev</span>}
        {row.blocked && <span className="rounded-full bg-warm-gray-100 px-3 py-1 text-warm-gray-700">Brand stopped from inviting</span>}
        <span className="rounded-full bg-warm-gray-100 px-3 py-1">Spam {row.spamScore === null ? (row.reviewError ? "check failed" : "not checked yet") : `${Math.round(row.spamScore * 100)}%`}</span>
      </p>
      <p className="font-mono text-sm text-warm-gray-700">{row.invites} {row.invites === 1 ? "invite" : "invites"} · {row.sent} sent · {row.queued} waiting · {row.applied} applied · {row.reported} reported</p>
      <div className="flex flex-wrap items-center gap-3">
        <InviteBlockButton userId={row.brandUserId} blocked={row.blocked} />
        <a href={`/dashboard/admin/users/${encodeURIComponent(row.brandUserId)}`} className="text-sm underline">Brand account</a>
      </div>
    </article>)}
  </div>;
}
