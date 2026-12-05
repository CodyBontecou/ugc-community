"use client";
import { Check, ChevronDown, Lock } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { PAY_LABELS } from "@/lib/job-board/display";
import {
  COMMON_COUNTRIES, CURRENCIES, PAY_UNITS, PAY_UNIT_LABELS, PLATFORMS, PLATFORM_LABELS, POSTED_FROM, POSTED_FROM_LABELS,
  SUBMIT_PAY_TYPES, USAGE_DURATIONS, USAGE_DURATION_LABELS, VIDEO_PERIODS, VIDEO_PERIOD_LABELS,
} from "@/lib/job-board/structured-terms";
import { FEATURED_DAYS } from "@/lib/job-board/featured-terms";
import { MAX_NICHES, NICHES, TAG_INFO } from "@/lib/job-board/tags";
import { FeatureButton } from "./feature-button";
import { UpgradeButton } from "./upgrade-button";

// The submit button sits far below where the success card renders, so bring the
// card (and its Feature offer) into view and move focus to its heading.
function revealSuccess(heading: HTMLHeadingElement | null) {
  if (!heading) return;
  heading.scrollIntoView({ block: "center" });
  heading.focus({ preventScroll: true });
}

const STEPS = ["The brief", "Pay & terms", "How to apply"] as const;
const PAY_HINTS: Record<string, string> = {
  cash: "A fixed amount, guaranteed",
  mixed: "Guaranteed base plus a bonus",
  performance_only: "Depends on views or results, or \"up to\" pay",
  affiliate: "Commission on sales",
  gifted_or_unpaid: "Product only, no cash",
};
const DATE_CHIPS = [["In 1 week", 7], ["In 2 weeks", 14], ["In 30 days", 30]] as const;

const input = "block w-full mt-2 rounded-2xl border-[1.5px] border-field-line bg-field px-4 py-3.5 text-base font-normal text-warm-gray-900 placeholder:text-warm-gray-400 hover:border-field-line-strong focus:border-coral-dark focus:bg-surface focus:outline-none focus:ring-4 focus:ring-coral/25 aria-[invalid=true]:border-error-line aria-[invalid=true]:bg-error-soft";
const label = "block text-sm font-semibold text-warm-gray-800";
const hint = "mt-1.5 block text-[13px] font-normal text-warm-gray-600";
const check = "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-2xl border-[1.5px] border-field-line bg-surface px-3.5 py-2 text-sm font-medium text-warm-gray-800 hover:border-field-line-strong has-[:checked]:border-coral-dark has-[:checked]:bg-peach-100";
const sub = "block text-[13px] font-semibold uppercase tracking-wider text-clay";
const chip = "inline-flex min-h-9 items-center rounded-full border-[1.5px] border-dashed border-peach-line bg-surface px-3 text-[13px] font-medium text-clay hover:border-solid hover:bg-peach-100";

const num = (form: FormData, key: string) => { const value = String(form.get(key) || "").trim(); return value ? Number(value) : null; };
const words = (value: string) => value.split(",").map(item => item.trim()).filter(Boolean);
// Which step holds a server-reported field, so the brand lands where the fix is.
const STEP_OF = (field: string) => /^(applicationUrl|applicationEmail|closingAt)/.test(field) ? 2 : /^(pay|deliverables|eligibility|usage)/.test(field) ? 1 : 0;

/** The JSON the submissions API expects, built from the form's fields. */
function structuredBody(form: FormData) {
  const value = (key: string) => String(form.get(key) || "").trim();
  const all = (key: string) => form.getAll(key).map(String);
  const type = value("compensationType");
  const guaranteed = type === "cash" || type === "mixed";
  const countries = [...new Set([...all("countries"), ...words(value("otherCountries")).map(code => code.toUpperCase())])];
  return {
    contactEmail: value("contactEmail"), company: value("company"), companyWebsite: value("companyWebsite"), title: value("title"), description: value("description"),
    niches: all("niches"),
    pay: {
      type, amount: guaranteed ? num(form, "payAmount") : null, upTo: type === "performance_only" ? num(form, "payUpTo") : null,
      unit: value("payUnit") || "per_video", currency: value("currency") || "USD",
      commissionPercent: type === "affiliate" ? num(form, "commissionPercent") : null,
      variable: ["mixed", "performance_only", "affiliate"].includes(type) ? value("payVariable") : "", notes: value("payNotes"),
    },
    deliverables: {
      videos: num(form, "videos"), per: value("videosPer"), minSeconds: num(form, "minSeconds"), maxSeconds: num(form, "maxSeconds"),
      platforms: all("platforms"), postedFrom: value("postedFrom"), revisions: num(form, "revisions") ?? 0, deliveryDays: num(form, "deliveryDays"), notes: value("deliverablesNotes"),
    },
    eligibility: { worldwide: form.get("worldwide") === "on", countries: form.get("worldwide") === "on" ? [] : countries, minAge: num(form, "minAge"), languages: words(value("languages")), notes: value("eligibilityNotes") },
    usage: {
      organic: form.get("usageOrganic") === "on", paid: form.get("usagePaid") === "on", whitelisting: form.get("usageWhitelisting") === "on", rawFootage: form.get("usageRaw") === "on",
      duration: value("usageDuration"), exclusivityDays: num(form, "exclusivityDays"), notes: value("usageNotes"),
    },
    applicationUrl: value("applicationUrl"), applicationEmail: value("applicationEmail"), closingAt: `${value("closingDate")}T23:59:59.000Z`,
  };
}

