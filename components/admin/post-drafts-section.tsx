import type { D1Database } from "@/cloudflare-env";
import { draftFunnel, WON_BACK_DAYS } from "@/lib/job-board/post-drafts";

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC" }) + " UTC";

/** Job listings brands started but didn't post, and whether the one-day reminder brings them back (lib/job-board/post-drafts.ts). */
export async function PostDraftsSection({ db }: { db: D1Database }) {
  let funnel;
  try { funnel = await draftFunnel(db); }
  catch { return <p role="alert" className="rounded-2xl bg-surface p-6">Job drafts are unavailable. Check migration 0036.</p>; }
  const stats: [string, number, string][] = [
    ["Drafts started", funnel.started, "Signed-in brands who typed a listing"],
    ["Posted without a reminder", funnel.postedWithoutReminder, "Finished on their own"],
    ["Reminders sent", funnel.reminded, "One email, a day after the last edit"],
    ["Won back", funnel.wonBack, `Posted within ${WON_BACK_DAYS} days of the reminder`],
  ];
  return <section className="space-y-3">
    <div><h4 className="text-2xl">Unfinished job listings</h4><p className="text-sm text-warm-gray-600">Brands who started a listing and didn’t post it get one “finish your listing” email a day after their last edit. Replies go to the clarification inbox.{funnel.waiting > 0 && ` ${funnel.waiting} reminded ${funnel.waiting === 1 ? "draft is" : "drafts are"} still inside the ${WON_BACK_DAYS}-day window.`}</p></div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{stats.map(([name, value, hint]) => <article key={name} className="rounded-[12px] border border-warm-gray-200 bg-surface p-4">
      <p className="text-sm text-warm-gray-600">{name}</p><p className="font-mono text-2xl text-warm-gray-900">{value}</p><p className="text-xs text-warm-gray-600">{hint}</p>
    </article>)}</div>
    {funnel.open.length === 0 ? <p className="text-sm text-warm-gray-600">No open drafts.</p>
      : <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-warm-gray-600"><tr><th className="py-2 font-medium">Brand</th><th className="font-medium">Listing</th><th className="font-medium">Account</th><th className="font-medium">Last edit</th><th className="font-medium">Reminder</th></tr></thead>
        <tbody className="divide-y divide-warm-gray-200">{funnel.open.map(row => <tr key={row.userId}>
          <td className="py-2">{row.company || "—"}</td><td>{row.title || "—"}</td>
          <td><a href={`/dashboard/admin/users/${encodeURIComponent(row.userId)}`} className="[overflow-wrap:anywhere] underline underline-offset-4">{row.email}</a></td>
          <td className="whitespace-nowrap font-mono text-xs">{when(row.updatedAt)}</td><td className="whitespace-nowrap font-mono text-xs">{row.remindedAt ? when(row.remindedAt) : "not yet"}</td>
        </tr>)}</tbody></table></div>}
  </section>;
}
