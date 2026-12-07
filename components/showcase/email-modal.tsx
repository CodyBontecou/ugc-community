import { Mail, X } from "lucide-react";
import { PLATFORM_TAGS, TAG_INFO } from "@/lib/job-board/tags";

/**
 * The newsletter card, after TrustMRR's "Spot the Next Big Thing": a floating card in the bottom-right corner (a sheet
 * along the bottom on phones) that slides in once the ranked list is on screen. Not modal: the page stays usable.
 * lib/public-site/email-modal.ts opens it at most once every two weeks and never on a job page. Both forms are
 * ordinary <form data-email-signup> posts that lib/email-list/enhance.ts sends in place.
 */
export function EmailModal() {
  const honeypot = <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden"><label>Website<input type="text" name="website" tabIndex={-1} autoComplete="off" /></label></div>;
  const input = "h-11 w-full min-w-0 rounded-[10px] border border-field-line bg-warm-white pl-10 pr-3 text-[15px] text-warm-gray-900 placeholder:text-warm-gray-500 aria-[invalid=true]:border-error";
  const done = <div data-email-done="" role="status" hidden className="py-2">
    <span data-email-done-title="" className="block text-[15px] font-bold">Check your inbox</span>
    <span data-email-done-body="" className="mt-1 block text-[13px] text-warm-gray-600">We sent a confirmation link. Nothing is sent until you click it.</span>
    <button type="button" data-email-reset="" className="mt-1 min-h-8 text-[12px] text-warm-gray-600 underline underline-offset-2">Use a different address</button>
  </div>;
  const email = (id: string) => <label className="relative block"><span className="sr-only">Email address</span>
    <Mail size={16} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-warm-gray-500" />
    <input id={id} type="email" name="email" required maxLength={254} autoComplete="email" inputMode="email" placeholder="you@example.com" className={input} /></label>;
  return (
    <dialog data-email-modal="" aria-labelledby="email-modal-title" className="email-card mono-shell fixed inset-auto bottom-4 right-4 z-40 m-0 w-[min(440px,calc(100vw-32px))] bg-transparent p-0 text-warm-gray-900 max-sm:inset-x-0 max-sm:bottom-0 max-sm:w-full">
      <div className="sunset-fill rounded-[18px] p-[1.5px] shadow-[0_24px_60px_rgba(0,0,0,0.35)] max-sm:rounded-b-none max-sm:pb-0">
        <div className="relative rounded-[16.5px] bg-surface p-5 sm:p-6 max-sm:rounded-b-none max-sm:pb-[calc(20px+env(safe-area-inset-bottom))]">
          <button type="button" aria-label="Close" data-email-modal-close="" className="absolute right-2 top-2 grid size-10 place-items-center rounded-full text-warm-gray-600 hover:bg-peach-100 hover:text-warm-gray-900"><X size={18} aria-hidden="true" /></button>
          <div className="mb-4 flex gap-3.5 pr-6">
            <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-[12px] sunset-fill text-[#1A1614]"><Mail size={22} /></span>
            <div>
              <h2 id="email-modal-title" className="text-[18px] font-bold leading-tight"><span className="gradient-text">Get paid UGC jobs first</span></h2>
              <p className="mt-1.5 text-[13px] leading-[1.6] text-warm-gray-600">Every Monday: the week’s best-paying jobs, new brands hiring, and one job closing soon.</p>
            </div>
          </div>
          <div data-email-tab="digest">
            <form data-email-signup="" data-email-kind="list" method="post" action="/api/email/subscribe" className="m-0 flex flex-col gap-2.5">
              <input type="hidden" name="list" value="jobs" /><input type="hidden" name="source" value="popup" />{honeypot}
              {email("email-modal-digest")}
              <button type="submit" className="primary-action h-11 rounded-[10px] text-[15px] font-bold disabled:cursor-progress disabled:opacity-70">Send me the jobs →</button>
              <p data-email-error="" id="email-modal-digest-error" role="alert" hidden className="text-[12px] text-error" />
            </form>
            {done}
          </div>
          <div data-email-tab="alert" hidden>
            <form data-email-signup="" data-email-kind="alert" method="post" action="/api/job-board/alerts" className="m-0 flex flex-col gap-2.5">
              {honeypot}<input type="hidden" name="frequency" value="daily" />
              <fieldset className="flex flex-wrap gap-1.5"><legend className="sr-only">Platform</legend>
                {[["", "Any"], ...PLATFORM_TAGS.map(tag => [tag, TAG_INFO[tag].label.split(" ")[0]])].map(([value, label]) => <label key={value} className="cursor-pointer">
                  <input type="radio" name="tag" value={value} defaultChecked={!value} className="peer sr-only" />
                  <span className="inline-flex h-8 items-center rounded-full border border-field-line px-3 text-[12px] peer-checked:border-ink peer-checked:bg-ink peer-checked:text-on-ink peer-focus-visible:outline peer-focus-visible:outline-2">{label}</span>
                </label>)}
                <label className="ml-auto"><span className="sr-only">Minimum pay per video</span><select name="minPay" defaultValue="" className="h-8 rounded-full border border-field-line bg-surface px-2.5 text-[12px]"><option value="">Any pay</option><option value="25">$25+</option><option value="50">$50+</option><option value="100">$100+</option></select></label>
              </fieldset>
              {email("email-modal-alert")}
              <button type="submit" className="primary-action h-11 rounded-[10px] text-[15px] font-bold disabled:cursor-progress disabled:opacity-70">Email me matching jobs →</button>
              <p data-email-error="" id="email-modal-alert-error" role="alert" hidden className="text-[12px] text-error" />
            </form>
            {done}
          </div>
          <p className="mt-3 text-center text-[12px] text-warm-gray-600">
            <button type="button" data-email-switch="" className="underline underline-offset-2 hover:text-warm-gray-900">Want only some jobs? Get an instant alert</button>
          </p>
        </div>
      </div>
    </dialog>
  );
}
