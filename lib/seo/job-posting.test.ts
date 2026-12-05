import { test } from "node:test";
import assert from "node:assert/strict";
import type { PublicJob } from "../job-board/job-page";
import { jobPostingData, jsonLd, remoteStatement } from "./job-posting";

const now = new Date("2026-12-05T00:00:00.000Z");
const job = (overrides: Partial<PublicJob> = {}): PublicJob => ({
  id: "job-1", status: "published", campaign_key: "brand-role", company: "Glow Co", title: "UGC video creator",
  description: "Film three short videos.\n\nShow the serum in daily use.", compensation_type: "cash", compensation_text: "USD 400 per month, guaranteed.",
  cash_amount: 400, deliverables: "3 videos per month", eligibility: "Open to creators in United States and Canada.", usage_rights: "Paid ads, 90 days.",
  application_url: "https://glow.example/apply", closing_at: "2026-12-31T23:59:59.000Z", verified_at: "2026-12-04T00:00:00.000Z",
  review_notes: "", created_at: "2026-12-01T00:00:00.000Z", updated_at: "2026-12-04T00:00:00.000Z", published_at: "2026-12-04T00:00:00.000Z",
  company_website: "https://glow.example/", applicant_countries: '["US","CA"]', pay_unit: "per_month", pay_currency: "USD", ...overrides,
});

test("an open remote job with countries gets Google's required and recommended JobPosting fields", () => {
  const data = jobPostingData(job(), now)!;
  assert.equal(data["@type"], "JobPosting");
  assert.equal(data.title, "UGC video creator");
  assert.equal(data.datePosted, "2026-12-04T00:00:00.000Z");
  assert.equal(data.validThrough, "2026-12-31T23:59:59.000Z");
  assert.equal(data.employmentType, "CONTRACTOR");
  assert.equal(data.jobLocationType, "TELECOMMUTE");
  assert.deepEqual(data.applicantLocationRequirements, [{ "@type": "Country", name: "United States" }, { "@type": "Country", name: "Canada" }]);
  assert.deepEqual(data.hiringOrganization, { "@type": "Organization", name: "Glow Co", sameAs: "https://glow.example/" });
  assert.deepEqual(data.baseSalary, { "@type": "MonetaryAmount", currency: "USD", value: { "@type": "QuantitativeValue", value: 400, unitText: "MONTH" } });
  assert.equal(data.directApply, false);
  assert.equal(data.url, "https://ugc.community/jobs/job-1");
  // Google requires the description to say the job is fully remote and where applicants may be.
  assert.match(data.description, /<p>This job is done 100% remotely\. Open to creators in United States and Canada\.<\/p>/);
  assert.match(data.description, /^<p>Film three short videos\.<\/p><p>Show the serum in daily use\.<\/p>/);
  assert.match(data.description, /<h3>Usage rights<\/h3><p>Paid ads, 90 days\.<\/p>/);
});

test("no markup without applicant countries, for promotional pay types, or once the job has expired", () => {
  assert.equal(jobPostingData(job({ applicant_countries: null }), now), null);
  assert.equal(jobPostingData(job({ applicant_countries: "[]" }), now), null);
  assert.equal(jobPostingData(job({ applicant_countries: "not json" }), now), null);
  assert.equal(jobPostingData(job({ compensation_type: "affiliate", cash_amount: null }), now), null);
  assert.equal(jobPostingData(job({ compensation_type: "gifted_or_unpaid", cash_amount: null }), now), null);
  assert.equal(jobPostingData(job({ closing_at: "2026-12-04T23:59:59.000Z" }), now), null);
  assert.ok(jobPostingData(job({ compensation_type: "performance_only", cash_amount: null }), now));
});

test("baseSalary only for a guaranteed amount with a time unit Google accepts", () => {
  assert.equal("baseSalary" in jobPostingData(job({ pay_unit: "per_video" }), now)!, false);
  assert.equal("baseSalary" in jobPostingData(job({ pay_unit: "per_campaign" }), now)!, false);
  assert.equal("baseSalary" in jobPostingData(job({ pay_unit: null, pay_currency: null }), now)!, false);
  assert.equal("baseSalary" in jobPostingData(job({ compensation_type: "performance_only", cash_amount: null }), now)!, false);
  assert.equal(jobPostingData(job({ pay_unit: "per_week" }), now)!.baseSalary!.value.unitText, "WEEK");
});

test("job text is escaped in the HTML description and cannot close the script tag", () => {
  const data = jobPostingData(job({ description: "Use <b>bold</b> & </script><script>alert(1)</script>" }), now)!;
  assert.match(data.description, /Use &lt;b&gt;bold&lt;\/b&gt; &amp; &lt;\/script&gt;/);
  const serialized = jsonLd(data);
  assert.doesNotMatch(serialized, /<\/script/i);
  assert.equal(JSON.parse(serialized).description, data.description);
});

test("the remote statement lists every country by name", () => {
  assert.equal(remoteStatement(["US"]), "This job is done 100% remotely. Open to creators in United States.");
  assert.equal(remoteStatement(["US", "GB", "AU"]), "This job is done 100% remotely. Open to creators in United States, United Kingdom and Australia.");
});
