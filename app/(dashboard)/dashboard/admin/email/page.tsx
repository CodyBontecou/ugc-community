import { redirect } from "next/navigation";
import { boardAdmin, boardBindings } from "@/lib/job-board/access";
import { editionContent, MIN_DIGEST_CREATORS, MIN_DIGEST_JOBS, upcomingEdition } from "@/lib/email-list/digest";
import { spotlightCandidates, upcomingSpotlights } from "@/lib/email-list/spotlights";
import { SpotlightEditor } from "@/components/admin/spotlight-editor";
import { PostDraftsSection } from "@/components/admin/post-drafts-section";
import { EMAIL_VISITS_SINCE, emailVisits } from "@/lib/analytics/email-visits";
import { editionWeeks, LIST_AUDIENCE, upcomingChangelogEdition } from "@/lib/changelog";
export const dynamic = "force-dynamic";

const LISTS = [
  { list: "jobs", name: "Monday jobs", who: "Creators", unit: "new or featured jobs", min: MIN_DIGEST_JOBS },
  { list: "creators", name: "Creators open to work", who: "Brands", unit: "creators with open days", min: MIN_DIGEST_CREATORS },
] as const;
const monthLabel = (month: string) => new Date(`${month}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const day = (edition: string) => new Date(`${edition}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });

