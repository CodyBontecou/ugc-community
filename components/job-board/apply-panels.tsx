import { formatShortDate } from "@/lib/job-board/dates";
import type { ReactNode } from "react";
import { ArrowUpRight, Check, Clock, MailX } from "lucide-react";
import { AccountOptIn } from "@/components/email/account-opt-in";
import { ListMePrompt } from "@/components/community/list-me-prompt";

/** Shared look for the quick-apply page (redesign canvas: QuickApply, ApplyOutcomes, ApplyBlocked). */
export const applyCard = "rounded-[12px] border border-field-line bg-surface";
export const primaryButton = "primary-action inline-flex min-h-11 items-center justify-center gap-2 rounded-[8px] px-[18px] text-[15px] font-semibold disabled:opacity-45";
export const secondaryButton = "inline-flex min-h-11 items-center justify-center gap-2 rounded-[8px] border border-field-line bg-surface px-4 text-sm font-medium text-warm-gray-900 hover:border-field-line-strong hover:bg-tint";

export function shortDate(iso: string) {
  return formatShortDate(iso);
}

/** A card shown in place of the form: one heading, one sentence, the one step that unblocks it. */
export function ApplyNotice({ title, children, actions, tone = "plain", role }: { title: ReactNode; children: ReactNode; actions: ReactNode; tone?: "plain" | "invite"; role?: "status" | "alert" }) {
  return <section data-tone={tone} className={`${applyCard} p-6 sm:p-7`}>
    <h2 role={role} className="mb-2 font-[family-name:var(--font-body)] text-xl font-semibold tracking-[-0.02em] text-warm-gray-900">{title}</h2>
    <p className="mb-5 text-sm leading-relaxed text-warm-gray-600">{children}</p>
    <div className="flex flex-wrap gap-2">{actions}</div>
  </section>;
}

const icons = {
  sent: <span aria-hidden="true" className="mb-4 flex size-11 items-center justify-center rounded-full bg-success-soft text-success"><Check size={22} strokeWidth={2.4} /></span>,
  retry: <span aria-hidden="true" className="mb-4 flex size-11 items-center justify-center rounded-full bg-error-soft text-error"><MailX size={22} /></span>,
  uncertain: <span aria-hidden="true" className="mb-4 flex size-11 items-center justify-center rounded-full bg-butter-soft text-amber-deep"><Clock size={22} /></span>,
};

/** What a creator sees after "Send application", and when they come back to it later. */
export function ApplyOutcome({ kind, company, email, sentAt, onRetry, busy, error, unlisted }: { kind: "sent" | "retry" | "uncertain"; company: string; email: string; sentAt?: string; unlisted?: boolean; onRetry?: () => void; busy?: boolean; error?: string }) {
  const border = kind === "retry" ? "border-error-line/40" : kind === "uncertain" ? "border-peach-line" : "";
  return <section className={`${applyCard} ${border} p-6 sm:p-7`}>
    {icons[kind]}
    {kind === "sent" && <>
      <h2 role="status" className="mb-2 font-[family-name:var(--font-body)] text-[22px] font-semibold tracking-[-0.02em]">{sentAt ? <>You applied on <span className="tabular-nums">{shortDate(sentAt)}</span></> : "Your application was sent"}</h2>
      <p className="mb-5 text-sm leading-relaxed text-warm-gray-600">It went to {company} by email, with your profile. They’ll reply to <span className="[overflow-wrap:anywhere] tabular-nums">{email}</span> if they want to work with you.</p>
      <div className="flex flex-col gap-2 sm:max-w-sm"><a href="/dashboard#applications" className={secondaryButton}>View application history</a><a href="/jobs" className={primaryButton}>Find another job</a></div>
      {unlisted && <ListMePrompt prompt="applied" className="mt-5" />}
      <AccountOptIn list="jobs" source="applied" />
    </>}
    {kind === "retry" && <>
      <h2 role="alert" className="mb-2 font-[family-name:var(--font-body)] text-[22px] font-semibold tracking-[-0.02em]">Email was not accepted</h2>
      <p className="mb-5 text-sm leading-relaxed text-warm-gray-600">The email provider turned it down, so it didn’t reach {company}. You can send your saved application again, with the same message and profile.</p>
      {error && <p role="alert" className="mb-4 rounded-[8px] bg-error-soft px-3 py-2 text-sm text-error">{error}</p>}
      <div className="flex flex-col gap-2 sm:max-w-sm"><button type="button" onClick={onRetry} disabled={busy} aria-disabled={busy} className={primaryButton}>{busy ? <><Spinner />Sending…</> : "Send again"}</button><a href="/dashboard#applications" className={secondaryButton}>View application history</a></div>
    </>}
    {kind === "uncertain" && <>
      <h2 role="alert" className="mb-2 font-[family-name:var(--font-body)] text-[22px] font-semibold tracking-[-0.02em]">Your send status needs checking</h2>
      <p className="mb-5 text-sm leading-relaxed text-warm-gray-600">We are preserving your original application and will not send it again while its status is uncertain. Contact us to check it.</p>
      <div className="flex flex-col gap-2 sm:max-w-sm"><a href="/contact" className={secondaryButton}>Contact us</a><a href="/dashboard#applications" className={secondaryButton}>View application history</a></div>
    </>}
  </section>;
}

export function Spinner() {
  return <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" className="animate-spin motion-reduce:animate-none"><path d="M12 3a9 9 0 1 0 9 9" /></svg>;
}

export function ExternalArrow() {
  return <ArrowUpRight size={15} aria-hidden="true" />;
}

export function ApplyHeading({ job }: { job: { company: string; title: string } }) {
  return <div className="mb-6"><p className="text-sm text-warm-gray-600">{job.company}</p><h1 className="mt-0.5 break-words font-[family-name:var(--font-body)] text-[28px] font-semibold leading-[1.1] tracking-[-0.035em] sm:text-[32px]">{job.title}</h1></div>;
}
