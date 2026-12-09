import type { Metadata } from "next";
import { boardBindings } from "@/lib/job-board/access";
import { inviteFor, INVITE_REPORT_REASONS } from "@/lib/job-board/invites";
import { EmailPage, card, primary, secondary } from "@/components/email/email-page";

export const metadata: Metadata = { title: "Invites — ugc.community", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

/**
 * The footer link in an invite-to-apply email: turn invites off or back on, or report this invite. Opening it changes
 * nothing (mail scanners open every link): the buttons post to /api/job-board/invites/settings. The signed token is
 * the permission, so no sign-in.
 */
export default async function InvitesEmailPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const found = await inviteFor((await boardBindings()).JOB_BOARD, process.env.BETTER_AUTH_SECRET || "", params.token).catch(() => null);
  if (!found || params.invalid) return <EmailPage><section className={card}>
    <h1 className="mb-2 text-[28px] tracking-[-0.03em]">This link doesn’t work</h1>
    <p className="text-[15px] text-warm-gray-600">It may have been copied only in part. Use the link at the bottom of an invite email, or change invites on your <a href="/apply-profile" className="underline">profile</a>.</p>
  </section></EmailPage>;
  const action = "/api/job-board/invites/settings";
  const hidden = <input type="hidden" name="token" value={params.token} />;
  const toggle = found.invitesOff
    ? <form method="post" action={action}>{hidden}<input type="hidden" name="action" value="on" /><button type="submit" className={secondary}>Turn invites back on</button></form>
    : <form method="post" action={action}>{hidden}<input type="hidden" name="action" value="off" /><button type="submit" className={primary}>Turn off invites</button></form>;
  return <EmailPage><div className="space-y-4">
    {params.error && <p role="alert" className="rounded-[8px] border border-error-line/40 bg-error-soft px-4 py-3 text-sm text-error">That didn’t save. Try again in a moment.</p>}
    <section className={card}>
      {params.on && <p role="status" className="mb-4 text-sm text-warm-gray-700">Invites are back on.</p>}
      <h1 role={params.off ? "status" : undefined} className="mb-2 text-[28px] tracking-[-0.03em]">{found.invitesOff ? "Invites are off" : "Invites to apply"}</h1>
      <p className="mb-6 text-[15px] text-warm-gray-600">{found.invitesOff
        ? "Brands can’t invite you to their jobs, and invites already waiting won’t be sent. Your profile stays listed in the directory, and you can still apply to any job."
        : "Brands with a live listing can invite you to apply. Each one is a single email from us, you get at most 3 a week, and brands never see your email address."}</p>
      {toggle}
    </section>
    <section className={card}>
      <h2 className="mb-2 text-[20px] tracking-[-0.02em]">Report this invite</h2>
      <p className="mb-4 text-[15px] text-warm-gray-600">From {found.company}, for “{found.title}”. We review every report. The brand isn’t told who reported it.</p>
      {found.reported || params.reported ? <p role="status" className="text-sm text-warm-gray-700">Thanks, we got your report.</p>
        : <form method="post" action={action} className="space-y-3">{hidden}<input type="hidden" name="action" value="report" />
          <fieldset className="space-y-2"><legend className="sr-only">Reason</legend>
            {Object.entries(INVITE_REPORT_REASONS).map(([value, label], index) => <label key={value} className="flex items-center gap-3 text-[15px]">
              <input type="radio" name="reason" value={value} defaultChecked={index === 0} className="size-[18px] accent-ink" />{label}</label>)}
          </fieldset>
          <button type="submit" className={secondary}>Report</button>
        </form>}
    </section>
  </div></EmailPage>;
}
