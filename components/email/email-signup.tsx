import { Mail } from "lucide-react";
import type { EmailList, EmailSource } from "@/lib/email-list/lists";

/**
 * The Monday jobs sign-up (redesign canvas: Homepage "alerts" band, Job detail, Mobile feed, EmailCapture).
 *
 * Plain markup, no hooks: the public Worker renders it with renderToStaticMarkup. Without scripts it is an ordinary
 * form post that lands on /email/check-inbox. With them, lib/email-list/enhance.ts (one document-level listener)
 * sends it with fetch and swaps in the "Check your inbox" panel below, so nobody leaves the page.
 */
/** A search to turn into a job alert (lib/job-board/alerts.ts) instead of the Monday email. */
export type AlertSearch = { q: string; pay: string; tag: string; minPay: number | null; maxPay?: number | null; label: string };

/**
 * `instance` keeps field ids unique when one page renders the same source twice (the job page shows the card under
 * the mobile Apply button and in the desktop sidebar). `copy` replaces the variant's title and body.
 */
export function EmailSignup({ source, list = "jobs", variant = "band", id, alert, instance, copy: override }: { source: EmailSource; list?: EmailList; variant?: "band" | "strip" | "card" | "guide"; id?: string; alert?: AlertSearch; instance?: string; copy?: { title: string; body: string } }) {
  const field = `email-${source}${instance ? `-${instance}` : ""}`;
  const copy = alert
    ? { eyebrow: "FOR THIS SEARCH", title: "Get new jobs like these by email.", body: `${alert.label}. Daily or weekly, and only when something new matches.` }
    : variant === "band" || variant === "strip"
    ? { eyebrow: "EVERY MONDAY", title: "New UGC jobs in your inbox.", body: "One email with the week’s reviewed briefs: pay, deliverables and closing date up front. If nothing new was posted, we don’t send it." }
    : variant === "guide"
      ? { eyebrow: "PUT THIS GUIDE TO WORK", title: "Get paid UGC jobs every Monday", body: "Every brief is reviewed, with pay, deliverables and usage rights stated." }
      : { eyebrow: "", title: "Not quite your brief?", body: "Get every new reviewed job by email on Mondays, with pay and closing dates up front." };
  if (override) Object.assign(copy, override);
  const heading = `${field}-heading`;
  const form = <form data-email-signup="" data-email-kind={alert ? "alert" : "list"} method="post" action={alert ? "/api/job-board/alerts" : "/api/email/subscribe"} className="m-0">
    {alert ? <>
      {alert.q && <input type="hidden" name="q" value={alert.q} />}
      {alert.pay && <input type="hidden" name="pay" value={alert.pay} />}
      {alert.tag && <input type="hidden" name="tag" value={alert.tag} />}
      {alert.minPay ? <input type="hidden" name="minPay" value={String(alert.minPay)} /> : null}
      {alert.maxPay ? <input type="hidden" name="maxPay" value={String(alert.maxPay)} /> : null}
    </> : <>
      <input type="hidden" name="list" value={list} />
      <input type="hidden" name="source" value={source} />
    </>}
    {/* Bots fill every field; people never see this one. */}
    <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden"><label>Website<input type="text" name="website" tabIndex={-1} autoComplete="off" /></label></div>
    <label htmlFor={field} className="mb-1.5 block text-[13px] font-medium">Email address</label>
    <div className={variant === "card" ? "flex flex-col gap-2" : "flex flex-wrap gap-2"}>
      <input id={field} type="email" name="email" required maxLength={254} autoComplete="email" inputMode="email" placeholder="you@example.com" aria-describedby={`${field}-note`}
        className={`${variant === "card" ? "flex-none" : "flex-[1_1_220px]"} h-11 min-w-0 rounded-[6px] border border-field-line bg-surface px-3 text-base text-warm-gray-900 placeholder:text-warm-gray-500 hover:border-field-line-strong aria-[invalid=true]:border-error`} />
      {alert && <label className="shrink-0"><span className="sr-only">How often</span>
        <select name="frequency" defaultValue="daily" className="h-11 rounded-[6px] border border-field-line bg-surface px-3 text-sm text-warm-gray-900 hover:border-field-line-strong"><option value="daily">Daily</option><option value="weekly">Weekly</option></select>
      </label>}
      <button type="submit" className={variant === "card"
        ? "inline-flex h-11 items-center justify-center gap-2 rounded-[6px] border border-field-line bg-surface px-4 text-sm font-medium text-warm-gray-900 hover:bg-peach-100 disabled:cursor-progress disabled:opacity-70"
        : "inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-[6px] bg-ink px-[18px] text-[15px] font-semibold text-on-ink hover:bg-ink-hover disabled:cursor-progress disabled:opacity-70"}>{alert ? "Email Me These Jobs" : "Get Monday Jobs"}</button>
    </div>
    <p id={`${field}-error`} data-email-error="" role="alert" hidden className="mt-2 text-[13px] text-error" />
    <p id={`${field}-note`} className="mt-2.5 text-xs text-warm-gray-600">{alert ? <>Unsubscribe in one click. Or <a href="/jobs#alerts" className="underline underline-offset-2">get every new job on Mondays</a>. </> : "Unsubscribe in one click. "}<a href="/privacy#email" className="underline underline-offset-2">Privacy</a></p>
  </form>;
  const done = <div data-email-done="" role="status" hidden className="flex items-start gap-3.5 rounded-[8px] border border-field-line bg-warm-white px-[18px] py-4">
    <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full sunset-fill text-on-ink"><Mail size={16} strokeWidth={2.4} /></span>
    <span className="min-w-0">
      <span data-email-done-title="" className="block text-[15px] font-semibold">Check your inbox</span>
      <span data-email-done-body="" className="mt-0.5 block text-sm text-warm-gray-600">We sent a confirmation link. Nothing is sent until you click it.</span>
      <button type="button" data-email-reset="" className="mt-1.5 min-h-8 text-[13px] text-warm-gray-600 underline underline-offset-2">Use a different address</button>
    </span>
  </div>;

  // "strip": the band without its card, for a full-width row of the homepage feed (components/showcase/home.tsx).
  if (variant === "band" || variant === "strip") return <section id={id} aria-labelledby={heading} className={variant === "strip" ? "relative flex scroll-mt-20 flex-wrap items-center gap-x-12 gap-y-5 px-4 py-7 sm:px-8" : "relative mt-6 flex scroll-mt-20 flex-wrap items-center gap-x-12 gap-y-6 overflow-hidden rounded-[12px] border border-field-line bg-surface px-5 py-6 sm:px-8 sm:py-7"}>
    <div className="min-w-0 flex-[1_1_360px]">
      <p className="mb-2.5 font-mono text-xs text-[#7A3412] dark:text-warm-gray-600">{copy.eyebrow}</p>
      <h2 id={heading} className="mb-2 text-2xl tracking-[-0.03em]">{copy.title}</h2>
      <p className="max-w-[460px] text-[15px] leading-[1.55] text-warm-gray-600">{copy.body}</p>
    </div>
    <div className="min-w-0 max-w-[460px] flex-[1_1_380px]">{form}{done}</div>
  </section>;
  if (variant === "guide") return <section id={id} aria-labelledby={heading} className="relative mt-10 overflow-hidden rounded-[12px] border border-field-line bg-surface p-6 dark:bg-none dark:bg-surface">
    <p className="mb-2.5 font-mono text-xs text-[#7A3412] dark:text-warm-gray-600">{copy.eyebrow}</p>
    <h2 id={heading} className="mb-1.5 text-xl tracking-[-0.02em]">{copy.title}</h2>
    <p className="mb-4 text-sm text-warm-gray-700">{copy.body}</p>
    {form}{done}
  </section>;
  return <section id={id} aria-labelledby={heading} className="relative rounded-[12px] border border-field-line bg-surface p-5">
    <h2 id={heading} className="mb-1 text-base tracking-[-0.01em]">{copy.title}</h2>
    <p className="mb-3.5 text-sm leading-[1.5] text-warm-gray-600">{copy.body}</p>
    {form}{done}
  </section>;
}