export function SubmissionForm() {
  const [state, setState] = useState("idle"), [error, setError] = useState(""), [jobId, setJobId] = useState("");
  const [payType, setPayType] = useState("cash");
  const [step, setStep] = useState(0), [reached, setReached] = useState(0);
  const [preview, setPreview] = useState({ company: "", title: "", payAmount: "", payUpTo: "", commissionPercent: "", payUnit: "per_video", currency: "USD", description: "" });
  const [worldwide, setWorldwide] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const steps = useRef<(HTMLFieldSetElement | null)[]>([]);
  const closing = useRef<HTMLInputElement>(null);
  const cashRequired = ["cash", "mixed"].includes(payType);
  const hasUnit = ["cash", "mixed", "performance_only"].includes(payType);

  // Rules the browser can't express on one input: checkbox groups and fields that depend on each other.
  function crossChecks() {
    const form = formRef.current;
    if (!form) return;
    const data = new FormData(form);
    const set = (name: string, message: string) => form.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`)?.setCustomValidity(message);
    set("platforms", data.getAll("platforms").length ? "" : "Choose at least one platform");
    const niches = data.getAll("niches").length;
    set("niches", !niches ? "Choose your brand's niche" : niches > MAX_NICHES ? `Choose up to ${MAX_NICHES} niches` : "");
    const min = num(data, "minSeconds"), max = num(data, "maxSeconds");
    set("maxSeconds", min !== null && max !== null && max < min ? "The longest length must be at least the shortest" : "");
    const countries = data.getAll("countries").length + words(String(data.get("otherCountries") || "")).length;
    set("countries", data.get("worldwide") === "on" || countries ? "" : "Choose the countries creators can apply from, or open it worldwide");
    set("otherCountries", words(String(data.get("otherCountries") || "")).every(code => /^[A-Za-z]{2}$/.test(code)) ? "" : "Use two-letter country codes, like SE, PL");
    const reuse = ["usageOrganic", "usagePaid", "usageWhitelisting"].some(name => data.get(name) === "on"), duration = String(data.get("usageDuration") || "");
    set("usageDuration", !duration ? "" : reuse && duration === "none" ? "Say how long you'll use the content" : !reuse && duration !== "none" ? "Choose organic or paid usage, or \"No brand usage\"" : "");
  }

  // Validate one step's visible fields; show the browser's message on the first invalid one.
  function validStep(index: number, report = true) {
    crossChecks();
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
    setState("saving"); setError("");
    try {
      const response = await fetch("/api/job-board/submissions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(structuredBody(new FormData(event.currentTarget))) });
      const result = await response.json();
      if (!response.ok) {
        if (typeof result.field === "string") go(STEP_OF(result.field));
        throw new Error(result.error || "Submission failed");
      }
      setJobId(typeof result.id === "string" ? result.id : "");
      setState("success");
    } catch (error) { setState("idle"); setError(error instanceof Error ? error.message : "Please try again"); }
  }

  if (state === "success") return <div role="status" className="mx-auto max-w-2xl rounded-[28px] border border-peach-200 bg-surface p-7 text-center shadow-warm sm:p-10">
    <span aria-hidden="true" className="mx-auto mb-5 flex size-[72px] items-center justify-center rounded-full bg-gradient-to-br from-sun via-coral-dark to-rose text-white shadow-[0_12px_30px_rgba(255,122,104,0.35)]"><Check size={34} strokeWidth={2.6} /></span>
    <h2 ref={revealSuccess} tabIndex={-1} style={{ outline: "none" }} className="mb-3 text-[clamp(2rem,4vw,2.6rem)] leading-tight">Your job is in the review queue.</h2>
    <p className="mx-auto mb-7 max-w-md text-warm-gray-600">It will appear in the feed after it passes our daily agent review. There’s no posting fee.</p>
    {jobId && <div className="mb-7 rounded-3xl bg-gradient-to-r from-glow-sun to-glow-peach p-6 text-left"><h3 className="font-[family-name:var(--font-body)] text-lg font-semibold">Want more creators to see it?</h3><p className="mb-4 mt-1.5 text-sm text-warm-gray-700">Feature this listing to pin it above other jobs for {FEATURED_DAYS} days with a Featured badge. The {FEATURED_DAYS} days start when it’s published, and if it isn’t approved you’re refunded automatically.</p><FeatureButton jobId={jobId} /><div className="mt-5 flex flex-wrap gap-4 border-t border-peach-300/50 pt-5"><UpgradeButton jobId={jobId} kind="highlight" /><UpgradeButton jobId={jobId} kind="bump" /></div><p className="mt-3 text-xs text-warm-gray-600">Add-ons also start when the listing is published and are refunded if it isn’t approved.</p></div>}
    <a href="/jobs" className="inline-flex min-h-11 items-center font-semibold text-clay underline-offset-4 hover:underline">Back to opportunities</a>
  </div>;

  const unitText = PAY_UNIT_LABELS[preview.payUnit as keyof typeof PAY_UNIT_LABELS] || "";
  const previewPay = cashRequired ? `${preview.currency} ${preview.payAmount || "—"} ${unitText}`
    : payType === "performance_only" ? (preview.payUpTo ? `Up to ${preview.currency} ${preview.payUpTo} ${unitText}` : PAY_LABELS[payType])
    : payType === "affiliate" ? `${preview.commissionPercent || "—"}% commission` : PAY_LABELS[payType];

  return <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-10">
    <div ref={topRef} className="min-w-0 scroll-mt-24">
      <ol aria-label="Steps" className="mb-5 grid grid-cols-3 gap-2 sm:gap-3">
        {STEPS.map((name, index) => {
          const current = index === step, done = !current && (index < step || index < reached);
          return <li key={name}>
            <button type="button" disabled={index > reached} onClick={() => go(index)} aria-current={current ? "step" : undefined} className="flex w-full items-center gap-2.5 rounded-xl py-1.5 text-left disabled:cursor-not-allowed">
              <span aria-hidden="true" className={`flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold sm:size-9 ${current ? "primary-action shadow-[0_6px_16px_rgba(255,107,149,0.3)]" : done ? "bg-butter text-amber-deep" : "border-[1.5px] border-field-line bg-surface text-warm-gray-500"}`}>{done ? <Check size={15} strokeWidth={2.8} /> : index + 1}</span>
              <span className="min-w-0 leading-tight max-sm:sr-only"><span className="block text-xs text-warm-gray-600">Step {index + 1}</span><span className={`block truncate text-sm font-semibold ${current || done ? "text-warm-gray-900" : "text-warm-gray-500"}`}>{name}</span></span>
            </button>
            <span aria-hidden="true" className="mt-2 block h-1 overflow-hidden rounded-full bg-peach-200/70"><span className={`block h-full rounded-full bg-gradient-to-r from-sun via-coral-dark to-rose transition-[width] duration-300 ${index < step ? "w-full" : current ? "w-1/2" : "w-0"}`} /></span>
          </li>;
        })}
      </ol>
      <p className="mb-4 text-sm font-semibold text-warm-gray-800 sm:hidden">Step {step + 1} of 3 · {STEPS[step]}</p>

      <form ref={formRef} noValidate onSubmit={submit} onKeyDown={event => { if (event.key === "Enter" && step < STEPS.length - 1 && (event.target as HTMLElement).tagName === "INPUT") { event.preventDefault(); next(); } }} onChange={event => { const target = event.target as unknown as HTMLSelectElement; if (target.tagName === "SELECT" && target.name in preview) setPreview(value => ({ ...value, [target.name]: target.value })); }} onInput={event => { const target = event.target as HTMLInputElement; if (target.name in preview) setPreview(value => ({ ...value, [target.name]: target.value })); if (target.getAttribute("aria-invalid") === "true" && target.checkValidity()) target.setAttribute("aria-invalid", "false"); }} className="rounded-[28px] border border-peach-200 bg-surface p-5 shadow-warm sm:p-9">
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
          <label className={label}>Brand website<input name="companyWebsite" type="url" inputMode="url" required maxLength={2000} placeholder="https://glowlab.com" className={input} /><span className={hint}>Creators see your brand name; we use the website to check the listing.</span></label>
          <fieldset><legend className={`${label} mb-2`}>Your niche <span className="font-normal text-warm-gray-600">(up to {MAX_NICHES})</span></legend>
            <div className="flex flex-wrap gap-2">{NICHES.map(niche => <label key={niche} className={check}><input type="checkbox" name="niches" value={niche} className="size-4 accent-coral-dark" />{TAG_INFO[niche].label}</label>)}</div>
            <span className={hint}>Creators browse jobs by niche, and get alerts for theirs.</span>
          </fieldset>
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
              {SUBMIT_PAY_TYPES.map(type => <label key={type} className="flex cursor-pointer items-center gap-3.5 rounded-2xl border-2 border-peach-200 bg-surface p-4 hover:border-peach-300 has-[:checked]:border-coral-dark has-[:checked]:bg-gradient-to-br has-[:checked]:from-chosen-from has-[:checked]:to-chosen-to has-[:checked]:shadow-[0_6px_18px_rgba(255,122,104,0.15)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-rose-deep">
                <input type="radio" name="compensationType" value={type} checked={payType === type} onChange={() => setPayType(type)} className="size-5 shrink-0 accent-coral-dark" />
                <span className="min-w-0"><span className="block text-[15px] font-semibold text-warm-gray-900">{PAY_LABELS[type]}</span><span className="block text-[13px] text-warm-gray-600">{PAY_HINTS[type]}</span></span>
              </label>)}
            </div>
          </fieldset>
          {hasUnit && <div className="grid gap-4 sm:grid-cols-3">
            {cashRequired && <label className={label}>{payType === "mixed" ? "Guaranteed base" : "Guaranteed amount"}<input name="payAmount" required type="number" inputMode="decimal" min="0.01" max="10000000" step="0.01" placeholder="250" className={input} /></label>}
            {payType === "performance_only" && <label className={label}>Up to (optional)<input name="payUpTo" type="number" inputMode="decimal" min="0.01" max="10000000" step="0.01" placeholder="500" className={input} /></label>}
            <label className={label}>Paid<select name="payUnit" defaultValue="per_video" className={input}>{PAY_UNITS.map(unit => <option key={unit} value={unit}>{PAY_UNIT_LABELS[unit]}</option>)}</select></label>
            <label className={label}>Currency<select name="currency" defaultValue="USD" className={input}>{CURRENCIES.map(code => <option key={code}>{code}</option>)}</select></label>
          </div>}
          {payType === "affiliate" && <label className={label}>Commission rate (%)<input name="commissionPercent" required type="number" inputMode="decimal" min="0.1" max="100" step="0.1" placeholder="20" className={input} /><span className={hint}>The rate creators earn on sales through their link or code.</span></label>}
          {["mixed", "performance_only", "affiliate"].includes(payType) && <label className={label}>{payType === "mixed" ? "How the bonus is earned" : payType === "performance_only" ? "How the pay is earned" : "Anything else about the commission (optional)"}
            <textarea name="payVariable" required={payType !== "affiliate"} minLength={payType !== "affiliate" ? 10 : undefined} maxLength={1000} rows={2} placeholder={payType === "affiliate" ? "Paid monthly through PayPal, 30-day cookie." : "$10 per 10,000 views, up to $500 per video."} className={input} /></label>}
          <label className={label}>{payType === "gifted_or_unpaid" ? "What product do creators receive?" : "Payment details (optional)"}
            <textarea name="payNotes" required={payType === "gifted_or_unpaid"} minLength={payType === "gifted_or_unpaid" ? 5 : undefined} maxLength={1000} rows={2} placeholder={payType === "gifted_or_unpaid" ? "Our full skincare set (retail $120)." : "When and how you pay, e.g. within 14 days of approval by PayPal."} className={input} /></label>

          <fieldset className="space-y-4 border-t border-peach-100 pt-6">
            <legend className={`${sub} mb-4`}>Deliverables</legend>
            <div className="grid gap-4 sm:grid-cols-4">
              <label className={label}>Videos<input name="videos" required type="number" inputMode="numeric" min="1" max="500" step="1" placeholder="3" className={input} /></label>
              <label className={label}>How often<select name="videosPer" defaultValue="campaign" className={input}>{VIDEO_PERIODS.map(period => <option key={period} value={period}>{VIDEO_PERIOD_LABELS[period]}</option>)}</select></label>
              <label className={label}>Shortest (sec)<input name="minSeconds" required type="number" inputMode="numeric" min="1" max="600" step="1" placeholder="15" className={input} /></label>
              <label className={label}>Longest (sec)<input name="maxSeconds" required type="number" inputMode="numeric" min="1" max="600" step="1" placeholder="30" className={input} /></label>
            </div>
            <fieldset><legend className={`${label} mb-2`}>Platforms</legend><div className="flex flex-wrap gap-2">{PLATFORMS.map(platform => <label key={platform} className={check}><input type="checkbox" name="platforms" value={platform} className="size-4 accent-coral-dark" />{PLATFORM_LABELS[platform]}</label>)}</div></fieldset>
            <label className={label}>Who posts the videos?<select name="postedFrom" required defaultValue="" className={input}><option value="" disabled>Choose one</option>{POSTED_FROM.map(option => <option key={option} value={option}>{POSTED_FROM_LABELS[option]}</option>)}</select></label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={label}>Rounds of revisions<input name="revisions" required type="number" inputMode="numeric" min="0" max="10" step="1" defaultValue={1} className={input} /></label>
              <label className={label}>Deliver within (days, optional)<input name="deliveryDays" type="number" inputMode="numeric" min="1" max="365" step="1" placeholder="14" className={input} /></label>
            </div>
            <label className={label}>Anything else about the videos (optional)<textarea name="deliverablesNotes" maxLength={1000} rows={2} placeholder="Hook ideas, must-show features, formats." className={input} /></label>
          </fieldset>

          <fieldset className="space-y-4 border-t border-peach-100 pt-6">
            <legend className={`${sub} mb-4`}>Who can apply</legend>
            <label className={check}><input type="checkbox" name="worldwide" checked={worldwide} onChange={event => setWorldwide(event.target.checked)} className="size-4 accent-coral-dark" />Open worldwide</label>
            {!worldwide && <fieldset><legend className={`${label} mb-2`}>Countries</legend><div className="flex flex-wrap gap-2">{COMMON_COUNTRIES.map(code => <label key={code} className={check}><input type="checkbox" name="countries" value={code} className="size-4 accent-coral-dark" />{code}</label>)}</div>
              <label className={`${label} mt-3`}>Other countries (optional)<input name="otherCountries" maxLength={300} placeholder="SE, PL, ZA" className={input} /><span className={hint}>Two-letter country codes, separated by commas.</span></label></fieldset>}
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={label}>Minimum age<input name="minAge" required type="number" inputMode="numeric" min="13" max="99" step="1" defaultValue={18} className={input} /></label>
              <label className={label}>Languages<input name="languages" required maxLength={300} defaultValue="English" placeholder="English, Spanish" className={input} /></label>
            </div>
            <label className={label}>Other requirements (optional)<textarea name="eligibilityNotes" maxLength={1000} rows={2} placeholder="Experience, niche, or equipment you need." className={input} /></label>
          </fieldset>

          <fieldset className="space-y-4 border-t border-peach-100 pt-6">
            <legend className={`${sub} mb-4`}>How you'll use the content</legend>
            <div className="flex flex-wrap gap-2">{[["usageOrganic", "Organic posts on our channels"], ["usagePaid", "Paid ads"], ["usageWhitelisting", "Whitelisting / Spark Ads"], ["usageRaw", "Raw footage included"]].map(([name, text]) => <label key={name} className={check}><input type="checkbox" name={name} className="size-4 accent-coral-dark" />{text}</label>)}</div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={label}>For how long<select name="usageDuration" required defaultValue="" className={input}><option value="" disabled>Choose one</option>{USAGE_DURATIONS.map(duration => <option key={duration} value={duration}>{USAGE_DURATION_LABELS[duration]}</option>)}</select></label>
              <label className={label}>Exclusivity (days, optional)<input name="exclusivityDays" type="number" inputMode="numeric" min="1" max="3650" step="1" placeholder="None" className={input} /></label>
            </div>
            <label className={label}>Anything else about usage (optional)<textarea name="usageNotes" maxLength={1000} rows={2} placeholder="Channels, regions, or approvals." className={input} /></label>
          </fieldset>
        </fieldset>

        <fieldset ref={el => { steps.current[2] = el; }} hidden={step !== 2} className="min-w-0 space-y-6">
          <legend className="mb-6 font-[family-name:var(--font-body)] text-xl font-semibold text-warm-gray-900">How creators apply</legend>
          <label className={label}>Application destination<input name="applicationUrl" type="url" inputMode="url" required maxLength={2000} placeholder="https://yourbrand.com/apply" className={input} /></label>
          <div>
            <label className={label}>Closing date (end of day, UTC)<input ref={closing} name="closingDate" type="date" required className={input} /></label>
            <div className="mt-2.5 flex flex-wrap gap-2" aria-label="Closing date shortcuts">{DATE_CHIPS.map(([text, days]) => <button key={text} type="button" onClick={() => setClosingIn(days)} className={chip}>{text}</button>)}</div>
          </div>
          <details className="group rounded-2xl bg-tint px-5 py-4">
            <summary className="flex min-h-8 cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-warm-gray-900 [&::-webkit-details-marker]:hidden">
              <span>Also accept applications by email <span className="font-normal text-warm-gray-600">(optional)</span></span><ChevronDown size={16} aria-hidden="true" className="shrink-0 transition-transform group-open:rotate-180" />
            </summary>
            <label className={`${label} mt-4`}>Application email<input name="applicationEmail" type="email" maxLength={254} placeholder="casting@brand.com" className={input} /><span className={hint}>Provide this only if you accept creator applications by email. After review, applicants can send their profile and message here through ugc.community.</span></label>
          </details>
          <p className="text-sm text-warm-gray-600">We’ll review the listing before publication. Your contact email stays private. Email-enabled listings support quick apply; otherwise applications go to your original destination.</p>
        </fieldset>

        {error && <p role="alert" className="mt-6 rounded-2xl bg-error-soft px-4 py-3 text-sm font-medium text-error">{error}</p>}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-peach-100 pt-6">
          <button type="button" onClick={() => go(step - 1)} className={`inline-flex min-h-12 items-center rounded-full border-[1.5px] border-field-line bg-surface px-5 font-medium text-warm-gray-700 hover:bg-peach-100 ${step === 0 ? "invisible" : ""}`}>← Back</button>
          <span className="text-[13px] text-warm-gray-600 max-sm:hidden">All fields required unless marked optional</span>
          {step < STEPS.length - 1
            ? <button type="button" onClick={next} className="primary-action inline-flex min-h-13 items-center rounded-full px-8 text-base font-semibold shadow-[0_10px_26px_rgba(255,107,149,0.3)]">Continue →</button>
            : <button disabled={state === "saving"} className="primary-action inline-flex min-h-13 items-center rounded-full px-8 text-base font-semibold shadow-[0_10px_26px_rgba(255,107,149,0.3)] disabled:opacity-50">{state === "saving" ? "Submitting…" : "Submit job for free"}</button>}
        </div>
      </form>
    </div>

    <aside aria-label="Listing preview" className="space-y-4 lg:sticky lg:top-28">
      <p className="flex items-center gap-2 text-[13px] font-semibold text-warm-gray-600"><span aria-hidden="true" className="size-2 rounded-full bg-sun" />Live preview · how creators see it</p>
      <div className="rounded-3xl border border-peach-200 bg-surface p-5 shadow-[0_14px_40px_rgba(255,122,104,0.12)]">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-butter text-base font-bold text-amber-deep">{(preview.company.trim() || "B").charAt(0).toUpperCase()}</span>
          <div className="min-w-0"><p className="truncate text-[13px] text-warm-gray-600">{preview.company || "Your brand"}</p><p className="break-words font-semibold leading-snug text-warm-gray-900">{preview.title || "Your job title shows here"}</p></div>
        </div>
        <p className="mt-4 font-[family-name:var(--font-display)] text-[28px] leading-none text-warm-gray-900">{previewPay}</p>
        <p className="mt-1 text-xs text-warm-gray-600">{PAY_LABELS[payType]}</p>
        <div className="mt-4 border-t border-dashed border-peach-300/70 pt-3.5"><span className="text-xs text-warm-gray-600">Goes live after review</span></div>
      </div>
      <ul className="space-y-2.5 rounded-3xl bg-peach-100/80 p-5 text-sm text-warm-gray-700 max-lg:hidden">
        {["Free to post", "Reviewed before it goes live", "Your contact email stays private"].map(item => <li key={item} className="flex items-center gap-2.5"><Check size={15} aria-hidden="true" className="shrink-0 text-clay" />{item}</li>)}
      </ul>
    </aside>
  </div>;
}
