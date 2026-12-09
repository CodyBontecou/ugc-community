import type { Metadata } from "next";
import { boardBindings } from "@/lib/job-board/access";
import { reminderAccountFor } from "@/lib/job-board/post-drafts";
import { EmailPage, card, primary, secondary } from "@/components/email/email-page";

export const metadata: Metadata = { title: "Listing reminders — ugc.community", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

/**
 * The footer link in the "finish your listing" email. Opening it changes nothing (mail scanners open every link): the
 * button posts to /api/job-board/post-drafts/reminders. No sign-in: the signed token in the link is the permission.
 */
export default async function ListingRemindersEmailPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const found = await reminderAccountFor((await boardBindings()).JOB_BOARD, process.env.BETTER_AUTH_SECRET || "", params.token).catch(() => null);
  if (!found || params.invalid) return <EmailPage><section className={card}>
    <h1 className="mb-2 text-[28px] tracking-[-0.03em]">This link doesn’t work</h1>
    <p className="text-[15px] text-warm-gray-600">It may have been copied only in part. Use the link at the bottom of the reminder email.</p>
  </section></EmailPage>;
  const hidden = <input type="hidden" name="token" value={params.token} />;
  const address = <span className="[overflow-wrap:anywhere] font-mono text-sm">{found.email}</span>;
  const action = "/api/job-board/post-drafts/reminders";
  if (params.error) return <EmailPage><section className={card} role="alert">
    <h1 className="mb-2 text-[28px] tracking-[-0.03em]">That didn’t save</h1>
    <p className="mb-6 text-[15px] text-warm-gray-600">Try again in a moment.</p>
    <form method="post" action={action}>{hidden}<button type="submit" className={secondary}>Turn them off</button></form>
  </section></EmailPage>;
  if (found.optedOut) return <EmailPage><section className={card}>
    <h1 role="status" className="mb-2 text-[28px] tracking-[-0.03em]">Listing reminders are off</h1>
    <p className="mb-6 text-[15px] text-warm-gray-600">{address} won’t get reminders about job listings you started but didn’t post. Your draft is still saved, and emails about your listings and sign-in still arrive.</p>
    <div className="flex flex-wrap gap-2">
      <a href="/post-job" className={secondary}>Open your draft</a>
      <form method="post" action={action}>{hidden}<input type="hidden" name="action" value="on" /><button type="submit" className={secondary}>Turn them back on</button></form>
    </div>
  </section></EmailPage>;
  return <EmailPage><section className={card}>
    {params.on && <p role="status" className="mb-4 text-sm text-warm-gray-700">Listing reminders are back on.</p>}
    <h1 className="mb-2 text-[28px] tracking-[-0.03em]">Stop listing reminders?</h1>
    <p className="mb-6 text-[15px] text-warm-gray-600">When {address} starts a job listing and doesn’t post it, we send one reminder a day later. That’s the only email this turns off.</p>
    <form method="post" action={action}>{hidden}<button type="submit" className={primary}>Turn them off</button></form>
  </section></EmailPage>;
}
