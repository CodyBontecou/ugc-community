import assert from "node:assert/strict";
import test from "node:test";
import { communityFilters, directoryFilters, filterCreators, refineCreators } from "./creator-directory";
import type { CreatorProfile } from "./profiles";

const base: CreatorProfile = { name: "", headline: "", bio: "", location: "", niches: "", availability: "", instagram: "", tiktok: "", youtube: "", portfolio: "" };
const creators = [
  { slug: "a", profile: { ...base, name: "Maya López", headline: "Skincare routines", niches: "Beauty, Wellness", location: "Austin, TX", tiktok: "https://tiktok.com/@maya" } },
  { slug: "b", profile: { ...base, name: "Sam Lee", headline: "Tech unboxings", niches: "Tech", location: "London", youtube: "https://youtube.com/@sam", instagram: "https://instagram.com/sam" } },
];
const slugs = (list: typeof creators) => list.map(creator => creator.slug);

test("directoryFilters keeps known platforms and trims the search", () => {
  assert.deepEqual(directoryFilters({ q: "  beauty ", platform: "tiktok" }), { q: "beauty", platform: "tiktok" });
  assert.deepEqual(directoryFilters({ q: ["a", "b"], platform: "myspace" }), { q: "a", platform: null });
  assert.deepEqual(directoryFilters({}), { q: "", platform: null });
  assert.equal(directoryFilters({ q: "x".repeat(300) }).q.length, 100);
});

test("filterCreators matches every word, ignoring case and accents", () => {
  assert.deepEqual(slugs(filterCreators(creators, { q: "", platform: null })), ["a", "b"]);
  assert.deepEqual(slugs(filterCreators(creators, { q: "lopez beauty", platform: null })), ["a"]);
  assert.deepEqual(slugs(filterCreators(creators, { q: "LONDON", platform: null })), ["b"]);
  assert.deepEqual(slugs(filterCreators(creators, { q: "beauty london", platform: null })), []);
});

test("filterCreators keeps only creators on the chosen platform", () => {
  assert.deepEqual(slugs(filterCreators(creators, { q: "", platform: "tiktok" })), ["a"]);
  assert.deepEqual(slugs(filterCreators(creators, { q: "", platform: "instagram" })), ["b"]);
  assert.deepEqual(slugs(filterCreators(creators, { q: "skincare", platform: "youtube" })), []);
});

test("communityFilters reads formats, verified, max rate and sort, ignoring unknown values", () => {
  assert.deepEqual(communityFilters({ format: ["Hook", "Nope", "Hook"], verified: "1", max: "250", sort: "rate" }), { formats: ["Hook"], verified: true, maxRate: 250, sort: "rate" });
  assert.deepEqual(communityFilters({ max: "999", sort: "weird" }), { formats: [], verified: false, maxRate: null, sort: "verified" });
});

test("refineCreators filters by format, verified work and rate, and sorts by verified jobs", () => {
  const row = (slug: string, verified: number, formats: string[], publicRate: number | null, updatedAt: string) =>
    ({ slug, updatedAt, extras: { verified, videos: 3, formats: formats as never[], thumbnails: [], publicRate } });
  const rows = [row("a", 0, ["Hook"], 120, "2026-12-03"), row("b", 2, ["Hook", "Testimonial"], 300, "2026-12-01"), row("c", 1, [], null, "2026-12-05")];
  const run = (input: Parameters<typeof communityFilters>[0]) => refineCreators([...rows], communityFilters(input)).map(r => r.slug);
  assert.deepEqual(run({}), ["b", "c", "a"]);
  assert.deepEqual(run({ verified: "1" }), ["b", "c"]);
  assert.deepEqual(run({ format: "Hook" }), ["b", "a"]);
  assert.deepEqual(run({ max: "250" }), ["a"]);
  assert.deepEqual(run({ sort: "rate" }), ["a", "b", "c"]);
  assert.deepEqual(run({ sort: "recent" }), ["c", "a", "b"]);
});
