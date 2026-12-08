import type { Metadata } from "next";
import { boardBindings } from "@/lib/job-board/access";
import { nudgeAccountFor } from "@/lib/job-board/creator-nudges";
import { EmailPage, card, primary, secondary } from "@/components/email/email-page";

export const metadata: Metadata = { title: "Creator tip emails — ugc.community", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

/**
 * The footer link in the creator tip emails. Opening it changes nothing (mail scanners open every link): the button
 * posts to /api/job-board/creator-nudges. No sign-in: the signed token in the link is the permission.
 */
export default async function CreatorTipsEmailPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const found = await nudgeAccountFor((await boardBindings()).JOB_BOARD, process.env.BETTER_AUTH_SECRET || "", params.token).catch(() => null);
  if (!found || params.invalid) return <EmailPage><section className={card}>
    <h1 className="mb-2 text-[28px] tracking-[-0.03em]">This link doesn’t work</h1>
    <p className="text-[15px] text-warm-gray-600">It may have been copied only in part. Use the link at the bottom of one of our creator tip emails.</p>
  </section></EmailPage>;
  const hidden = <input type="hidden" name="token" value={params.token} />;
  const address = <span className="[overflow-wrap:anywhere] font-mono text-sm">{found.email}</span>;
  if (params.error) return <EmailPage><section className={card} role="alert">
    <h1 className="mb-2 text-[28px] tracking-[-0.03em]">That didn’t save</h1>
    <p className="mb-6 text-[15px] text-warm-gray-600">Try again in a moment.</p>
    <form method="post" action="/api/job-board/creator-nudges">{hidden}<button type="submit" className={secondary}>Turn them off</button></form>
  </section></EmailPage>;
  if (found.optedOut) return <EmailPage><section className={card}>
    <h1 role="status" className="mb-2 text-[28px] tracking-[-0.03em]">Creator tips are off</h1>
    <p className="mb-6 text-[15px] text-warm-gray-600">{address} won’t get tips about setting up your creator profile. Emails about your applications and sign-in still arrive.</p>
    <div className="flex flex-wrap gap-2">
      <a href="/apply-profile" className={secondary}>Your creator profile</a>
      <form method="post" action="/api/job-board/creator-nudges">{hidden}<input type="hidden" name="action" value="on" /><button type="submit" className={secondary}>Turn them back on</button></form>
    </div>
  </section></EmailPage>;
  return <EmailPage><section className={card}>
    {params.on && <p role="status" className="mb-4 text-sm text-warm-gray-700">Creator tips are back on.</p>}
    <h1 className="mb-2 text-[28px] tracking-[-0.03em]">Stop creator tip emails?</h1>
    <p className="mb-6 text-[15px] text-warm-gray-600">We send {address} at most two tips, once each: one to create your creator profile, and one to add your photo and videos to it.</p>
    <form method="post" action="/api/job-board/creator-nudges">{hidden}<button type="submit" className={primary}>Turn them off</button></form>
  </section></EmailPage>;
}
