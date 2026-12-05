import { BellRing, Rss } from "lucide-react";
import { describeAlert, filterQuery } from "@/lib/job-board/alert-terms";
import type { JobFilters } from "@/lib/job-board/search";

// "Email me new jobs" for the current search. A plain form so it works in the static public page without JavaScript.
export function AlertSignup({ filters }: { filters: JobFilters }) {
  const what = describeAlert({ q: filters.q, pay: filters.pay, tag: filters.tag || "", minPay: filters.minPay });
  const hidden: [string, string][] = [["q", filters.q], ["pay", filters.pay], ["tag", filters.tag || ""], ["minPay", filters.minPay ? String(filters.minPay) : ""]];
  return <section aria-labelledby="job-alert-heading" className="mt-6 rounded-[28px] border border-peach-200 bg-gradient-to-r from-glow-sun to-glow-peach p-5 sm:p-7">
    <div className="flex flex-wrap items-start justify-between gap-5">
      <div className="min-w-0 max-w-md">
        <h2 id="job-alert-heading" className="flex items-center gap-2 font-[family-name:var(--font-body)] text-lg font-semibold text-warm-gray-900"><BellRing size={18} aria-hidden="true" />Get new jobs by email</h2>
        <p className="mt-1 text-sm text-warm-gray-700">New listings for <strong className="font-semibold">{what}</strong>, daily or weekly. Unsubscribe from any email.</p>
      </div>
      <form method="post" action="/api/job-board/alerts" className="grid w-full gap-2 sm:w-auto sm:grid-cols-[minmax(0,240px)_auto_auto]">
        {hidden.filter(([, value]) => value).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
        <label className="min-w-0"><span className="sr-only">Email address</span><input type="email" name="email" required maxLength={254} autoComplete="email" placeholder="you@email.com" className="h-11 w-full rounded-2xl border-[1.5px] border-field-line bg-surface px-4 text-base text-warm-gray-800" /></label>
        <label><span className="sr-only">How often</span><select name="frequency" defaultValue="daily" className="h-11 w-full rounded-2xl border-[1.5px] border-field-line bg-surface px-3 text-sm text-warm-gray-800"><option value="daily">Daily</option><option value="weekly">Weekly</option></select></label>
        <button className="inline-flex h-11 items-center justify-center rounded-2xl bg-ink px-5 text-sm font-semibold text-on-ink">Email me new jobs</button>
      </form>
    </div>
    <p className="mt-3 text-xs text-warm-gray-600"><a href={`/jobs.rss${filterQuery(filters)}`} className="inline-flex min-h-8 items-center gap-1.5 underline underline-offset-4"><Rss size={13} aria-hidden="true" />RSS feed for this search</a></p>
  </section>;
}
