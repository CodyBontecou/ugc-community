"use client";
import { Check, ChevronDown, Lock } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { PAY_LABELS, PAY_TYPES } from "@/lib/job-board/display";
import { FEATURED_DAYS } from "@/lib/job-board/featured-terms";
import { FeatureButton } from "./feature-button";

// The submit button sits far below where the success card renders, so bring the
// card (and its Feature offer) into view and move focus to its heading.
function revealSuccess(heading: HTMLHeadingElement | null) {
  if (!heading) return;
  heading.scrollIntoView({ block: "center" });
  heading.focus({ preventScroll: true });
}

const STEPS = ["The brief", "Pay & terms", "How to apply"] as const;
const PAY_HINTS: Record<string, string> = {
  cash: "A fixed amount per video or in total",
  mixed: "Guaranteed cash plus a bonus",
  performance_only: "Paid only on views or results",
  affiliate: "Commission on sales",
  gifted_or_unpaid: "Product only, no cash",
};
const DELIVERABLE_CHIPS = ["3 vertical videos", "15–30 seconds each", "1 round of revisions", "Delivered within 14 days"];
const USAGE_CHIPS = ["Organic posting on brand channels", "Paid ads", "Whitelisting / Spark Ads", "Raw footage included"];
const DATE_CHIPS = [["In 1 week", 7], ["In 2 weeks", 14], ["In 30 days", 30]] as const;

const input = "block w-full mt-2 rounded-2xl border-[1.5px] border-[#EFE2DB] bg-[#FFFCFB] px-4 py-3.5 text-base font-normal text-warm-gray-900 placeholder:text-warm-gray-400 hover:border-[#E4CFC6] focus:border-coral-dark focus:bg-white focus:outline-none focus:ring-4 focus:ring-coral/25 aria-[invalid=true]:border-[#D63A5E] aria-[invalid=true]:bg-[#FFF6F8]";
const label = "block text-sm font-semibold text-warm-gray-800";
const hint = "mt-1.5 block text-[13px] font-normal text-warm-gray-600";
const chip = "inline-flex min-h-9 items-center rounded-full border-[1.5px] border-dashed border-[#F0C9BC] bg-white px-3 text-[13px] font-medium text-clay hover:border-solid hover:bg-peach-100";

function appendLine(field: HTMLTextAreaElement | null, text: string) {
  if (!field) return;
  field.value = field.value.trim() ? `${field.value.trim()}\n${text}` : text;
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.focus();
}

