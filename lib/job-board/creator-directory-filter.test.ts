import assert from "node:assert/strict";
import test from "node:test";
import { directoryFilters, filterCreators } from "./creator-directory";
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
