"use client";
import { AlertCircle, Check, Lock } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { PAY_LABELS } from "@/lib/job-board/display";
import {
  COMMON_COUNTRIES, CURRENCIES, PAY_UNITS, PAY_UNIT_LABELS, PLATFORMS, PLATFORM_LABELS, POSTED_FROM, POSTED_FROM_LABELS,
  SUBMIT_PAY_TYPES, USAGE_DURATIONS, USAGE_DURATION_LABELS, VIDEO_PERIODS, VIDEO_PERIOD_LABELS,
} from "@/lib/job-board/structured-terms";
import { PayType } from "./pay-type";
import { openFeaturedCheckout, trackOfferClick } from "./feature-button";
import { Submitted, type FeaturedOutcome } from "./submitted";
import { FEATURED_DAYS, FEATURED_SPOTS, priceLabel } from "@/lib/job-board/featured-terms";
import { MAX_NICHES, NICHES, TAG_INFO } from "@/lib/job-board/tags";
import { cadenceMismatch } from "@/lib/job-board/cadence";
import { basePayTip, statesPay, titlePay, withPay } from "@/lib/job-board/listing-tips";
import { track } from "@/lib/analytics/client";
import { Spinner } from "./apply-panels";
import { LogoField } from "./logo-field";
import { CompanyLogo } from "./company-logo";
import { ConfirmEmail, UnconfirmedEmails } from "./confirm-email";
import { EXAMPLE_VIDEO_LIMITS, exampleVideoProblem } from "@/lib/job-board/example-videos-shared";

const STEPS = ["The brief", "Pay & terms", "How to apply"] as const;
const PAY_HINTS: Record<string, string> = {
  cash: "A fixed amount, guaranteed",
  mixed: "Guaranteed base plus a bonus",
  performance_only: "Depends on views or results",
  affiliate: "Commission on sales",
  gifted_or_unpaid: "Product only, no cash",
};
const DATE_CHIPS = [["2 weeks", 14], ["30 days", 30], ["60 days", 60]] as const;
// Brands kept missing the empty closing date and had to submit twice, so it starts 30 days out.
const DEFAULT_CLOSING_DAYS = 30;
const DRAFT_KEY = "ugc.post-job.draft";
/** When this device last saved its draft (epoch ms), to pick the newer of it and the account's server draft. */
const DRAFT_AT_KEY = "ugc.post-job.draft.at";
/** How long typing has to pause before the draft goes to the server. */
const SERVER_SAVE_DELAY = 3000;

// Canvas controls: 40px fields, 6px corners, hairline borders, a red ring when invalid.
const input = "mt-1.5 block w-full rounded-[6px] border border-field-line bg-surface px-3 py-2 text-base text-warm-gray-900 placeholder:text-warm-gray-500 hover:border-field-line-strong focus:border-field-line-strong min-h-10 aria-[invalid=true]:border-[#E5484D] aria-[invalid=true]:shadow-[0_0_0_3px_rgba(229,72,77,0.12)]";
const label = "block text-sm font-medium text-warm-gray-900";
const hint = "mt-1.5 block text-[13px] font-normal text-warm-gray-600";
const check = "inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-field-line bg-surface px-3.5 text-sm text-warm-gray-900 hover:border-field-line-strong has-[:checked]:border-peach-line has-[:checked]:bg-peach-100 has-[[aria-invalid=true]]:border-[#E5484D]";
const section = "space-y-4 border-t border-field-line pt-6";
const sectionTitle = "mb-4 text-base font-semibold text-warm-gray-900";
const secondary = "inline-flex h-11 items-center justify-center gap-2 rounded-[8px] border border-field-line bg-surface px-4 text-sm font-medium text-warm-gray-900 hover:bg-peach-100 disabled:opacity-50";
// An amber advisory, as for the cadence hint: a suggestion, never an error.
const tip = "flex items-start gap-2 rounded-[8px] border border-[#F6DDA8] bg-[#FFF8EC] px-3 py-2.5 text-[13px] text-[#7A4A00] dark:border-[#4A3A14] dark:bg-[#2A2210] dark:text-[#FCD34D]";
const primary = "primary-action inline-flex h-11 items-center justify-center gap-2 rounded-[8px] px-[18px] text-[15px] font-semibold";

// The checklist under the preview: which fields belong to each required part of a listing.
const PARTS: [string, RegExp][] = [
  ["Compensation", /^(compensationType|pay|currency|commissionPercent)/],
  ["Deliverables", /^(videos|minSeconds|maxSeconds|platforms|postedFrom|revisions|deliveryDays|deliverablesNotes)/],
  ["Eligibility", /^(worldwide|countries|otherCountries|minAge|languages|eligibilityNotes)/],
  ["Usage rights", /^(usage|exclusivityDays)/],
  ["Closing date", /^closingDate$/],
];

const num = (form: FormData, key: string) => { const value = String(form.get(key) || "").trim(); return value ? Number(value) : null; };
const words = (value: string) => value.split(",").map(item => item.trim()).filter(Boolean);
const today = () => new Date().toISOString().slice(0, 10);
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
// Which step holds a server-reported field, so the brand lands where the fix is.
const VIDEO_SLOTS = Array.from({ length: EXAMPLE_VIDEO_LIMITS.max }, (_, index) => index + 1);
const STEP_OF = (field: string) => /^(applicationUrl|applicationEmail|closingAt)/.test(field) ? 2 : /^(pay|deliverables|eligibility|usage)/.test(field) ? 1 : 0;
type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
type Problem = { name: string; message: string };
type Submit = "idle" | "saving" | "failed" | "signed-out" | "success";

// Plain names for each field, so the error summary says what to fix instead of "Please fill out this field."
const NAMES: Record<string, string> = {
  contactEmail: "your work email", company: "the brand or agency", title: "a job title", companyWebsite: "the brand website", description: "what the job is",
  payAmount: "the guaranteed amount", payUpTo: "the most a creator can earn", commissionPercent: "the commission rate", payVariable: "how the pay is earned", payNotes: "the product creators receive",
  videos: "how many videos", minSeconds: "the shortest length", maxSeconds: "the longest length", platforms: "at least one platform", postedFrom: "who posts the videos",
  revisions: "the rounds of revisions", deliveryDays: "the delivery time", countries: "the countries creators can apply from", otherCountries: "the other countries",
  minAge: "a minimum age", languages: "the languages", usageDuration: "how long you'll use the content", exclusivityDays: "the exclusivity period",
  ...Object.fromEntries(VIDEO_SLOTS.flatMap(slot => [[`exampleVideo${slot}`, "the example video link"], [`exampleVideoNote${slot}`, "the note on the example video"]])),
  applicationUrl: "your application page", applicationEmail: "the email where applications go", closingDate: "a closing date",
};
function messageFor(field: Field) {
  const what = NAMES[field.name] || "this field", v = field.validity;
  if (v.customError) return field.validationMessage;
  if (v.valueMissing) return `${field instanceof HTMLSelectElement || field.type === "date" || field.type === "checkbox" ? "Choose" : "Add"} ${what}`;
  if (v.typeMismatch) return field.type === "email" ? `Use a full email address for ${what}, like you@brand.com` : `Use a full web address for ${what}, starting with https://`;
  if (v.rangeUnderflow || v.rangeOverflow) return field.type === "date" ? "Pick a closing date in the future" : `Use a number from ${field.getAttribute("min")} to ${field.getAttribute("max")} for ${what}`;
  if (v.stepMismatch || v.badInput) return `Use a number for ${what}`;
  if (v.tooShort) return `Say a little more about ${what} (at least ${field.getAttribute("minlength")} characters)`;
  if (v.tooLong) return `Shorten ${what}`;
  return field.validationMessage;
}

