import type { Metadata } from "next";
import { boardBindings } from "@/lib/job-board/access";
import { isConfirmed, readLinkToken } from "@/lib/job-board/listing-emails";
import { DoneIcon, EmailPage, card, primary } from "@/components/email/email-page";

export const metadata: Metadata = { title: "Confirm your address — ugc.community", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

/** The link in the "confirm this address" email. Opening it changes nothing (mail scanners open every link): the button does. */
export default async function ConfirmListingEmailPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const found = await readLinkToken(process.env.BETTER_AUTH_SECRET || "", params.token).catch(() => null);
  if (!found || params.invalid) return <EmailPage><section className={card}>
    <h1 className="mb-2 text-[28px] tracking-[-0.03em]">This link doesn’t work</h1>
    <p className="text-[15px] text-warm-gray-600">It may have been copied only in part. Open the button in our email again, or ask for a new email on the job form.</p>
  </section></EmailPage>;
  const address = <span className="[overflow-wrap:anywhere] font-mono text-sm">{found.email}</span>;
  if (await boardBindings().then(({ JOB_BOARD }) => isConfirmed(JOB_BOARD, found.userId, found.email)).catch(() => false)) return <EmailPage><section className={card}>
    <DoneIcon />
    <h1 role="status" className="mb-2 text-[28px] tracking-[-0.03em]">Address confirmed</h1>
    <p className="text-[15px] text-warm-gray-600">{address} can receive applications and listing updates. There’s nothing else to do here.</p>
  </section></EmailPage>;
  return <EmailPage><section className={card}>
    {params.error && <p role="alert" className="mb-4 text-sm text-error">That didn’t save. Try again in a moment.</p>}
    <h1 className="mb-2 text-[28px] tracking-[-0.03em]">Use this address for a job listing?</h1>
    <p className="mb-6 text-[15px] text-warm-gray-600">Creators’ applications and updates about the listing will go to {address}.</p>
    <form method="post" action="/api/job-board/listing-emails/link"><input type="hidden" name="token" value={params.token} /><button type="submit" className={primary}>Confirm this address</button></form>
  </section></EmailPage>;
}
