import type { Metadata } from "next";
import { EmailPage, DoneIcon, card, secondary } from "@/components/email/email-page";
import { EmailSignup } from "@/components/email/email-signup";

export const metadata: Metadata = { title: "Check your inbox — ugc.community", robots: { index: false, follow: false } };

/** Where the sign-up form lands when it posts without scripts. */
export default async function CheckInboxPage({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  const { state } = await searchParams;
  if (state === "invalid" || state === "error" || state === "verify") return <EmailPage>
    <h1 className="mb-2 text-[32px] tracking-[-0.035em]">{state === "invalid" ? "That address didn’t look right" : state === "verify" ? "Turn on JavaScript to sign up" : "We couldn’t add you just now"}</h1>
    <p className="mb-6 text-[15px] text-warm-gray-600">{state === "invalid" ? "Enter a full email address, like name@example.com." : state === "verify" ? "We check that sign-ups come from a person, and that check needs JavaScript. Turn it on, or sign in, and try again." : "Try again in a moment."}</p>
    <EmailSignup source="feed" variant="card" />
  </EmailPage>;
  const on = state === "subscribed" || state === "already";
  return <EmailPage><section className={card}>
    <DoneIcon mail={!on} />
    <h1 role="status" className="mb-2 text-[28px] tracking-[-0.03em]">{state === "already" ? "You’re already getting Monday jobs" : on ? "You’re on the list" : "Check your inbox"}</h1>
    <p className="mb-6 text-[15px] text-warm-gray-600">{on ? "Your first email arrives Monday morning." : "If that address can get our emails, a confirmation link is on its way. Nothing is sent until you click it. Not there in a few minutes? Check your spam or promotions folder."}</p>
    <a href="/jobs" className={secondary}>Browse Open Jobs</a>
  </section></EmailPage>;
}
