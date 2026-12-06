import type { Metadata } from "next";
import { EmailPage, card, primary, secondary, DoneIcon } from "@/components/email/email-page";
import { boardBindings } from "@/lib/job-board/access";
import { OUTCOME_LABELS, OUTCOMES, reportForToken, type Outcome } from "@/lib/job-board/listing-reports";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your listing — ugc.community", robots: { index: false, follow: false } };

// Links in listing report emails land here. Nothing is recorded until a button is pressed: mail scanners open links.
function Action({ token, action, children, main }: { token: string; action: Outcome | "stop"; children: React.ReactNode; main?: boolean }) {
  return <form method="post" action="/api/job-board/listing-report" className="inline">
    <input type="hidden" name="token" value={token} /><input type="hidden" name="action" value={action} />
    <button className={main ? primary : secondary}>{children}</button>
  </form>;
}

export default async function ListingReportPage({ searchParams }: { searchParams: Promise<{ token?: string; answer?: string; done?: string }> }) {
  const { token, answer, done } = await searchParams;
  let report: Awaited<ReturnType<typeof reportForToken>> = null;
  if (token) {
    try { report = await reportForToken((await boardBindings()).JOB_BOARD, process.env.BETTER_AUTH_SECRET || "", token); } catch { /* shown as an invalid link */ }
  }
  if (!token || !report) return <EmailPage><section className={card}>
    <h1 className="mb-2 text-[28px] tracking-[-0.03em]">This link doesn’t work</h1>
    <p className="mb-6 text-[15px] text-warm-gray-600">It may be incomplete. Open the latest email we sent about your listing and use its link, or see your listings in the dashboard.</p>
    <a href="/dashboard/postings" className={secondary}>Your Listings</a>
  </section></EmailPage>;

  const listing = <p className="mb-6 text-sm text-warm-gray-600"><span className="[overflow-wrap:anywhere]">{report.title}</span> at {report.company}</p>;
  if (answer === "stop" || done === "stop") return <EmailPage><section className={card}>
    {done === "stop" && <DoneIcon />}
    <h1 className="mb-1 text-[28px] tracking-[-0.03em]">{done === "stop" || report.stopped ? "Listing emails are off" : "Stop listing emails?"}</h1>
    {listing}
    <p className="mb-6 text-[15px] text-warm-gray-700">{done === "stop" || report.stopped ? "We won’t send stats or follow-up questions about any of your listings. Your stats stay in the dashboard." : "We send two emails per listing: stats after a week, and one question after two weeks. This stops both, for all your listings."}</p>
    {done === "stop" || report.stopped ? <a href="/dashboard/postings" className={secondary}>See Your Stats</a> : <Action token={token} action="stop" main>Stop These Emails</Action>}
  </section></EmailPage>;

  const chosen = (done && OUTCOMES.includes(done as Outcome) ? done : report.outcome) as Outcome | null;
  const suggested = OUTCOMES.includes(answer as Outcome) ? answer as Outcome : null;
  return <EmailPage><section className={card}>
    {done && <DoneIcon />}
    <h1 className="mb-1 text-[28px] tracking-[-0.03em]">{done ? "Thanks, that helps" : "Did you hire anyone through ugc.community?"}</h1>
    {listing}
    {chosen && <p role="status" className="mb-6 rounded-[8px] bg-success-soft px-3 py-2 text-sm text-success">Your answer: {OUTCOME_LABELS[chosen]}. You can change it below.</p>}
    <div className="flex flex-wrap gap-2">{OUTCOMES.map(outcome => <Action key={outcome} token={token} action={outcome} main={outcome === (suggested ?? chosen) && !done}>{OUTCOME_LABELS[outcome]}</Action>)}</div>
    <p className="mt-8 flex flex-wrap gap-4 text-sm"><a href="/dashboard/postings" className="underline underline-offset-4">See your stats</a><a href="/post-job" className="underline underline-offset-4">Post another job</a><a href={`/listing-report?token=${encodeURIComponent(token)}&answer=stop`} className="underline underline-offset-4">Stop these emails</a></p>
  </section></EmailPage>;
}
