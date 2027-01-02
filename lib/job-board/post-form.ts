/**
 * The job form's shared half: the website's /post-job form and the mobile app (docs/mobile-app.md) keep their fields as
 * [name, value] pairs, the same pairs drafts are saved as, and build the same submission from them. Client-safe.
 * The website checks fields through the browser; the app uses problemsIn() below, with the same rules and wording.
 */
import { EXAMPLE_VIDEO_LIMITS, exampleVideoProblem } from "./example-videos-shared";
import { safeLink } from "./display";
import { MAX_NICHES } from "./tags";

/** FormData, or anything that reads fields like it. */
export interface FormFields { get(name: string): unknown; getAll(name: string): unknown[] }

export const STEPS = ["The brief", "Pay & terms", "How to apply"] as const;
export const PAY_HINTS: Record<string, string> = {
  cash: "A fixed amount, guaranteed",
  mixed: "Guaranteed base plus a bonus",
  performance_only: "Depends on views or results",
  affiliate: "Commission on sales",
  gifted_or_unpaid: "Product only, no cash",
};

export const num = (form: FormFields, key: string) => { const value = String(form.get(key) || "").trim(); return value ? Number(value) : null; };
export const words = (value: string) => value.split(",").map(item => item.trim()).filter(Boolean);
export const VIDEO_SLOTS = Array.from({ length: EXAMPLE_VIDEO_LIMITS.max }, (_, index) => index + 1);
export const STEP_OF = (field: string) => /^(applicationUrl|applicationEmail|closingAt)/.test(field) ? 2 : /^(pay|deliverables|eligibility|usage)/.test(field) ? 1 : 0;

// Plain names for each field, so the error summary says what to fix instead of "Please fill out this field."
export const NAMES: Record<string, string> = {
  contactEmail: "your work email", company: "the brand or agency", title: "a job title", companyWebsite: "the brand website", description: "what the job is",
  payAmount: "the guaranteed amount", payUpTo: "the most a creator can earn", commissionPercent: "the commission rate", payVariable: "how the pay is earned", payNotes: "the product creators receive",
  videos: "how many videos", minSeconds: "the shortest length", maxSeconds: "the longest length", platforms: "at least one platform", postedFrom: "who posts the videos",
  revisions: "the rounds of revisions", deliveryDays: "the delivery time", countries: "the countries creators can apply from", otherCountries: "the other countries",
  minAge: "a minimum age", languages: "the languages", usageDuration: "how long you'll use the content", exclusivityDays: "the exclusivity period",
  ...Object.fromEntries(VIDEO_SLOTS.flatMap(slot => [[`exampleVideo${slot}`, "the example video link"], [`exampleVideoNote${slot}`, "the note on the example video"]])),
  applicationUrl: "your application page", applicationEmail: "the email where applications go", closingDate: "a closing date",
};

/** The JSON the submissions API expects, built from the form's fields. */
export function structuredBody(form: FormFields) {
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


const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export interface FieldProblem { name: string; message: string }

/** What to fix in one step, one message per field, in the order the fields appear. */
export function problemsIn(step: number, form: FormFields, now = Date.now()): FieldProblem[] {
  const found: FieldProblem[] = [], value = (name: string) => String(form.get(name) ?? "").trim(), on = (name: string) => form.get(name) === "on";
  const add = (name: string, message: string | false | 0) => { if (message && !found.some(problem => problem.name === name)) found.push({ name, message }); };
  const text = (name: string, { min = 1, verb = "Add" } = {}) => add(name, !value(name) ? min && `${verb} ${NAMES[name]}` : value(name).length < min && `Say a little more about ${NAMES[name]} (at least ${min} characters)`);
  const email = (name: string) => { text(name); add(name, !EMAIL.test(value(name)) && `Use a full email address for ${NAMES[name]}, like you@brand.com`); };
  const link = (name: string) => { text(name); add(name, !safeLink(value(name)) && `Use a full web address for ${NAMES[name]}, starting with https://`); };
  const number = (name: string, min: number, max: number, { optional = false, whole = true } = {}): void => {
    const raw = value(name), parsed = Number(raw);
    if (!raw) return optional ? undefined : add(name, `Add ${NAMES[name]}`);
    add(name, !Number.isFinite(parsed) || (whole && !Number.isInteger(parsed)) ? `Use a ${whole ? "whole " : ""}number for ${NAMES[name]}` : (parsed < min || parsed > max) && `Use a number from ${min} to ${max} for ${NAMES[name]}`);
  };
  if (step === 0) {
    email("contactEmail"); text("company"); text("title"); link("companyWebsite");
    const niches = form.getAll("niches").length;
    add("niches", !niches ? "Choose your brand's niche" : niches > MAX_NICHES && `Choose up to ${MAX_NICHES} niches`);
    text("description");
    for (const slot of VIDEO_SLOTS) add(`exampleVideo${slot}`, !value(`exampleVideo${slot}`) && value(`exampleVideoNote${slot}`) ? "Add the video link for this note" : exampleVideoProblem(value(`exampleVideo${slot}`)));
  } else if (step === 1) {
    const type = value("compensationType");
    if (type === "cash" || type === "mixed") number("payAmount", 0.01, 10_000_000, { whole: false });
    if (type === "performance_only") number("payUpTo", 0.01, 10_000_000, { optional: true, whole: false });
    if (type === "affiliate") number("commissionPercent", 0.1, 100, { whole: false });
    if (type === "mixed" || type === "performance_only") text("payVariable", { min: 10 });
    if (type === "gifted_or_unpaid") text("payNotes", { min: 5 });
    number("videos", 1, 500); number("minSeconds", 1, 600); number("maxSeconds", 1, 600);
    add("maxSeconds", Number(value("maxSeconds")) < Number(value("minSeconds")) && "The longest length must be at least the shortest");
    add("platforms", !form.getAll("platforms").length && "Choose at least one platform");
    text("postedFrom", { verb: "Choose" });
    number("revisions", 0, 10); number("deliveryDays", 1, 365, { optional: true });
    if (!on("worldwide")) {
      const others = words(value("otherCountries"));
      add("countries", !form.getAll("countries").length && !others.length && "Choose the countries creators can apply from, or open it worldwide");
      add("otherCountries", !others.every(code => /^[A-Za-z]{2}$/.test(code)) && "Use two-letter country codes, like SE, PL");
    }
    number("minAge", 13, 99); text("languages");
    const reuse = ["usageOrganic", "usagePaid", "usageWhitelisting"].some(on), duration = value("usageDuration");
    text("usageDuration", { verb: "Choose" });
    add("usageDuration", reuse && duration === "none" ? "Say how long you'll use the content" : !reuse && duration !== "none" && "Choose organic or paid usage, or \"No brand usage\"");
    number("exclusivityDays", 1, 3650, { optional: true });
  } else {
    if (value("applyMethod") === "link") link("applicationUrl"); else email("applicationEmail");
    text("closingDate", { verb: "Choose" });
    add("closingDate", !(Date.parse(`${value("closingDate")}T23:59:59.000Z`) > now) && "Pick a closing date in the future");
  }
  return found;
}