/** The JSON the submissions API expects, built from the form's fields. */
function structuredBody(form: FormData) {
  const value = (key: string) => String(form.get(key) || "").trim();
  const all = (key: string) => form.getAll(key).map(String);
  const type = value("compensationType");
  const guaranteed = type === "cash" || type === "mixed";
  const countries = [...new Set([...all("countries"), ...words(value("otherCountries")).map(code => code.toUpperCase())])];
  return {
    contactEmail: value("contactEmail"), company: value("company"), companyWebsite: value("companyWebsite"), companyLogo: value("companyLogo"), title: value("title"), description: value("description"),
    exampleVideos: VIDEO_SLOTS.map(slot => ({ url: value(`exampleVideo${slot}`), note: value(`exampleVideoNote${slot}`) })).filter(video => video.url),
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

function ErrorIcon() { return <AlertCircle size={14} aria-hidden="true" className="shrink-0" />; }

/** `initialDraft`: fields to start from instead of a saved draft, e.g. when posting a closed listing again. */
/** `edit`: the fields change this listing instead of posting a new one: a live one after review, a `pending` one right away. */
/** `accountEmail`: the signed-in poster's email, the default address for quick-apply applications. */
/** `featured`: today's Featured price. Set for a new listing, it adds the Standard or Featured choice to the last step. */
export function SubmissionForm({ initialDraft, savedDraft, changes, edit, accountEmail = "", featured }: { featured?: { cents: number; full: boolean }; initialDraft?: [string, string][]; savedDraft?: { fields: [string, string][]; updatedAt: string }; changes?: { jobId: string; questions: { field: string; message: string }[]; expiresAt: string }; edit?: { jobId: string; pending?: boolean }; accountEmail?: string } = {}) {
  const [state, setState] = useState<Submit>("idle"), [error, setError] = useState(""), [jobId, setJobId] = useState("");
  const [payType, setPayType] = useState("cash");
  const [step, setStep] = useState(0), [reached, setReached] = useState(0);
  const [preview, setPreview] = useState({ company: "", title: "", payAmount: "", payUpTo: "", commissionPercent: "", payUnit: "per_video", currency: "USD", description: "", videos: "", videosPer: "campaign", minSeconds: "", maxSeconds: "" });
  const [worldwide, setWorldwide] = useState(false);
  // How creators apply: quick apply on ugc.community (the default since 2026-12-17) or the brand's own page.
  const [applyMethod, setApplyMethod] = useState<"quick" | "link">("quick");
  // The addresses as typed, for the "does this get your mail?" step under each field.
  const [emails, setEmails] = useState({ contactEmail: "", applicationEmail: "" });
  const applicationEmailRef = useRef<HTMLInputElement>(null);
  // Where it shows in the feed: Standard (free, always the default) or Featured, paid right after submitting.
  const [reach, setReach] = useState<"standard" | "featured">("standard");
  const [price, setPrice] = useState(featured), [outcome, setOutcome] = useState<FeaturedOutcome>(), [paying, setPaying] = useState(false);
  const pinned = Boolean(price && !price.full && reach === "featured");
  const [logo, setLogo] = useState("");
  // Example video rows: one to start, another each time the brand asks, up to the limit.
  const [videoRows, setVideoRows] = useState(1);
  const logoTouched = useRef(false);
  const [problems, setProblems] = useState<Problem[]>([]), [showSummary, setShowSummary] = useState(false);
  const [parts, setParts] = useState<Record<string, boolean>>({});
  const [saved, setSaved] = useState(false), [submittedAt, setSubmittedAt] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  // A new listing's draft is also kept on the server (lib/job-board/post-drafts.ts): it opens on any device, and a
  // draft left for a day gets one reminder email. Listings posted again or being fixed stay on this device only.
  const syncs = !initialDraft && !changes;
  const serverTimer = useRef<ReturnType<typeof setTimeout> | null>(null), serverSent = useRef("");
  const topRef = useRef<HTMLDivElement>(null);
  const summaryRef = useRef<HTMLElement>(null);
  const steps = useRef<(HTMLFieldSetElement | null)[]>([]);
  const closing = useRef<HTMLInputElement>(null);
  const cashRequired = ["cash", "mixed"].includes(payType);
  const hasUnit = ["cash", "mixed", "performance_only"].includes(payType);
  // The brief's posting rate ("1-2 TikToks a day") against the deliverables, so per-video pay isn't overstated.
  const cadence = cadenceMismatch(preview.description, Number(preview.videos), preview.videosPer as (typeof VIDEO_PERIODS)[number]);
  const errorFor = (name: string) => problems.find(problem => problem.name === name)?.message;
  // Nudges from how listings did in the feed (lib/job-board/listing-tips.ts): guaranteed pay, and the pay in the title.
  const payTip = basePayTip(payType);
  const suggestedPay = cashRequired ? titlePay(preview.payAmount, preview.payUnit, preview.currency) : null;
  const suggestedTitle = suggestedPay && preview.title.trim() && !statesPay(preview.title) ? withPay(preview.title, suggestedPay) : null;
  const [editedLive, setEditedLive] = useState(true);
  const [restoring, setRestoring] = useState<{ values: Map<string, string[]>; fromServer: boolean } | null>(null);
  const tipsShown = useRef(new Set<string>());
  useEffect(() => {
    const showing = [payTip && step === 1 && "base_pay", suggestedTitle && step === 1 && "pay_in_title"].filter(Boolean) as ("base_pay" | "pay_in_title")[];
    for (const tip of showing) if (!tipsShown.current.has(tip)) { tipsShown.current.add(tip); track("listing_tip", { tip, action: "shown" }); }
  }, [payTip, suggestedTitle, step]);

  // The price moves with demand, and the form can stay open for a while: read it again on the step that shows it.
  useEffect(() => {
    if (!featured || step !== STEPS.length - 1) return;
    let live = true;
    fetch("/api/job-board/featured", { cache: "no-store" }).then(response => response.ok ? response.json() : null)
      .then((now: { cents?: number; spotsLeft?: number } | null) => { if (live && typeof now?.cents === "number") setPrice({ cents: now.cents, full: now.spotsLeft === 0 }); }).catch(() => {});
    return () => { live = false; };
  }, [featured, step]);

  // Coming back from Stripe with the browser's Back button can restore this page as it was left, mid-submit. The address
  // already points at the posted listing (see submit), so load that instead of a form that would post it twice.
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => { if (event.persisted && new URLSearchParams(window.location.search).has("posted")) window.location.reload(); };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);

  // Bring back a draft saved on this device (for example after signing in again).
  useEffect(() => {
    const form = formRef.current;
    let draft: [string, string][] | null = null;
    let fromServer = false;
    if (initialDraft) draft = initialDraft;
    else try { draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null"); } catch { /* no draft */ }
    // The server draft wins when it's newer than this device's (or this device has none).
    if (!initialDraft && savedDraft) {
      let localAt = 0;
      try { localAt = Number(localStorage.getItem(DRAFT_AT_KEY)) || 0; } catch { /* storage blocked */ }
      if (!Array.isArray(draft) || Date.parse(savedDraft.updatedAt) > localAt) { draft = savedDraft.fields; fromServer = true; }
    }
    // Without a draft, still tick the parts that start filled in (the default closing date).
    if (!form || !Array.isArray(draft)) { refreshParts(); return; }
    const values = new Map<string, string[]>();
    for (const [name, value] of draft) values.set(name, [...(values.get(name) || []), value]);
    const type = values.get("compensationType")?.[0];
    if (type) setPayType(type);
    setWorldwide(values.get("worldwide")?.[0] === "on");
    // Drafts from before the choice existed: an email means quick apply, a link alone means the brand's own page.
    const method = values.get("applyMethod")?.[0];
    setApplyMethod(method === "link" || method === "quick" ? method : !values.get("applicationEmail")?.[0] && values.get("applicationUrl")?.[0] ? "link" : "quick");
    if (values.get("reach")?.[0] === "featured") setReach("featured");
    setLogo(values.get("companyLogo")?.[0] || "");
    setVideoRows(Math.max(1, ...VIDEO_SLOTS.filter(slot => values.get(`exampleVideo${slot}`)?.[0] || values.get(`exampleVideoNote${slot}`)?.[0])));
    setRestoring({ values, fromServer });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Fill in the fields once the choices above are on the page: some fields depend on the pay type, and saving or checking
  // the form any earlier would miss the controlled ones (worldwide, where it shows in the feed).
  useEffect(() => {
    const form = formRef.current;
    if (!form || !restoring) return;
    const { values, fromServer } = restoring;
    for (const field of form.querySelectorAll<Field>("input[name], textarea[name], select[name]")) {
      const saved = values.get(field.name);
      if (!saved || field.name === "compensationType" || field.name === "worldwide" || field.name === "companyLogo" || field.name === "applyMethod" || field.name === "reach") continue;
      // An empty application email in an older draft would wipe the prefilled account email.
      if (field.name === "applicationEmail" && !saved[0]) continue;
      // An empty closing date in an older draft would wipe the default.
      if (field.name === "closingDate" && !saved[0]) continue;
      if (field instanceof HTMLInputElement && (field.type === "checkbox" || field.type === "radio")) field.checked = saved.includes(field.value);
      else field.value = saved[0];
    }
    const data = new FormData(form);
    setPreview(current => Object.fromEntries(Object.keys(current).map(key => [key, String(data.get(key) ?? (current as Record<string, string>)[key])])) as typeof current);
    // A listing being posted again becomes this device's draft, so "Draft saved" is true and a reload keeps it.
    // A server draft is copied to this device without saving it back, so opening the page doesn't count as an edit.
    if (initialDraft) saveDraft(); else if (fromServer) saveDraft(false); else setSaved(true);
    serverSent.current = JSON.stringify(draftPairs());
    // Mark the fields the reviewer asked about.
    for (const question of changes?.questions || []) for (const field of form.querySelectorAll<Field>(`[name="${question.field}"]`)) { field.style.outline = "2px solid #D9A24A"; field.style.outlineOffset = "2px"; field.dataset.asked = "true"; }
    refreshParts();
    // Unlock every step the draft already completes, so the brand can jump straight to where they left off.
    let done = 0;
    while (done < STEPS.length - 1 && fieldsOf(done).every(field => field.checkValidity())) done++;
    setReached(done);
  }, [restoring]); // eslint-disable-line react-hooks/exhaustive-deps

  // The logo lives in state (a hidden field), so changing it doesn't fire the form's change events: save the draft here.
  useEffect(() => { if (logoTouched.current) saveDraft(); }, [logo]);
  function changeLogo(file: string) { logoTouched.current = true; setLogo(file); }

  function draftPairs() {
    const form = formRef.current;
    return form ? [...new FormData(form)].map(([name, value]) => [name, String(value)]) : [];
  }

  function saveDraft(toServer = true) {
    // An edit isn't kept as this device's draft: "Post a job" would open it and post the listing twice.
    if (!formRef.current || edit) return;
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draftPairs())); localStorage.setItem(DRAFT_AT_KEY, String(Date.now())); setSaved(true); } catch { /* storage full or blocked */ }
    if (!toServer || !syncs) return;
    if (serverTimer.current) clearTimeout(serverTimer.current);
    serverTimer.current = setTimeout(() => sendDraft(), SERVER_SAVE_DELAY);
  }

  /** Sends the draft to the server if it changed since the last send. keepalive lets it finish while the page closes. */
  function sendDraft(keepalive = false) {
    if (serverTimer.current) { clearTimeout(serverTimer.current); serverTimer.current = null; }
    const body = JSON.stringify(draftPairs());
    if (!syncs || body === "[]" || body === serverSent.current) return;
    serverSent.current = body;
    fetch("/api/job-board/post-drafts", { method: "POST", headers: { "Content-Type": "application/json" }, body: `{"fields":${body}}`, keepalive })
      .then(response => { if (!response.ok) serverSent.current = ""; }, () => { serverSent.current = ""; });
  }

  // Leaving or hiding the page sends a pending draft right away instead of waiting for the timer.
  useEffect(() => {
    if (!syncs) return;
    const flush = () => { if (serverTimer.current) sendDraft(true); };
    const hidden = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", hidden);
    return () => { window.removeEventListener("pagehide", flush); document.removeEventListener("visibilitychange", hidden); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Rules the browser can't express on one input: checkbox groups and fields that depend on each other.
  function crossChecks() {
    const form = formRef.current;
    if (!form) return;
    const data = new FormData(form);
    const set = (name: string, message: string) => form.querySelector<Field>(`[name="${name}"]`)?.setCustomValidity(message);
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
    for (const slot of VIDEO_SLOTS) {
      const url = String(data.get(`exampleVideo${slot}`) || ""), note = String(data.get(`exampleVideoNote${slot}`) || "").trim();
      set(`exampleVideo${slot}`, !url.trim() && note ? "Add the video link for this note" : exampleVideoProblem(url));
    }
    const date = String(data.get("closingDate") || "");
    set("closingDate", date && date < today() ? "Pick a closing date in the future" : "");
  }

  function fieldsOf(index: number) { return [...(steps.current[index]?.querySelectorAll<Field>("input[name], textarea[name], select[name]") || [])]; }

  /** One message per invalid field name in a step, in page order. */
  function problemsIn(index: number) {
    const found: Problem[] = [];
    for (const field of fieldsOf(index)) {
      const valid = field.checkValidity();
      field.setAttribute("aria-invalid", String(!valid));
      if (!valid && !found.some(problem => problem.name === field.name)) found.push({ name: field.name, message: messageFor(field) });
    }
    return found;
  }

  function refreshParts() {
    const form = formRef.current;
    if (!form) return;
    crossChecks();
    const data = new FormData(form), contactEmail = String(data.get("contactEmail") || ""), applicationEmail = String(data.get("applicationEmail") || "");
    setEmails(current => current.contactEmail === contactEmail && current.applicationEmail === applicationEmail ? current : { contactEmail, applicationEmail });
    const fields = [...form.querySelectorAll<Field>("input[name], textarea[name], select[name]")];
    setParts(Object.fromEntries(PARTS.map(([part, pattern]) => [part, fields.filter(field => pattern.test(field.name)).every(field => field.checkValidity())])));
  }

  function validStep(index: number) {
    crossChecks();
    const found = problemsIn(index);
    setProblems(found); setShowSummary(found.length > 0);
    if (found.length) requestAnimationFrame(() => { summaryRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }); summaryRef.current?.focus({ preventScroll: true }); });
    return !found.length;
  }
  function go(index: number) {
    setStep(index); setShowSummary(false);
    requestAnimationFrame(() => topRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
  }
  function next() {
    if (!validStep(step)) return;
    const target = Math.min(step + 1, STEPS.length - 1);
    setReached(value => Math.max(value, target));
    setProblems([]);
    go(target);
  }
  /** The step under an email field. An address the live listing already uses isn't asked for again. */
  function confirmStep(name: "contactEmail" | "applicationEmail") {
    const lower = (value: string) => value.trim().toLowerCase(), email = emails[name];
    const kept = edit && !edit.pending && !changes && initialDraft?.some(([field, value]) => /^(contact|application)Email$/.test(field) && lower(value) === lower(email));
    if (!email || kept) return null;
    return <ConfirmEmail email={email} onUseAccount={accountEmail && !/placeholder\.invalid$/i.test(accountEmail) && lower(accountEmail) !== lower(email) ? () => {
      const field = formRef.current?.querySelector<HTMLInputElement>(`[name="${name}"]`);
      if (!field) return;
      field.value = accountEmail;
      saveDraft(); refreshParts(); recheck(field);
    } : undefined} />;
  }
  function focusField(name: string) {
    const field = formRef.current?.querySelector<Field>(`[name="${name}"]`);
    field?.scrollIntoView({ block: "center", behavior: "smooth" });
    field?.focus({ preventScroll: true });
  }
  /** Switch a commission or view-based listing to base + bonus, keeping the commission as the bonus. */
  function addBasePay() {
    const form = formRef.current, from = payType;
    const commission = form ? String(new FormData(form).get("commissionPercent") || "").trim() : "";
    track("listing_tip", { tip: "base_pay", action: "used" });
    setPayType("mixed");
    requestAnimationFrame(() => {
      const bonus = form?.querySelector<HTMLTextAreaElement>('[name="payVariable"]');
      if (bonus && !bonus.value.trim() && from === "affiliate" && commission) bonus.value = `${commission}% commission on sales through your link or code.`;
      form?.querySelector<HTMLInputElement>('[name="payAmount"]')?.focus();
      saveDraft(); refreshParts();
    });
  }
  function applyPayInTitle(title: string) {
    const field = formRef.current?.querySelector<HTMLInputElement>('[name="title"]');
    if (!field) return;
    field.value = title;
    setPreview(value => ({ ...value, title }));
    track("listing_tip", { tip: "pay_in_title", action: "used" });
    saveDraft(); refreshParts();
  }
  function setClosingIn(days: number) {
    if (!closing.current) return;
    closing.current.value = inDays(days);
    closing.current.setCustomValidity("");
    closing.current.setAttribute("aria-invalid", "false");
    setProblems(current => current.filter(problem => problem.name !== "closingDate"));
    saveDraft(); refreshParts();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    crossChecks();
    const firstInvalid = STEPS.findIndex((_, index) => fieldsOf(index).some(field => !field.checkValidity()));
    if (firstInvalid !== -1) { setStep(firstInvalid); requestAnimationFrame(() => validStep(firstInvalid)); return; }
    setState("saving"); setError("");
    // The submission closes the server draft; a late draft save must not reopen it.
    if (serverTimer.current) { clearTimeout(serverTimer.current); serverTimer.current = null; }
    try {
      const response = await fetch("/api/job-board/submissions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...structuredBody(new FormData(event.currentTarget)), ...(edit ? { editJobId: edit.jobId } : changes ? { resubmitJobId: changes.jobId } : {}) }) });
      const result = await response.json().catch(() => ({})) as { id?: string; error?: string; field?: string; live?: boolean };
      if (response.status === 401) { saveDraft(); setState("signed-out"); return; }
      if (response.status >= 500) { setState("failed"); return; }
      if (!response.ok) {
        if (typeof result.field === "string") go(STEP_OF(result.field));
        setState("idle"); setError(result.error || "Please check the form and try again"); return;
      }
      const id = typeof result.id === "string" ? result.id : "";
      setJobId(id); setEditedLive(result.live !== false);
      setSubmittedAt(new Date().toISOString());
      if (!edit) try { localStorage.removeItem(DRAFT_KEY); localStorage.removeItem(DRAFT_AT_KEY); } catch { /* ignore */ }
      // The listing is saved from here on: whatever happens at checkout, it stays in review as a free one.
      if (id && pinned && price) {
        setPaying(true);
        trackOfferClick(id, false, false, undefined, true);
        const checkout = await openFeaturedCheckout(id, price.cents);
        if (checkout.url) {
          window.history.replaceState(null, "", `/post-job?posted=${encodeURIComponent(id)}&featured=cancelled`);
          window.location.assign(checkout.url);
          return;
        }
        setOutcome({ status: "unpaid", cents: checkout.cents ?? price.cents, full: Boolean(checkout.full), message: checkout.error });
      }
      setState("success");
      window.scrollTo({ top: 0 });
    } catch { setState("failed"); }
  }

  const unitText = PAY_UNIT_LABELS[preview.payUnit as keyof typeof PAY_UNIT_LABELS] || "";
  const previewPay = cashRequired ? `${preview.currency} ${preview.payAmount || "—"} ${unitText}`
    : payType === "performance_only" ? (preview.payUpTo ? `Up to ${preview.currency} ${preview.payUpTo} ${unitText}` : PAY_LABELS[payType])
    : payType === "affiliate" ? `${preview.commissionPercent || "—"}% commission` : PAY_LABELS[payType];
  const previewDeliverables = preview.videos ? `${preview.videos} ${preview.videos === "1" ? "video" : "videos"}${preview.minSeconds && preview.maxSeconds ? `, ${preview.minSeconds}–${preview.maxSeconds}s` : ""}` : "Deliverables";

  if (state === "success" && edit) return <EditSubmitted jobId={edit.jobId} live={editedLive} />;
  if (state === "success") return <Submitted jobId={jobId} submittedAt={submittedAt} title={preview.title} company={preview.company} deliverables={previewDeliverables} pay={previewPay} inboxEmail={applyMethod === "link" && accountEmail ? accountEmail : null} outcome={outcome} />;

  const err = (name: string): ReactNode => { const message = errorFor(name); return message ? <span id={`${name}-error`} className="mt-1.5 flex items-center gap-1.5 text-[13px] font-normal text-[#C4262F] dark:text-[#FF8A8F]"><ErrorIcon />{message}</span> : null; };
  const describe = (name: string) => errorFor(name) ? `${name}-error` : undefined;
  const busy = state === "saving";

  return <div className="flex flex-wrap items-start gap-8">
    {changes && <section aria-label="Changes we need" className="w-full rounded-[12px] border border-field-line bg-surface p-5">
      <h2 className="mb-2 text-[17px]">What we need from you</h2>
      <ul className="mb-2 list-disc space-y-1.5 pl-5 text-sm">{changes.questions.map((question, index) => <li key={index}>{question.field !== "general" && <span className="font-medium">{question.field}: </span>}{question.message}</li>)}</ul>
      <p className="text-[13px] text-warm-gray-600">The fields we asked about are outlined. Save by {new Date(changes.expiresAt).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })}, or {edit ? "your changes are dropped and the listing stays as it is" : "the listing is closed"}.</p>
    </section>}
    <div ref={topRef} className="min-w-0 flex-[999_1_560px] scroll-mt-24">
      <ol aria-label="Steps" className="mb-6 flex flex-wrap gap-2 text-[13px]">
        {STEPS.map((name, index) => {
          const current = index === step, done = !current && index < reached;
          return <li key={name}>
            <button type="button" disabled={index > reached || busy} onClick={() => go(index)} aria-current={current ? "step" : undefined} className={`flex h-8 items-center gap-2 rounded-full pl-1.5 pr-3 disabled:cursor-not-allowed max-sm:[&:not([aria-current])]:pr-1.5 ${current ? "sunset-badge font-semibold" : "border border-field-line bg-surface text-warm-gray-600 enabled:hover:bg-peach-100"}`}>
              <span aria-hidden="true" className={`inline-flex size-5 items-center justify-center rounded-full font-mono text-[11px] ${current ? "bg-white text-[#7A3412]" : done ? "bg-[#E9F8EE] text-[#0F6B33]" : "bg-peach-100"}`}>{done ? <Check size={12} strokeWidth={3} /> : index + 1}</span><span className={current ? "" : "max-sm:sr-only"}>{name}</span>
            </button>
          </li>;
        })}
      </ol>

      {showSummary && problems.length > 0 && <section ref={summaryRef} tabIndex={-1} role="alert" data-analytics-form="post-job-form" aria-labelledby="form-problems" className="mb-6 scroll-mt-24 rounded-[12px] border border-[#F5C2C4] bg-[#FFF5F5] px-5 py-[18px] outline-none focus-visible:outline-none dark:border-[#5A2A2D] dark:bg-[#2A1517]">
        <h2 id="form-problems" className="mb-2.5 flex items-center gap-2 text-base font-semibold tracking-normal text-[#A51D26] dark:text-[#FF8A8F]"><AlertCircle size={18} aria-hidden="true" />{problems.length === 1 ? "1 thing to fix" : `${problems.length} things to fix`} before you {step === STEPS.length - 1 ? "submit" : "continue"}</h2>
        <ul className="flex list-disc flex-col gap-1.5 pl-[26px] text-sm text-[#A51D26] dark:text-[#FF8A8F]">
          {problems.map(problem => <li key={problem.name}><button type="button" onClick={() => focusField(problem.name)} className="text-left underline underline-offset-[3px]">{problem.message}</button></li>)}
        </ul>
      </section>}

      <form id="post-job-form" ref={formRef} noValidate onSubmit={submit}
        onKeyDown={event => { if (event.key === "Enter" && step < STEPS.length - 1 && (event.target as HTMLElement).tagName === "INPUT") { event.preventDefault(); next(); } }}
        onChange={event => { const target = event.target as unknown as HTMLSelectElement; if (target.tagName === "SELECT" && target.name in preview) setPreview(value => ({ ...value, [target.name]: target.value })); saveDraft(); refreshParts(); recheck(target); }}
        onInput={event => { const target = event.target as HTMLInputElement; if (target.name in preview) setPreview(value => ({ ...value, [target.name]: target.value })); saveDraft(); refreshParts(); recheck(target); }}
        className="overflow-hidden rounded-[12px] border border-field-line bg-surface">
        <div className="p-5 sm:p-7">
          <fieldset ref={el => { steps.current[0] = el; }} hidden={step !== 0} className="min-w-0 space-y-6">
            <legend className="mb-6 text-lg font-semibold text-warm-gray-900">The brief</legend>
            <label className={label}>Work email
              <span className="relative block"><input name="contactEmail" type="email" autoComplete="email" required maxLength={254} placeholder="you@brand.com" aria-describedby={describe("contactEmail")} className={`${input} pr-24`} /><span className="pointer-events-none absolute right-2.5 top-[calc(50%+3px)] inline-flex -translate-y-1/2 items-center gap-1 rounded-full bg-peach-100 px-2 py-0.5 text-xs text-warm-gray-600"><Lock size={11} aria-hidden="true" />Private</span></span>
              {err("contactEmail") || <span className={hint}>Only our review team sees this. Creators never do.</span>}
            </label>
            {confirmStep("contactEmail")}
            <div className="grid gap-5 sm:grid-cols-2">
              <label className={label}>Brand or agency<input name="company" required maxLength={160} autoComplete="organization" placeholder="Acme Skincare…" aria-describedby={describe("company")} className={input} />{err("company")}</label>
              <label className={label}>Job title<input name="title" required maxLength={200} autoComplete="off" placeholder="3 TikToks for our new serum — $150/video" aria-describedby={describe("title")} className={input} />{err("title") || <span className={hint}>Lead with what gets made, then the pay. Creators scan this line first.</span>}</label>
            </div>
            <label className={label}>Brand website<input name="companyWebsite" type="url" inputMode="url" required maxLength={2000} placeholder="https://acmeskincare.com" aria-describedby={describe("companyWebsite")} className={input} />{err("companyWebsite") || <span className={hint}>Creators see your brand name; we use the website to check the listing.</span>}</label>
            <LogoField value={logo} onChange={changeLogo} company={preview.company} />
            <fieldset aria-describedby={describe("niches")}><legend className={`${label} mb-2`}>Your niche <span className="font-normal text-warm-gray-600">(up to {MAX_NICHES})</span></legend>
              <div className="flex flex-wrap gap-2">{NICHES.map(niche => <label key={niche} className={check}><input type="checkbox" name="niches" value={niche} className="size-4 accent-[#E0457B]" />{TAG_INFO[niche].label}</label>)}</div>
              {err("niches") || <span className={hint}>Creators browse jobs by niche, and get alerts for theirs.</span>}
            </fieldset>
            <label className={label}>What’s the job?
              <textarea name="description" required maxLength={12000} rows={6} placeholder="The product, the vibe you’re after, and what a great video looks like." aria-describedby={describe("description")} className={`${input} resize-y`} />
              {err("description") || <span className="flex justify-between gap-3"><span className={hint}>Tip: describe what a great video looks like, and add examples below.</span><span className={`${hint} font-mono`}>{preview.description.length.toLocaleString()} / 12,000</span></span>}
            </label>
            <fieldset className="min-w-0"><legend className={`${label} mb-1`}>Example videos <span className="font-normal text-warm-gray-600">(optional, up to {EXAMPLE_VIDEO_LIMITS.max})</span></legend>
              <span className="mb-2 block text-[13px] font-normal text-warm-gray-600">Show creators the style you want: a video you love, a past ad that worked, or the format to copy. Paste a TikTok, Instagram, YouTube or Vimeo link.</span>
              <div className="space-y-3">
                {VIDEO_SLOTS.slice(0, videoRows).map(slot => <div key={slot} className="grid gap-x-3 gap-y-1 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                  <label className="min-w-0"><span className="sr-only">Example video {slot} link</span><input name={`exampleVideo${slot}`} type="url" inputMode="url" maxLength={2000} autoComplete="off" placeholder="https://www.tiktok.com/@brand/video/…" aria-describedby={describe(`exampleVideo${slot}`)} className={input} /></label>
                  <label className="min-w-0"><span className="sr-only">What to notice in example video {slot}</span><input name={`exampleVideoNote${slot}`} maxLength={EXAMPLE_VIDEO_LIMITS.maxNote} autoComplete="off" placeholder="What to notice (optional)" aria-describedby={describe(`exampleVideoNote${slot}`)} className={input} /></label>
                  {err(`exampleVideo${slot}`)}
                </div>)}
              </div>
              {videoRows < EXAMPLE_VIDEO_LIMITS.max && <button type="button" onClick={() => setVideoRows(rows => rows + 1)} className="mt-3 text-sm font-medium text-warm-gray-900 underline underline-offset-4 hover:no-underline">Add another video</button>}
            </fieldset>
          </fieldset>

          <fieldset ref={el => { steps.current[1] = el; }} hidden={step !== 1} className="min-w-0 space-y-6">
            <legend className="mb-6 text-lg font-semibold text-warm-gray-900">Pay &amp; terms</legend>
            <fieldset>
              <legend className={`${label} mb-2.5`}>Compensation type</legend>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-2">
                {SUBMIT_PAY_TYPES.map(type => <label key={type} className="flex cursor-pointer items-start gap-2.5 rounded-[6px] border border-field-line bg-surface p-3 hover:border-field-line-strong has-[:checked]:border-ink has-[:checked]:bg-peach-100 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-rose-deep">
                  <input type="radio" name="compensationType" value={type} checked={payType === type} onChange={() => setPayType(type)} className="mt-0.5 size-4 shrink-0 accent-[#E0457B]" />
                  <span className="min-w-0"><span className="block text-sm font-medium text-warm-gray-900">{PAY_LABELS[type]}</span><span className="block text-xs text-warm-gray-600">{PAY_HINTS[type]}</span></span>
                </label>)}
              </div>
              {payTip && <div role="status" data-testid="base-pay-tip" className={`${tip} mt-3`}><AlertCircle size={14} aria-hidden="true" className="mt-0.5 shrink-0" /><span className="min-w-0"><span className="block">{payTip}</span>
                {payType !== "gifted_or_unpaid" && <button type="button" onClick={addBasePay} className="mt-2 text-left font-semibold underline underline-offset-[3px] hover:no-underline">Add a base pay, keep the {payType === "affiliate" ? "commission" : "view pay"} as a bonus</button>}</span></div>}
            </fieldset>
            {hasUnit && <div className="grid gap-4 sm:grid-cols-3">
              {cashRequired && <label className={label}>{payType === "mixed" ? "Guaranteed base" : "Guaranteed amount"}<input name="payAmount" required type="number" inputMode="decimal" min="0.01" max="10000000" step="0.01" placeholder="450" aria-describedby={describe("payAmount")} className={`${input} font-mono`} />{err("payAmount")}</label>}
              {payType === "performance_only" && <label className={label}>Up to (optional)<input name="payUpTo" type="number" inputMode="decimal" min="0.01" max="10000000" step="0.01" placeholder="500" aria-describedby={describe("payUpTo")} className={`${input} font-mono`} />{err("payUpTo")}</label>}
              <label className={label}>Paid<select name="payUnit" defaultValue="per_video" className={input}>{PAY_UNITS.map(unit => <option key={unit} value={unit}>{PAY_UNIT_LABELS[unit]}</option>)}</select></label>
              <label className={label}>Currency<select name="currency" defaultValue="USD" className={input}>{CURRENCIES.map(code => <option key={code}>{code}</option>)}</select></label>
            </div>}
            {suggestedTitle && <div role="status" data-testid="pay-in-title-tip" className={tip}><AlertCircle size={14} aria-hidden="true" className="mt-0.5 shrink-0" /><span className="min-w-0"><span className="block">Put the pay in your title. Last week the most-opened listings said it up front, like “$500/month”. Creators decide from the title.</span>
              <span className="mt-1.5 block break-words font-medium">{suggestedTitle}</span>
              <button type="button" onClick={() => applyPayInTitle(suggestedTitle)} className="mt-2 text-left font-semibold underline underline-offset-[3px] hover:no-underline">Use this title</button></span></div>}
            {payType === "affiliate" && <label className={label}>Commission rate (%)<input name="commissionPercent" required type="number" inputMode="decimal" min="0.1" max="100" step="0.1" placeholder="20" aria-describedby={describe("commissionPercent")} className={`${input} font-mono`} />{err("commissionPercent") || <span className={hint}>The rate creators earn on sales through their link or code.</span>}</label>}
            {["mixed", "performance_only", "affiliate"].includes(payType) && <label className={label}>{payType === "mixed" ? "How the bonus is earned" : payType === "performance_only" ? "How the pay is earned" : "Anything else about the commission (optional)"}
              <textarea name="payVariable" required={payType !== "affiliate"} minLength={payType !== "affiliate" ? 10 : undefined} maxLength={1000} rows={2} placeholder={payType === "affiliate" ? "Paid monthly through PayPal, 30-day cookie." : "$10 per 10,000 views, up to $500 per video."} aria-describedby={describe("payVariable")} className={input} />{err("payVariable")}</label>}
            <label className={label}>{payType === "gifted_or_unpaid" ? "What product do creators receive?" : "Payment details (optional)"}
              <textarea name="payNotes" required={payType === "gifted_or_unpaid"} minLength={payType === "gifted_or_unpaid" ? 5 : undefined} maxLength={1000} rows={2} placeholder={payType === "gifted_or_unpaid" ? "Our full skincare set (retail $120)." : "When and how you pay, e.g. within 14 days of approval by PayPal."} aria-describedby={describe("payNotes")} className={input} />{err("payNotes")}</label>

            <fieldset className={section}>
              <legend className={sectionTitle}>Deliverables</legend>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <label className={label}>Videos<input name="videos" required type="number" inputMode="numeric" min="1" max="500" step="1" placeholder="3" aria-describedby={describe("videos")} className={`${input} font-mono`} />{err("videos")}</label>
                <label className={label}>How often<select name="videosPer" defaultValue="campaign" className={input}>{VIDEO_PERIODS.map(period => <option key={period} value={period}>{VIDEO_PERIOD_LABELS[period]}</option>)}</select></label>
                <label className={label}>Shortest (sec)<input name="minSeconds" required type="number" inputMode="numeric" min="1" max="600" step="1" placeholder="15" aria-describedby={describe("minSeconds")} className={`${input} font-mono`} />{err("minSeconds")}</label>
                <label className={label}>Longest (sec)<input name="maxSeconds" required type="number" inputMode="numeric" min="1" max="600" step="1" placeholder="45" aria-describedby={describe("maxSeconds")} className={`${input} font-mono`} />{err("maxSeconds")}</label>
              </div>
              {cadence && <p id="cadence-hint" role="status" className="-mt-2 flex items-start gap-2 rounded-[8px] border border-[#F6DDA8] bg-[#FFF8EC] px-3 py-2.5 text-[13px] text-[#7A4A00] dark:border-[#4A3A14] dark:bg-[#2A2210] dark:text-[#FCD34D]"><AlertCircle size={14} aria-hidden="true" className="mt-0.5 shrink-0" /><span>{cadence} Creators compare pay per video, so enter the full count, for example per day or per month.</span></p>}
              <fieldset aria-describedby={describe("platforms")}><legend className={`${label} mb-2`}>Platforms</legend><div className="flex flex-wrap gap-2">{PLATFORMS.map(platform => <label key={platform} className={check}><input type="checkbox" name="platforms" value={platform} className="size-4 accent-[#E0457B]" />{PLATFORM_LABELS[platform]}</label>)}</div>{err("platforms")}</fieldset>
              <label className={label}>Who posts the videos?<select name="postedFrom" required defaultValue="" aria-describedby={describe("postedFrom")} className={input}><option value="" disabled>Choose one</option>{POSTED_FROM.map(option => <option key={option} value={option}>{POSTED_FROM_LABELS[option]}</option>)}</select>{err("postedFrom")}</label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className={label}>Rounds of revisions<input name="revisions" required type="number" inputMode="numeric" min="0" max="10" step="1" defaultValue={1} aria-describedby={describe("revisions")} className={`${input} font-mono`} />{err("revisions")}</label>
                <label className={label}>Deliver within (days, optional)<input name="deliveryDays" type="number" inputMode="numeric" min="1" max="365" step="1" placeholder="14" aria-describedby={describe("deliveryDays")} className={`${input} font-mono`} />{err("deliveryDays")}</label>
              </div>
              <label className={label}>Anything else about the videos (optional)<textarea name="deliverablesNotes" maxLength={1000} rows={2} placeholder="Hook ideas, must-show features, formats." className={input} /></label>
            </fieldset>

            <fieldset className={section}>
              <legend className={sectionTitle}>Who can apply</legend>
              <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm text-warm-gray-900"><input type="checkbox" name="worldwide" checked={worldwide} onChange={event => setWorldwide(event.target.checked)} className="size-[18px] accent-[#E0457B]" />Open worldwide</label>
              {!worldwide && <fieldset aria-describedby={describe("countries")}><legend className={`${label} mb-2`}>Countries</legend><div className="flex flex-wrap gap-2">{COMMON_COUNTRIES.map(code => <label key={code} className={`${check} font-mono`}><input type="checkbox" name="countries" value={code} className="size-4 accent-[#E0457B]" />{code}</label>)}</div>{err("countries")}
                <label className={`${label} mt-4`}>Other countries (optional)<input name="otherCountries" maxLength={300} placeholder="SE, PL, ZA" aria-describedby={describe("otherCountries")} className={`${input} font-mono`} />{err("otherCountries") || <span className={hint}>Two-letter country codes, separated by commas.</span>}</label></fieldset>}
              <div className="grid gap-4 sm:grid-cols-2">
                <label className={label}>Minimum age<input name="minAge" required type="number" inputMode="numeric" min="13" max="99" step="1" defaultValue={18} aria-describedby={describe("minAge")} className={`${input} font-mono`} />{err("minAge")}</label>
                <label className={label}>Languages<input name="languages" required maxLength={300} defaultValue="English" placeholder="English, Spanish" aria-describedby={describe("languages")} className={input} />{err("languages")}</label>
              </div>
              <label className={label}>Other requirements (optional)<textarea name="eligibilityNotes" maxLength={1000} rows={2} placeholder="Experience, niche, or equipment you need." className={input} /></label>
            </fieldset>

            <fieldset className={section}>
              <legend className={sectionTitle}>How you’ll use the content</legend>
              <div className="flex flex-wrap gap-2">{[["usageOrganic", "Organic posts on our channels"], ["usagePaid", "Paid ads"], ["usageWhitelisting", "Whitelisting / Spark Ads"], ["usageRaw", "Raw footage included"]].map(([name, text]) => <label key={name} className={check}><input type="checkbox" name={name} className="size-4 accent-[#E0457B]" />{text}</label>)}</div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className={label}>For how long<select name="usageDuration" required defaultValue="" aria-describedby={describe("usageDuration")} className={input}><option value="" disabled>Choose one</option>{USAGE_DURATIONS.map(duration => <option key={duration} value={duration}>{USAGE_DURATION_LABELS[duration]}</option>)}</select>{err("usageDuration")}</label>
                <label className={label}>Exclusivity (days, optional)<input name="exclusivityDays" type="number" inputMode="numeric" min="1" max="3650" step="1" placeholder="None" aria-describedby={describe("exclusivityDays")} className={`${input} font-mono`} />{err("exclusivityDays")}</label>
              </div>
              <label className={label}>Anything else about usage (optional)<textarea name="usageNotes" maxLength={1000} rows={2} placeholder="Channels, regions, or approvals." className={input} /></label>
            </fieldset>
          </fieldset>

          <fieldset ref={el => { steps.current[2] = el; }} hidden={step !== 2} className="min-w-0 space-y-6">
            <legend className="mb-6 text-lg font-semibold text-warm-gray-900">How creators apply</legend>
            <div role="radiogroup" aria-label="How creators apply" className="grid grid-cols-[minmax(0,1fr)] gap-3">
              {([
                ["quick", "Quick apply on ugc.community", "Recommended", "Creators apply with their ugc.community profile and a short note. Each application comes to your inbox, and you reply by email."],
                ["link", "Send creators to your own application page", "", "For brands that take applications in their own form or hiring tool."],
              ] as const).map(([value, title, badge, text]) => <label key={value} className={`flex min-w-0 cursor-pointer items-start gap-3 rounded-[8px] border px-4 py-3 [overflow-wrap:anywhere] ${applyMethod === value ? "border-warm-gray-900" : "border-field-line"}`}>
                <input type="radio" name="applyMethod" value={value} checked={applyMethod === value} onChange={() => {
                  setApplyMethod(value);
                  // Switching back to quick apply with an empty address puts the account email back.
                  if (value === "quick" && applicationEmailRef.current && !applicationEmailRef.current.value) applicationEmailRef.current.value = accountEmail;
                }} className="mt-1 size-4 accent-[#E0457B]" />
                <span className="min-w-0"><span className="block text-sm font-medium text-warm-gray-900">{title}{badge && <span className="ml-2 inline-block whitespace-nowrap rounded-full bg-success-soft px-2 py-0.5 text-xs font-medium text-success">{badge}</span>}</span><span className="block text-[13px] text-warm-gray-600">{text}</span></span>
              </label>)}
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <div hidden={applyMethod !== "quick"}>
                <label className={label}>Send applications to<input ref={applicationEmailRef} name="applicationEmail" type="email" autoComplete="email" required disabled={applyMethod !== "quick"} defaultValue={accountEmail} maxLength={254} placeholder="casting@brand.com" aria-describedby={describe("applicationEmail")} className={input} />{err("applicationEmail") || <span className={hint}>Each application is emailed here with the creator’s profile. The address stays private and never appears on the listing; creators see it only when you reply.</span>}</label>
                {confirmStep("applicationEmail")}
              </div>
              <div hidden={applyMethod !== "link"}>
                <label className={label}>Application page<input name="applicationUrl" type="url" inputMode="url" required disabled={applyMethod !== "link"} maxLength={2000} placeholder="https://acmeskincare.com/apply" aria-describedby={describe("applicationUrl")} className={input} />{err("applicationUrl")}</label>
              </div>
              <div>
                <label className={label}>Closing date (end of day, UTC)<input ref={closing} name="closingDate" type="date" required min={today()} defaultValue={inDays(DEFAULT_CLOSING_DAYS)} suppressHydrationWarning aria-describedby={describe("closingDate")} className={`${input} font-mono`} />{err("closingDate")}</label>
                <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Closing date shortcuts">{DATE_CHIPS.map(([text, days]) => <button key={text} type="button" onClick={() => setClosingIn(days)} className="inline-flex h-8 items-center rounded-[6px] border border-field-line bg-surface px-2.5 text-[13px] text-warm-gray-900 hover:bg-peach-100">{text}</button>)}</div>
              </div>
            </div>
            {price && <div role="radiogroup" aria-labelledby="feed-reach-title" className="border-t border-field-line pt-6" data-testid="feed-reach">
              <h2 id="feed-reach-title" className={sectionTitle}>Where it shows in the feed</h2>
              <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
                {([
                  ["standard", "Standard", "Free", "", "Listed by date, so newer jobs move it down."],
                  ["featured", "Featured", priceLabel(price.cents), ` for ${FEATURED_DAYS} days`, price.full
                    ? `All ${FEATURED_SPOTS} places are taken right now. You can feature your job from your postings when one opens.`
                    : `Pinned at the top of the feed and first in the Monday jobs email. The ${FEATURED_DAYS} days start when your job goes live. If we don’t approve it, you get a full refund.`],
                ] as const).map(([value, title, cost, per, text]) => {
                  const chosen = (pinned ? "featured" : "standard") === value, off = value === "featured" && price.full;
                  return <label key={value} className={`flex min-w-0 items-start gap-3 rounded-[8px] border px-4 py-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-rose-deep ${chosen ? "border-warm-gray-900" : "border-field-line"} ${off ? "cursor-not-allowed" : "cursor-pointer"}`}>
                    <input type="radio" name="reach" value={value} checked={chosen} disabled={off} onChange={() => setReach(value)} className="mt-1 size-4 shrink-0 accent-[#E0457B]" />
                    <span className="min-w-0 flex-1"><span className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm font-medium text-warm-gray-900"><span>{title}</span><span className="font-mono">{off ? "Full" : cost}{!off && per && <span className="text-[13px] font-normal text-warm-gray-600">{per}</span>}</span></span><span className="mt-0.5 block text-[13px] text-warm-gray-600">{text}</span></span>
                  </label>;
                })}
              </div>
            </div>}
            <p className="text-sm text-warm-gray-600">We review every listing before it goes live. Your contact email stays private.</p>
          </fieldset>
        </div>

        {error && <div role="alert" className="flex items-start gap-3 border-t border-[#F5C2C4] bg-[#FFF5F5] px-5 py-3.5 text-sm text-[#A51D26] dark:border-[#5A2A2D] dark:bg-[#2A1517] dark:text-[#FF8A8F] sm:px-7"><AlertCircle size={18} aria-hidden="true" className="mt-px shrink-0" />{error}</div>}
        {state === "failed" && <div role="alert" className="flex items-start gap-3 border-t border-[#F5C2C4] bg-[#FFF5F5] px-5 py-3.5 dark:border-[#5A2A2D] dark:bg-[#2A1517] sm:px-7"><AlertCircle size={18} aria-hidden="true" className="mt-px shrink-0 text-[#C4262F]" /><span><span className="block text-sm font-semibold text-[#A51D26] dark:text-[#FF8A8F]">Submission failed</span><span className="block text-sm text-warm-gray-600">Please try again. Your answers are still here.</span></span></div>}
        {state === "signed-out" && <div role="alert" className="flex items-start gap-3 border-t border-[#F6DDA8] bg-[#FFF8EC] px-5 py-3.5 dark:border-[#4A3A14] dark:bg-[#2A2210] sm:px-7"><Lock size={18} aria-hidden="true" className="mt-px shrink-0 text-[#8A5300] dark:text-[#FCD34D]" /><span><span className="block text-sm font-semibold text-[#7A4A00] dark:text-[#FCD34D]">Sign in to submit</span><span className="block text-sm text-warm-gray-600">Your session ended. {edit ? "Sign in on another tab, then come back here and send your changes." : "Sign in and you’ll come back to this form with your answers."}</span></span></div>}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-field-line bg-warm-white px-5 py-4 sm:px-7">
          <span role="status" className="text-sm text-warm-gray-600">{busy ? (edit ? (edit.pending ? "Saving your changes…" : "Sending your changes…") : paying ? "Your job is saved. Opening checkout…" : "Submitting your job…") : edit ? (edit.pending ? "Your job keeps its place in the queue" : "Your listing stays live while we review") : state === "failed" ? "Nothing was posted" : state === "signed-out" ? "Draft kept on this device" : pinned && step === STEPS.length - 1 ? "Next: secure checkout" : saved ? (syncs ? "Draft saved" : "Draft saved on this device") : "All fields required unless marked optional"}</span>
          <span className="flex gap-2">
            {step > 0 && state !== "signed-out" && <button type="button" disabled={busy} onClick={() => go(step - 1)} className={secondary}>Back</button>}
            {state === "signed-out" && !edit
              ? <a href="/sign-in?callbackUrl=/post-job" className={primary}>Sign in</a>
              : step < STEPS.length - 1
                // Distinct keys: without them React reuses this button as the submit button mid-click, and the click submits the form.
                ? <button key="next" type="button" onClick={next} className={primary}>Continue to {STEPS[step + 1]}</button>
                : <button key="submit" type="submit" aria-disabled={busy || undefined} onClick={event => { if (busy) event.preventDefault(); }} className={`${primary} aria-disabled:cursor-progress aria-disabled:opacity-85`}>{busy ? <><Spinner />{paying ? "Opening checkout…" : edit?.pending ? "Saving…" : "Submitting…"}</> : state === "failed" ? "Try again" : edit ? (edit.pending ? "Save changes" : "Send changes for review") : pinned && price ? `Submit and pay ${priceLabel(price.cents)}` : "Submit for review"}</button>}
          </span>
        </div>
      </form>
    </div>

    <aside aria-label="Listing preview" className="w-full min-w-0 max-w-[380px] flex-[1_1_340px] space-y-4 lg:sticky lg:top-24">
      <p className="font-mono text-xs text-warm-gray-600">PREVIEW · HOW IT APPEARS IN THE FEED</p>
      <div data-testid="feed-preview" className={`rounded-[12px] border px-[18px] py-4 ${pinned ? "border-butter bg-butter-soft" : "border-field-line bg-surface"}`}>
        <div className="mb-3 flex items-start gap-3">
          <CompanyLogo company={preview.company || "Brand name"} file={logo} size={32} className="mt-0.5" />
          <div className="min-w-0">
            {pinned && <span className="mb-1.5 inline-block rounded-[4px] bg-butter px-[7px] py-0.5 text-[10px] font-bold uppercase tracking-[0.04em] text-amber-deep">Featured</span>}
            <p className="mb-1 break-words text-[15px] font-medium text-warm-gray-900">{preview.title || "Your job title"}</p>
            <p className={`break-words text-[13px] ${pinned ? "text-warm-gray-700" : "text-warm-gray-500"}`}>{preview.company || "Brand name"} · {previewDeliverables}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-mono text-sm font-medium">{previewPay}</span><PayType type={payType} /></div>
      </div>
      <div className="rounded-[12px] border border-field-line bg-surface px-[18px] py-4">
        <p className="mb-2.5 text-sm font-medium">Every listing must state</p>
        <ul className="flex flex-col gap-2 text-sm">
          {PARTS.map(([part, pattern]) => {
            const flagged = problems.some(problem => pattern.test(problem.name)), done = !flagged && parts[part];
            return <li key={part} className={`flex items-center gap-2 ${flagged ? "text-[#C4262F] dark:text-[#FF8A8F]" : done ? "text-warm-gray-900" : "text-warm-gray-600"}`}>
              <span aria-hidden="true" className={`w-3.5 text-center ${done ? "text-[#0F6B33] dark:text-[#8FE0B5]" : ""}`}>{flagged ? "!" : done ? "✓" : "○"}</span>{part}<span className="sr-only">{flagged ? ": needs a fix" : done ? ": done" : ": not filled in yet"}</span>
            </li>;
          })}
        </ul>
      </div>
    </aside>
  </div>;

  // Clear a field's error as soon as it becomes valid, so the summary shrinks while the brand fixes things.
  function recheck(target: Element) {
    const name = target.getAttribute("name");
    if (!name || !problems.some(problem => problem.name === name)) return;
    const fields = formRef.current?.querySelectorAll<Field>(`[name="${name}"]`);
    if (fields && [...fields].every(field => field.checkValidity())) {
      fields.forEach(field => field.setAttribute("aria-invalid", "false"));
      setProblems(current => current.filter(problem => problem.name !== name));
    }
  }
}

/** `live`: the listing is up and its changes wait for review. Otherwise the listing itself is still in review, now with the changes. */
function EditSubmitted({ jobId, live }: { jobId: string; live: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  return <section role="status" className="rounded-[12px] border border-field-line bg-surface p-6 sm:p-9">
    <span aria-hidden="true" className="primary-action mb-5 flex size-12 items-center justify-center rounded-full"><Check size={24} strokeWidth={2.4} /></span>
    <h2 ref={heading} tabIndex={-1} className="mb-2 text-[28px] tracking-[-0.03em] outline-none">{live ? "Your changes are in review" : "Your changes are saved"}</h2>
    <p className="mb-6 max-w-[560px] text-[15px] text-warm-gray-600">{live ? "Your listing stays live as it was until we approve them. We’ll email you either way. Need to change something else? Edit it again and your new version replaces this one."
      : "Your job is still waiting for review, and we’ll review this version. You can edit it again until then."}</p>
    <UnconfirmedEmails className="mb-6 max-w-[560px]" />
    <div className="flex flex-wrap gap-2"><a href={`/dashboard/postings?job=${encodeURIComponent(jobId)}`} className={secondary}>Back to the listing</a></div>
  </section>;
}
