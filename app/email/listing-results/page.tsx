import type { Metadata } from "next";
import { boardBindings } from "@/lib/job-board/access";
import { resultsEmailFor } from "@/lib/job-board/results-email";
import { EmailPage, card, primary, secondary } from "@/components/email/email-page";

export const metadata: Metadata = { title: "Listing results emails — ugc.community", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

/**
 * The footer link in the day-3 results email. Opening it changes nothing (mail scanners open every link): the button
 * posts to /api/job-board/results-email. No sign-in: the signed token in the link is the permission.
 */
export default async function ListingResultsEmailPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const found = await resultsEmailFor((await boardBindings()).JOB_BOARD, process.env.BETTER_AUTH_SECRET || "", params.token).catch(() => null);
  if (!found || params.invalid) return <EmailPage><section className={card}>
    <h1 className="mb-2 text-[28px] tracking-[-0.03em]">This link doesn’t work</h1>
    <p className="text-[15px] text-warm-gray-600">It may have been copied only in part. Use the link at the bottom of one of our listing results emails.</p>
  </section></EmailPage>;
  const hidden = <input type="hidden" name="token" value={params.token} />;
  const address = <span className="[overflow-wrap:anywhere] font-mono text-sm">{found.email}</span>;
  if (params.error) return <EmailPage><section className={card} role="alert">
    <h1 className="mb-2 text-[28px] tracking-[-0.03em]">That didn’t save</h1>
    <p className="mb-6 text-[15px] text-warm-gray-600">Try again in a moment.</p>
    <form method="post" action="/api/job-board/results-email">{hidden}<button type="submit" className={secondary}>Turn them off</button></form>
  </section></EmailPage>;
  if (found.optedOut) return <EmailPage><section className={card}>
    <h1 role="status" className="mb-2 text-[28px] tracking-[-0.03em]">Results emails are off</h1>
    <p className="mb-6 text-[15px] text-warm-gray-600">{address} won’t get a results email for new listings. Your listing analytics are still in your dashboard, and review emails about your listings still arrive.</p>
    <div className="flex flex-wrap gap-2">
      <a href="/dashboard/postings" className={secondary}>Your postings</a>
      <form method="post" action="/api/job-board/results-email">{hidden}<input type="hidden" name="action" value="on" /><button type="submit" className={secondary}>Turn them back on</button></form>
    </div>
  </section></EmailPage>;
  return <EmailPage><section className={card}>
    {params.on && <p role="status" className="mb-4 text-sm text-warm-gray-700">Results emails are back on.</p>}
    <h1 className="mb-2 text-[28px] tracking-[-0.03em]">Stop listing results emails?</h1>
    <p className="mb-6 text-[15px] text-warm-gray-600">We send {address} one email three days after each listing goes live, with its views, apply clicks and applications.</p>
    <form method="post" action="/api/job-board/results-email">{hidden}<button type="submit" className={primary}>Turn them off</button></form>
  </section></EmailPage>;
}
