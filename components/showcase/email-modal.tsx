import { Bell, Mail, X } from "lucide-react";
import { PLATFORM_TAGS, TAG_INFO } from "@/lib/job-board/tags";

/**
 * The email box (redesign canvas v3 "AlertsModal", after TrustMRR's Telegram pop-up): a large dialog with the Monday
 * digest on the left and an instant job alert on the right. lib/public-site/email-modal.ts opens it once the job list
 * fills the screen, at most once every two weeks, and never on a job page. Both forms are ordinary
 * <form data-email-signup> posts that lib/email-list/enhance.ts sends in place, the same endpoints as every other sign-up.
 * On phones it sits at the bottom of the screen as a sheet.
 */
export function EmailModal() {
  const honeypot = <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden"><label>Website<input type="text" name="website" tabIndex={-1} autoComplete="off" /></label></div>;
  const input = "h-12 w-full min-w-0 rounded-[10px] border border-field-line bg-surface px-3.5 text-base text-warm-gray-900 placeholder:text-warm-gray-500 hover:border-field-line-strong aria-[invalid=true]:border-error";
  const done = (title: string) => <div data-email-done="" role="status" hidden className="flex h-full flex-col items-start justify-center gap-1 py-2">
    <span data-email-done-title="" className="text-[17px] font-semibold">{title}</span>
    <span data-email-done-body="" className="text-sm text-warm-gray-600">We sent a confirmation link. Nothing is sent until you click it.</span>
    <button type="button" data-email-reset="" className="mt-1 min-h-8 text-[13px] text-warm-gray-600 underline underline-offset-2">Use a different address</button>
  </div>;
  const panel = "relative flex min-w-0 flex-col gap-3.5 rounded-[16px] bg-peach-100 p-5 dark:bg-[#0A0A0A] sm:p-6";
  return (
    <dialog data-email-modal="" aria-labelledby="email-modal-title" className="email-modal m-auto w-[min(860px,calc(100vw-32px))] max-w-none overflow-visible rounded-[24px] bg-transparent p-0 text-warm-gray-900 backdrop:bg-[rgba(26,22,20,0.5)] backdrop:backdrop-blur-[2px] dark:backdrop:bg-black/65 max-sm:mb-0 max-sm:w-full max-sm:rounded-b-none">
      <div className="sunset-fill rounded-[24px] p-[2px] shadow-[0_30px_80px_rgba(0,0,0,0.35)] max-sm:rounded-b-none max-sm:pb-0">
        <div className="relative flex max-h-[min(88vh,760px)] flex-col gap-6 overflow-y-auto rounded-[22px] bg-surface px-5 pb-6 pt-9 sm:px-10 sm:pb-10 sm:pt-11 max-sm:rounded-b-none">
          <form method="dialog" className="absolute right-2.5 top-2.5"><button aria-label="Close" data-email-modal-close="" className="grid size-11 place-items-center rounded-full text-warm-gray-600 hover:bg-peach-100 hover:text-warm-gray-900"><X size={20} aria-hidden="true" /></button></form>
          <div className="flex flex-col items-center gap-2.5 text-center">
            <h2 id="email-modal-title" className="text-[clamp(1.75rem,4vw,2.25rem)] leading-[1.1] tracking-[-0.04em]">Get new jobs <span className="gradient-text">by email</span></h2>
            <p className="max-w-[560px] text-base leading-[1.5] text-warm-gray-600 sm:text-[17px]">We email you when a brand posts a job, with its pay per video, how many videos and the deadline.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className={panel}>
              <form data-email-signup="" data-email-kind="list" method="post" action="/api/email/subscribe" className="m-0 flex flex-col gap-3.5">
                <input type="hidden" name="list" value="jobs" /><input type="hidden" name="source" value="popup" />{honeypot}
                <span className="flex items-center gap-2.5"><span aria-hidden="true" className="grid size-10 place-items-center rounded-[10px] sunset-fill text-[#1A1614]"><Mail size={20} /></span><span><strong className="block text-[17px] font-semibold">Monday digest</strong><span className="text-sm text-warm-gray-600">The week’s best-paying jobs</span></span></span>
                <label><span className="sr-only">Email address</span><input type="email" name="email" required maxLength={254} autoComplete="email" inputMode="email" placeholder="you@example.com" className={input} /></label>
                <button type="submit" className="primary-action h-12 rounded-[10px] text-base font-semibold disabled:cursor-progress disabled:opacity-70">Send me Monday’s jobs</button>
                <p data-email-error="" id="email-modal-list-error" role="alert" hidden className="text-[13px] text-error" />
                <p className="text-center text-[13px] text-warm-gray-600">One email a week. Unsubscribe in one click.</p>
              </form>
              {done("Check your inbox")}
            </div>
            <div className={panel}>
              <form data-email-signup="" data-email-kind="alert" method="post" action="/api/job-board/alerts" className="m-0 flex flex-col gap-3.5">
                {honeypot}<input type="hidden" name="frequency" value="daily" />
                <span className="flex items-center gap-2.5"><span aria-hidden="true" className="grid size-10 place-items-center rounded-[10px] bg-ink text-on-ink"><Bell size={20} /></span><span><strong className="block text-[17px] font-semibold">Instant job alert</strong><span className="text-sm text-warm-gray-600">Only jobs that match, as they’re posted</span></span></span>
                <fieldset className="flex flex-wrap gap-2"><legend className="sr-only">Platform</legend>
                  {[["", "Any platform"], ...PLATFORM_TAGS.map(tag => [tag, TAG_INFO[tag].label])].map(([value, label]) => <label key={value} className="cursor-pointer">
                    <input type="radio" name="tag" value={value} defaultChecked={!value} className="peer sr-only" />
                    <span className="inline-flex h-9 items-center rounded-full border border-field-line bg-surface px-3 text-sm peer-checked:border-ink peer-checked:bg-ink peer-checked:text-on-ink peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2">{label}</span>
                  </label>)}
                </fieldset>
                <label className="flex items-center justify-between gap-3 text-sm">Minimum pay per video
                  <select name="minPay" defaultValue="" className="h-10 rounded-[8px] border border-field-line bg-surface px-2.5 text-sm text-warm-gray-900"><option value="">Any</option><option value="25">$25+</option><option value="50">$50+</option><option value="100">$100+</option></select>
                </label>
                <label><span className="sr-only">Email address for alerts</span><input type="email" name="email" required maxLength={254} autoComplete="email" inputMode="email" placeholder="you@example.com" className={input} /></label>
                <button type="submit" className="h-12 rounded-[10px] border border-ink bg-transparent text-base font-semibold text-warm-gray-900 hover:bg-peach-100 disabled:cursor-progress disabled:opacity-70 dark:hover:bg-[#1A1A1A]">Create alert</button>
                <p data-email-error="" id="email-modal-alert-error" role="alert" hidden className="text-[13px] text-error" />
              </form>
              {done("Check your inbox")}
            </div>
          </div>
          <p className="text-center text-xs text-warm-gray-600"><a href="/privacy#email" className="underline underline-offset-2">Privacy</a> · We never share your address.</p>
        </div>
      </div>
    </dialog>
  );
}
