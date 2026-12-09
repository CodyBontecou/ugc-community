import { applicantCountries } from "@/lib/job-board/countries";
import type { PublicJob } from "@/lib/job-board/job-page";
import { companyLogoPath } from "@/lib/job-board/company-logo-path";

// Google JobPosting structured data for one job page:
// https://developers.google.com/search/docs/appearance/structured-data/job-posting
// Every UGC job here is done remotely, so it is marked TELECOMMUTE. Google needs at least one country an applicant
// can be in for a remote job, and documents no "worldwide" value, so a job without applicant countries gets no markup.

/** Pay types that are work for pay. Affiliate and gifted offers could read as promotions, which Google's policy excludes. */
const MARKUP_PAY_TYPES = new Set(["cash", "mixed", "performance_only"]);
/** Google accepts only HOUR, DAY, WEEK, MONTH or YEAR; per-video and per-campaign pay has no unit, so no baseSalary. */
const SALARY_UNITS: Record<string, string> = { per_week: "WEEK", per_month: "MONTH" };

export function countryName(code: string) {
  try { return new Intl.DisplayNames(["en"], { type: "region" }).of(code) || code; } catch { return code; }
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[c]!);
const paragraphs = (value: string) => value.trim().split(/\n\s*\n/).map(block => `<p>${escapeHtml(block.trim()).replace(/\n/g, "<br>")}</p>`).join("");

/** The sentence both the page and the markup use to state that the job is fully remote and where applicants may be. */
export function remoteStatement(countries: string[]) {
  const names = countries.map(countryName);
  const list = names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return `This job is done 100% remotely. Open to creators in ${list}.`;
}

/** The description Google shows: the full brief as HTML, including the remote statement it requires. */
export function jobDescriptionHtml(job: PublicJob, countries: string[]) {
  const sections: [string, string][] = [["Deliverables", job.deliverables], ["Usage rights", job.usage_rights], ["Eligibility", job.eligibility], ["Compensation", job.compensation_text]];
  return [
    paragraphs(job.description),
    `<p>${escapeHtml(remoteStatement(countries))}</p>`,
    ...sections.filter(([, value]) => value.trim()).map(([heading, value]) => `<h3>${heading}</h3>${paragraphs(value)}`),
  ].join("");
}

/** JobPosting structured data for an open job, or null when the job doesn't qualify for it. */
export function jobPostingData(job: PublicJob, now = new Date()) {
  const countries = applicantCountries(job.applicant_countries);
  const logo = companyLogoPath(job.company_logo);
  if (!countries.length || !MARKUP_PAY_TYPES.has(job.compensation_type) || !job.published_at) return null;
  if (job.closing_at && Date.parse(job.closing_at) <= now.getTime()) return null;
  const unit = job.pay_unit ? SALARY_UNITS[job.pay_unit] : undefined;
  const salary = job.cash_amount && unit && job.pay_currency
    ? { "@type": "MonetaryAmount", currency: job.pay_currency, value: { "@type": "QuantitativeValue", value: job.cash_amount, unitText: unit } }
    : undefined;
  return {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: job.title,
    description: jobDescriptionHtml(job, countries),
    datePosted: job.published_at,
    ...(job.closing_at && { validThrough: job.closing_at }),
    employmentType: "CONTRACTOR",
    hiringOrganization: { "@type": "Organization", name: job.company, ...(job.company_website && { sameAs: job.company_website }), ...(logo && { logo: `https://ugc.community${logo}` }) },
    jobLocationType: "TELECOMMUTE",
    applicantLocationRequirements: countries.map(code => ({ "@type": "Country", name: countryName(code) })),
    ...(salary && { baseSalary: salary }),
    // Applying needs a sign-in and a creator profile, or happens on the brand's site: not Google's "direct apply".
    directApply: false,
    identifier: { "@type": "PropertyValue", name: "ugc.community", value: job.id },
    url: `https://ugc.community/jobs/${job.id}`,
  };
}

/** Serializes structured data for a script tag; "<" is escaped so job text can never close the tag. */
export function jsonLd(data: unknown) {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
