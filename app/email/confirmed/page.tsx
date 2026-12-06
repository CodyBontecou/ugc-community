import type { Metadata } from "next";
import { EmailPage, DoneIcon, card, primary, secondary } from "@/components/email/email-page";
import { EmailSignup } from "@/components/email/email-signup";

export const metadata: Metadata = { title: "You’re on the list — ugc.community", robots: { index: false, follow: false } };

/** Where the confirmation link lands (/api/email/confirm redirects here). */
export default async function ConfirmedPage({ searchParams }: { searchParams: Promise<{ list?: string; state?: string }> }) {
  const { list, state } = await searchParams;
  if (state === "expired") return <EmailPage>
    <h1 className="mb-2 text-[32px] tracking-[-0.035em]">This link has expired</h1>
    <p className="mb-6 text-[15px] text-warm-gray-600">Confirmation links work for 7 days, and only the newest one works. Enter your email again and we’ll send a fresh link.</p>
    <EmailSignup source="feed" variant="card" />
  </EmailPage>;
  const brands = list === "creators";
  return <EmailPage><section className={card}>
    <DoneIcon />
    <h1 role="status" className="mb-2 text-[28px] tracking-[-0.03em]">You’re on the list</h1>
    <p className="mb-6 text-[15px] text-warm-gray-600">{brands ? "We’ll email you the list of available creators once it starts." : "Your first email arrives Monday morning. Make a quick-apply profile now, so you can apply straight from it."}</p>
    <div className="flex flex-wrap gap-2">{brands ? <a href="/ugc-creators" className={primary}>Browse Creators</a> : <><a href="/apply-profile" className={primary}>Make a Quick-Apply Profile</a><a href="/jobs" className={secondary}>Browse Open Jobs</a></>}</div>
  </section></EmailPage>;
}