/** The Monday emails and the monthly changelog: who's subscribed, what the next edition holds, previews, past sends, and the creator spotlight. */
export default async function AdminEmailPage() {
  if (!await boardAdmin()) redirect("/sign-in");
  const db = (await boardBindings()).JOB_BOARD, now = new Date(), next = upcomingEdition(now), changelog = upcomingChangelogEdition(now);
  const at = now < next.start ? next.start : now;
  const mondays = Array.from({ length: 8 }, (_, i) => new Date(Date.parse(`${next.edition}T00:00:00Z`) + i * 7 * 86_400_000).toISOString().slice(0, 10));
  let data;
  try {
    const [counts, sends, jobs, creators, candidates, spotlights, visits] = await Promise.all([
      db.prepare("SELECT list, status, COUNT(*) AS n FROM email_subscribers GROUP BY list, status").all<{ list: string; status: string; n: number }>(),
      db.prepare(`SELECT s.list, e.edition, SUM(e.status='sent') AS sent, SUM(e.status='failed') AS failed, SUM(e.status='sending') AS sending, MIN(e.sent_at) AS first_sent
        FROM email_sends e JOIN email_subscribers s ON s.id=e.subscriber_id GROUP BY s.list, e.edition ORDER BY e.edition DESC LIMIT 12`).all<{ list: string; edition: string; sent: number; failed: number; sending: number; first_sent: string }>(),
      editionContent(db, "jobs", next.start, at), editionContent(db, "creators", next.start, at),
      spotlightCandidates(db), upcomingSpotlights(db, next.edition),
      emailVisits(db, new Date(now.getTime() - 30 * 86_400_000).toISOString(), now.toISOString()),
    ]);
    // A Monday edition's clicks: visits from its email in the 7 days after it went out. The changelog goes to both lists
    // under one campaign, so it is only in the table by email.
    const editions = await Promise.all(sends.results.map(async row => {
      if (row.edition.startsWith("changelog-") || row.first_sent < EMAIL_VISITS_SINCE) return { ...row, clicks: null };
      const week = await emailVisits(db, row.first_sent, new Date(Date.parse(row.first_sent) + 7 * 86_400_000).toISOString());
      const own = week.filter(visit => visit.email.startsWith(row.list === "jobs" ? "monday-jobs" : "monday-creators"));
      return { ...row, clicks: { people: own.reduce((sum, visit) => sum + visit.people, 0), noActivity: own.reduce((sum, visit) => sum + visit.noActivity, 0) } };
    }));
    data = { counts: counts.results, sends: editions, visits, content: { jobs, creators }, candidates, spotlights };
  } catch {
    return <p role="alert" className="rounded-2xl bg-surface p-6">The email lists are unavailable. Check the job-board binding and migrations 0018–0019.</p>;
  }
  const count = (list: string, status: string) => data.counts.find(row => row.list === list && row.status === status)?.n ?? 0;
  const postal = Boolean(process.env.EMAIL_POSTAL_ADDRESS?.trim());

  return <div className="space-y-10">
    <div>
      <h3 className="text-3xl">Monday emails</h3>
      <p className="text-warm-gray-600">Next edition: <span className="font-medium text-warm-gray-900">{day(next.edition)}</span>, sending from 14:00 UTC for 24 hours.</p>
      {!postal && <p role="alert" className="mt-3 rounded-md border border-[#F2B8C6] bg-[#FFF6F8] p-3 text-sm text-[#B0213F] dark:border-[#6B2A3A] dark:bg-[#2A1519] dark:text-[#FF9DB0]">EMAIL_POSTAL_ADDRESS isn’t set, so no Monday email will send. Bulk email needs a postal address (CAN-SPAM).</p>}
    </div>

    <section className="grid gap-4 md:grid-cols-2">
      {LISTS.map(item => {
        const content = data.content[item.list];
        return <article key={item.list} className="space-y-3 rounded-[12px] border border-warm-gray-200 bg-surface p-5">
          <div><p className="font-mono text-xs uppercase tracking-wide text-warm-gray-600">{item.who}</p><h4 className="text-xl">{item.name}</h4></div>
          <p className="text-sm text-warm-gray-700"><span className="font-mono text-warm-gray-900">{count(item.list, "subscribed")}</span> subscribed · <span className="font-mono">{count(item.list, "pending")}</span> waiting to confirm · <span className="font-mono">{count(item.list, "unsubscribed")}</span> unsubscribed</p>
          <p className={`text-sm font-medium ${content.ready ? "text-[#1F5A3D] dark:text-[#7FD4A4]" : "text-[#8A4B00] dark:text-[#F5B76B]"}`}>
            {content.ready ? `Will send with ${content.items} ${item.unit}.` : `Will be skipped: ${content.items} of ${item.min} ${item.unit} so far.`}
            {content.list === "jobs" && content.ready && <span className="font-normal text-warm-gray-700"> {content.spotlight ? `Spotlight: ${content.spotlight.name}.` : "No spotlight."}</span>}
          </p>
          <p className="flex gap-4 text-sm"><a href={`/api/admin/email/preview?list=${item.list}`} target="_blank" rel="noopener" className="underline underline-offset-4">Preview email</a><a href={`/api/admin/email/preview?list=${item.list}&format=text`} target="_blank" rel="noopener" className="underline underline-offset-4">Plain text</a></p>
        </article>;
      })}
    </section>

    <section className="space-y-3">
      <div><h4 className="text-2xl">Monthly changelog</h4><p className="text-sm text-warm-gray-600">The <a href="/changelog" className="underline underline-offset-4">changelog</a> entries from {monthLabel(changelog.month)}, sent to the same lists on {day(changelog.start.toISOString().slice(0, 10))} from 14:00 UTC: creators get the creator entries, brands the brand entries. Entries come from <code className="font-mono text-xs">content/changelog/</code>, drafted weekly from merged PRs.</p></div>
      <div className="grid gap-4 md:grid-cols-2">{LISTS.map(item => {
        const weeks = editionWeeks(changelog, LIST_AUDIENCE[item.list]), entries = weeks.reduce((sum, week) => sum + week[LIST_AUDIENCE[item.list]].length, 0);
        return <article key={item.list} className="space-y-2 rounded-[12px] border border-warm-gray-200 bg-surface p-5">
          <p className="font-mono text-xs uppercase tracking-wide text-warm-gray-600">{item.who}</p>
          <p className={`text-sm font-medium ${entries ? "text-[#1F5A3D] dark:text-[#7FD4A4]" : "text-[#8A4B00] dark:text-[#F5B76B]"}`}>{entries ? `Will send ${entries} ${entries === 1 ? "update" : "updates"} from ${weeks.length} ${weeks.length === 1 ? "week" : "weeks"}.` : "Will be skipped: no entries for this audience yet."}</p>
          {entries > 0 && <p className="flex gap-4 text-sm"><a href={`/api/admin/email/preview?kind=changelog&list=${item.list}`} target="_blank" rel="noopener" className="underline underline-offset-4">Preview email</a><a href={`/api/admin/email/preview?kind=changelog&list=${item.list}&format=text`} target="_blank" rel="noopener" className="underline underline-offset-4">Plain text</a></p>}
        </article>;
      })}</div>
    </section>

    <section className="space-y-3">
      <div><h4 className="text-2xl">Creator spotlight</h4><p className="text-sm text-warm-gray-600">One creator from the directory, at the end of a Monday jobs email. Their name, photo, niches and profile link, plus what you write here.</p></div>
      <SpotlightEditor mondays={mondays} candidates={data.candidates} saved={data.spotlights} />
    </section>

    <PostDraftsSection db={db} />

    <section className="space-y-3">
      <h4 className="text-2xl">Past sends</h4>
      {data.sends.length === 0 ? <p className="text-sm text-warm-gray-600">Nothing sent yet.</p>
        : <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead className="text-warm-gray-600"><tr><th className="py-2 font-medium">Edition</th><th className="font-medium">List</th><th className="font-medium">Sent</th><th className="font-medium">Failed</th><th className="font-medium">In progress</th><th className="font-medium">Visits by people</th><th className="font-medium">No activity</th></tr></thead>
          <tbody className="divide-y divide-warm-gray-200">{data.sends.map(row => <tr key={`${row.list}-${row.edition}`}><td className="py-2 font-mono">{row.edition}</td><td>{row.list === "jobs" ? "Monday jobs" : "Creators open to work"}{row.edition.startsWith("changelog-") ? " (changelog)" : ""}</td><td className="font-mono">{row.sent}</td><td className="font-mono">{row.failed}</td><td className="font-mono">{row.sending}</td><td className="font-mono">{row.clicks?.people ?? "–"}</td><td className="font-mono">{row.clicks?.noActivity ?? "–"}</td></tr>)}</tbody></table></div>}
    </section>

    <section className="space-y-3">
      <div><h4 className="text-2xl">Visits by email, last 30 days</h4><p className="text-sm text-warm-gray-600">Every email we send, by the link that was opened. “No activity” is mail scanners and tabs closed at once. Visitors with analytics off, and those in Europe who haven’t allowed it, aren’t counted. Recorded since December 26, 2026.</p></div>
      {data.visits.length === 0 ? <p className="text-sm text-warm-gray-600">No visits recorded yet.</p>
        : <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead className="text-warm-gray-600"><tr><th className="py-2 font-medium">Email</th><th className="font-medium">Visits by people</th><th className="font-medium">Clicked Apply</th><th className="font-medium">No activity</th></tr></thead>
          <tbody className="divide-y divide-warm-gray-200">{data.visits.map(row => <tr key={row.email}><td className="py-2 font-mono">{row.email}</td><td className="font-mono">{row.people}</td><td className="font-mono">{row.applied}</td><td className="font-mono">{row.noActivity}</td></tr>)}</tbody></table></div>}
    </section>
  </div>;
}
