import { test } from "node:test";
import assert from "node:assert/strict";
import { problemsIn, STEPS, structuredBody } from "./post-form";
import { structuredSubmissionSchema } from "./structured";

const date = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const good: [string, string][] = [
  ["contactEmail", "you@brand.com"], ["company", "Acme"], ["title", "3 TikToks"], ["companyWebsite", "https://acme.com"], ["niches", "beauty"], ["description", "Show the serum."],
  ["compensationType", "cash"], ["payAmount", "150"], ["payUnit", "per_video"], ["currency", "USD"], ["videos", "3"], ["videosPer", "campaign"], ["minSeconds", "15"], ["maxSeconds", "30"],
  ["platforms", "tiktok"], ["platforms", "instagram"], ["postedFrom", "delivered_only"], ["revisions", "1"], ["countries", "US"], ["minAge", "18"], ["languages", "English"], ["usagePaid", "on"], ["usageDuration", "90d"],
  ["applyMethod", "quick"], ["applicationEmail", "jobs@brand.com"], ["closingDate", date(30)],
];
const form = (changes: Record<string, string | null> = {}) => {
  const data = new FormData();
  for (const [name, value] of good) if (!(name in changes)) data.append(name, value);
  for (const [name, value] of Object.entries(changes)) if (value !== null) data.append(name, value);
  return data;
};
const names = (changes: Record<string, string | null>) => STEPS.flatMap((_, step) => problemsIn(step, form(changes)).map(problem => problem.name));

test("a form without problems is one the server accepts", () => {
  assert.deepEqual(names({}), []);
  const body = structuredSubmissionSchema.parse(structuredBody(form()));
  assert.deepEqual([body.pay.amount, body.deliverables.platforms, body.eligibility.countries], [150, ["tiktok", "instagram"], ["US"]]);
});

test("everything the server refuses is caught before sending, on the field that needs the fix", () => {
  const cases: [Record<string, string | null>, string][] = [
    [{ contactEmail: "nope" }, "contactEmail"], [{ companyWebsite: "acme" }, "companyWebsite"], [{ niches: null }, "niches"], [{ description: null }, "description"],
    [{ exampleVideo1: "https://drive.google.com/x" }, "exampleVideo1"], [{ payAmount: null }, "payAmount"], [{ payAmount: "0" }, "payAmount"],
    [{ compensationType: "mixed", payVariable: "bonus" }, "payVariable"], [{ compensationType: "affiliate" }, "commissionPercent"], [{ compensationType: "gifted_or_unpaid" }, "payNotes"],
    [{ videos: "2.5" }, "videos"], [{ maxSeconds: "5" }, "maxSeconds"], [{ platforms: null }, "platforms"], [{ postedFrom: null }, "postedFrom"], [{ countries: null }, "countries"],
    [{ minAge: "9" }, "minAge"], [{ languages: null }, "languages"], [{ usageDuration: "none" }, "usageDuration"], [{ usagePaid: null }, "usageDuration"],
    [{ applicationEmail: null }, "applicationEmail"], [{ applyMethod: "link", applicationEmail: null }, "applicationUrl"], [{ closingDate: date(-2) }, "closingDate"],
  ];
  for (const [changes, field] of cases) {
    assert.deepEqual(names(changes), [field], JSON.stringify(changes));
    assert.equal(structuredSubmissionSchema.safeParse(structuredBody(form(changes))).success, false, `server accepts ${JSON.stringify(changes)}`);
  }
  assert.deepEqual(names({ worldwide: "on", countries: null }), []);
});