export function SubmissionForm() {
  const [state, setState] = useState("idle"), [error, setError] = useState(""), [jobId, setJobId] = useState("");
  const [payType, setPayType] = useState("cash");
  const [step, setStep] = useState(0), [reached, setReached] = useState(0);
  const [preview, setPreview] = useState({ company: "", title: "", cashAmount: "", description: "" });
  const topRef = useRef<HTMLDivElement>(null);
  const steps = useRef<(HTMLFieldSetElement | null)[]>([]);
  const deliverables = useRef<HTMLTextAreaElement>(null), usage = useRef<HTMLTextAreaElement>(null), closing = useRef<HTMLInputElement>(null);
  const cashRequired = ["cash", "mixed"].includes(payType);

  // Validate one step's visible fields; show the browser's message on the first invalid one.
  function validStep(index: number, report = true) {
    const fields = [...(steps.current[index]?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("input, textarea, select") || [])];
    for (const field of fields) field.setAttribute("aria-invalid", String(!field.checkValidity()));
    const invalid = fields.find(field => !field.checkValidity());
    if (invalid && report) invalid.reportValidity();
    return !invalid;
  }
  function go(index: number) {
    setStep(index);
    requestAnimationFrame(() => topRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
  }
  function next() {
    if (!validStep(step)) return;
    const target = Math.min(step + 1, STEPS.length - 1);
    setReached(value => Math.max(value, target));
    go(target);
  }
  function setClosingIn(days: number) {
    if (!closing.current) return;
    closing.current.value = new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
    closing.current.setAttribute("aria-invalid", "false");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const firstInvalid = STEPS.findIndex((_, index) => !validStep(index, false));
    if (firstInvalid !== -1) { setStep(firstInvalid); requestAnimationFrame(() => validStep(firstInvalid)); return; }
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) || "").trim();
    setState("saving"); setError("");
    try {
      const body = Object.fromEntries(["contactEmail", "company", "title", "description", "compensationType", "compensationText", "deliverables", "eligibility", "usageRights", "applicationUrl", "applicationEmail"].map(key => [key, value(key)]));
      const response = await fetch("/api/job-board/submissions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, cashAmount: value("cashAmount") ? Number(value("cashAmount")) : null, closingAt: `${value("closingDate")}T23:59:59.000Z` }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Submission failed");
      setJobId(typeof result.id === "string" ? result.id : "");
      setState("success");
    } catch (error) { setState("idle"); setError(error instanceof Error ? error.message : "Please try again"); }
  }

  if (state === "success") return <div role="status" className="mx-auto max-w-2xl rounded-[28px] border border-peach-200 bg-white p-7 text-center shadow-warm sm:p-10">
    <span aria-hidden="true" className="mx-auto mb-5 flex size-[72px] items-center justify-center rounded-full bg-gradient-to-br from-sun via-coral-dark to-rose text-white shadow-[0_12px_30px_rgba(255,122,104,0.35)]"><Check size={34} strokeWidth={2.6} /></span>
    <h2 ref={revealSuccess} tabIndex={-1} style={{ outline: "none" }} className="mb-3 text-[clamp(2rem,4vw,2.6rem)] leading-tight">Your job is in the review queue.</h2>
    <p className="mx-auto mb-7 max-w-md text-warm-gray-600">It will appear in the feed after it passes our daily agent review. There’s no posting fee.</p>
    {jobId && <div className="mb-7 rounded-3xl bg-gradient-to-r from-[#FFF1C9] to-[#FFE1D6] p-6 text-left"><h3 className="font-[family-name:var(--font-body)]! text-lg font-semibold!">Want more creators to see it?</h3><p className="mb-4 mt-1.5 text-sm text-warm-gray-700">Feature this listing to pin it above other jobs for {FEATURED_DAYS} days with a Featured badge. The {FEATURED_DAYS} days start when it’s published, and if it isn’t approved you’re refunded automatically.</p><FeatureButton jobId={jobId} /></div>}
    <a href="/jobs" className="inline-flex min-h-11 items-center font-semibold text-clay underline-offset-4 hover:underline">Back to opportunities</a>
  </div>;

  const previewPay = cashRequired ? (preview.cashAmount ? `$${preview.cashAmount}` : "$—") : PAY_LABELS[payType];

  return <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-10">
    <div ref={topRef} className="min-w-0 scroll-mt-24">
      <ol aria-label="Steps" className="mb-5 grid grid-cols-3 gap-2 sm:gap-3">
        {STEPS.map((name, index) => {
          const current = index === step, done = !current && (index < step || index < reached);
          return <li key={name}>
            <button type="button" disabled={index > reached} onClick={() => go(index)} aria-current={current ? "step" : undefined} className="flex w-full items-center gap-2.5 rounded-xl py-1.5 text-left disabled:cursor-not-allowed">
              <span aria-hidden="true" className={`flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold sm:size-9 ${current ? "primary-action shadow-[0_6px_16px_rgba(255,107,149,0.3)]" : done ? "bg-butter text-amber-deep" : "border-[1.5px] border-[#EFE2DB] bg-white text-warm-gray-500"}`}>{done ? <Check size={15} strokeWidth={2.8} /> : index + 1}</span>
              <span className="min-w-0 leading-tight max-sm:sr-only"><span className="block text-xs text-warm-gray-600">Step {index + 1}</span><span className={`block truncate text-sm font-semibold ${current || done ? "text-warm-gray-900" : "text-warm-gray-500"}`}>{name}</span></span>
            </button>
            <span aria-hidden="true" className="mt-2 block h-1 overflow-hidden rounded-full bg-peach-200/70"><span className={`block h-full rounded-full bg-gradient-to-r from-sun via-coral-dark to-rose transition-[width] duration-300 ${index < step ? "w-full" : current ? "w-1/2" : "w-0"}`} /></span>
          </li>;
        })}
      </ol>
      <p className="mb-4 text-sm font-semibold text-warm-gray-800 sm:hidden">Step {step + 1} of 3 · {STEPS[step]}</p>

      <form noValidate onSubmit={submit} onKeyDown={event => { if (event.key === "Enter" && step < STEPS.length - 1 && (event.target as HTMLElement).tagName === "INPUT") { event.preventDefault(); next(); } }} onInput={event => { const target = event.target as HTMLInputElement; if (target.name in preview) setPreview(value => ({ ...value, [target.name]: target.value })); if (target.getAttribute("aria-invalid") === "true" && target.checkValidity()) target.setAttribute("aria-invalid", "false"); }} className="rounded-[28px] border border-peach-200 bg-white p-5 shadow-warm sm:p-9">
        <fieldset ref={el => { steps.current[0] = el; }} hidden={step !== 0} className="min-w-0 space-y-6">
          <legend className="mb-6 font-[family-name:var(--font-body)] text-xl font-semibold text-warm-gray-900">The brief</legend>
          <label className={label}>Work email
            <span className="relative block"><input name="contactEmail" type="email" autoComplete="email" required maxLength={254} placeholder="you@brand.com" className={`${input} pr-28`} /><span className="pointer-events-none absolute right-3 top-[calc(50%+4px)] inline-flex -translate-y-1/2 items-center gap-1 rounded-full bg-peach-100 px-2.5 py-1 text-xs font-medium text-clay"><Lock size={11} aria-hidden="true" />Private</span></span>
            <span className={hint}>Only our review team sees this. Creators never do.</span>
          </label>
          <div className="grid gap-5 sm:grid-cols-2">
            <label className={label}>Brand / company<input name="company" required maxLength={160} placeholder="Glow Lab" className={input} /></label>
            <label className={label}>Job title<input name="title" required maxLength={200} placeholder="3 TikToks for our new serum" className={input} /></label>
          </div>
          <label className={label}>What’s the job?
            <textarea name="description" required maxLength={12000} rows={6} placeholder="The product, the vibe you’re after, and what a great video looks like." className={input} />
            <span className="flex justify-between gap-3"><span className={hint}>Tip: link one example video you love.</span><span className={`${hint} tabular-nums`}>{preview.description.length.toLocaleString()} / 12,000</span></span>
          </label>
        </fieldset>

        <fieldset ref={el => { steps.current[1] = el; }} hidden={step !== 1} className="min-w-0 space-y-6">
          <legend className="mb-6 font-[family-name:var(--font-body)] text-xl font-semibold text-warm-gray-900">Pay &amp; terms</legend>
          <fieldset>
            <legend className={`${label} mb-2.5`}>How will you pay?</legend>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {PAY_TYPES.filter(type => type !== "unspecified").map(type => <label key={type} className="flex cursor-pointer items-center gap-3.5 rounded-2xl border-2 border-peach-200 bg-white p-4 hover:border-peach-300 has-[:checked]:border-coral-dark has-[:checked]:bg-gradient-to-br has-[:checked]:from-[#FFF8E6] has-[:checked]:to-[#FFF0EC] has-[:checked]:shadow-[0_6px_18px_rgba(255,122,104,0.15)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-rose-deep">
                <input type="radio" name="compensationType" value={type} checked={payType === type} onChange={() => setPayType(type)} className="size-5 shrink-0 accent-coral-dark" />
                <span className="min-w-0"><span className="block text-[15px] font-semibold text-warm-gray-900">{PAY_LABELS[type]}</span><span className="block text-[13px] text-warm-gray-600">{PAY_HINTS[type]}</span></span>
              </label>)}
            </div>
          </fieldset>
          <label className={label}>Guaranteed cash amount{cashRequired ? "" : " (optional)"}
            <span className="relative block"><span aria-hidden="true" className="pointer-events-none absolute left-4 top-[calc(50%+4px)] -translate-y-1/2 text-warm-gray-600">$</span><input name="cashAmount" required={cashRequired} type="number" inputMode="decimal" min="0.01" max="10000000" step="0.01" placeholder="250" className={`${input} pl-8`} /></span>
            <span className={hint}>Required for guaranteed cash or base + variable pay. State the currency and payment unit below.</span>
          </label>
          <label className={label}>Compensation details<textarea name="compensationText" required maxLength={2000} rows={3} placeholder="For example: USD $250 per approved video, paid within 14 days. Include any variable pay or gifted product terms." className={input} /></label>
          <div>
            <label className={label}>Deliverables<textarea ref={deliverables} name="deliverables" required maxLength={3000} rows={3} placeholder="Number of videos, length, formats, deadlines, and revisions." className={input} /></label>
            <div className="mt-2.5 flex flex-wrap gap-2" aria-label="Add common deliverables">{DELIVERABLE_CHIPS.map(text => <button key={text} type="button" onClick={() => appendLine(deliverables.current, text)} className={chip}>+ {text}</button>)}</div>
          </div>
          <div>
            <label className={label}>Usage rights<textarea ref={usage} name="usageRights" required maxLength={3000} rows={3} placeholder="Organic or paid usage, duration, channels, whitelisting, exclusivity, and raw footage." className={input} /></label>
            <div className="mt-2.5 flex flex-wrap gap-2" aria-label="Add common usage rights">{USAGE_CHIPS.map(text => <button key={text} type="button" onClick={() => appendLine(usage.current, text)} className={chip}>+ {text}</button>)}</div>
            <span className={hint}>Add how long you’ll use the content and any exclusivity.</span>
          </div>
          <label className={label}>Eligibility<textarea name="eligibility" required maxLength={3000} rows={2} placeholder="Countries, languages, experience, or other job-related requirements." className={input} /></label>
        </fieldset>

        <fieldset ref={el => { steps.current[2] = el; }} hidden={step !== 2} className="min-w-0 space-y-6">
          <legend className="mb-6 font-[family-name:var(--font-body)] text-xl font-semibold text-warm-gray-900">How creators apply</legend>
          <label className={label}>Application destination<input name="applicationUrl" type="url" inputMode="url" required maxLength={2000} placeholder="https://yourbrand.com/apply" className={input} /></label>
          <div>
            <label className={label}>Closing date (end of day, UTC)<input ref={closing} name="closingDate" type="date" required className={input} /></label>
            <div className="mt-2.5 flex flex-wrap gap-2" aria-label="Closing date shortcuts">{DATE_CHIPS.map(([text, days]) => <button key={text} type="button" onClick={() => setClosingIn(days)} className={chip}>{text}</button>)}</div>
          </div>
          <details className="group rounded-2xl bg-[#FFF8F5] px-5 py-4">
            <summary className="flex min-h-8 cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-warm-gray-900 [&::-webkit-details-marker]:hidden">
              <span>Also accept applications by email <span className="font-normal text-warm-gray-600">(optional)</span></span><ChevronDown size={16} aria-hidden="true" className="shrink-0 transition-transform group-open:rotate-180" />
            </summary>
            <label className={`${label} mt-4`}>Application email<input name="applicationEmail" type="email" maxLength={254} placeholder="casting@brand.com" className={input} /><span className={hint}>Provide this only if you accept creator applications by email. After review, applicants can send their profile and message here through ugc.community.</span></label>
          </details>
          <p className="text-sm text-warm-gray-600">We’ll review the listing before publication. Your contact email stays private. Email-enabled listings support quick apply; otherwise applications go to your original destination.</p>
        </fieldset>

        {error && <p role="alert" className="mt-6 rounded-2xl bg-[#FFF6F8] px-4 py-3 text-sm font-medium text-[#B0213F]">{error}</p>}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-peach-100 pt-6">
          <button type="button" onClick={() => go(step - 1)} className={`inline-flex min-h-12 items-center rounded-full border-[1.5px] border-[#EFE2DB] bg-white px-5 font-medium text-warm-gray-700 hover:bg-peach-100 ${step === 0 ? "invisible" : ""}`}>← Back</button>
          <span className="text-[13px] text-warm-gray-600 max-sm:hidden">All fields required unless marked optional</span>
          {step < STEPS.length - 1
            ? <button type="button" onClick={next} className="primary-action inline-flex min-h-13 items-center rounded-full px-8 text-base font-semibold shadow-[0_10px_26px_rgba(255,107,149,0.3)]">Continue →</button>
            : <button disabled={state === "saving"} className="primary-action inline-flex min-h-13 items-center rounded-full px-8 text-base font-semibold shadow-[0_10px_26px_rgba(255,107,149,0.3)] disabled:opacity-50">{state === "saving" ? "Submitting…" : "Submit job for free"}</button>}
        </div>
      </form>
    </div>

    <aside aria-label="Listing preview" className="space-y-4 lg:sticky lg:top-28">
      <p className="flex items-center gap-2 text-[13px] font-semibold text-warm-gray-600"><span aria-hidden="true" className="size-2 rounded-full bg-sun" />Live preview · how creators see it</p>
      <div className="rounded-3xl border border-peach-200 bg-white p-5 shadow-[0_14px_40px_rgba(255,122,104,0.12)]">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-butter text-base font-bold text-amber-deep">{(preview.company.trim() || "B").charAt(0).toUpperCase()}</span>
          <div className="min-w-0"><p className="truncate text-[13px] text-warm-gray-600">{preview.company || "Your brand"}</p><p className="break-words font-semibold leading-snug text-warm-gray-900">{preview.title || "Your job title shows here"}</p></div>
        </div>
        <p className="mt-4 font-[family-name:var(--font-display)] text-[28px] leading-none text-warm-gray-900">{previewPay}</p>
        <p className="mt-1 text-xs text-warm-gray-600">{PAY_LABELS[payType]}</p>
        <div className="mt-4 flex items-center justify-between gap-2 border-t border-dashed border-peach-300/70 pt-3.5"><span className="rounded-full bg-rose-soft px-2.5 py-1 text-xs font-semibold text-rose-deep">Posted directly</span><span className="text-xs text-warm-gray-600">After review</span></div>
      </div>
      <ul className="space-y-2.5 rounded-3xl bg-peach-100/80 p-5 text-sm text-warm-gray-700 max-lg:hidden">
        {["Free to post", "Reviewed before it goes live", "Your contact email stays private"].map(item => <li key={item} className="flex items-center gap-2.5"><Check size={15} aria-hidden="true" className="shrink-0 text-clay" />{item}</li>)}
      </ul>
    </aside>
  </div>;
}
