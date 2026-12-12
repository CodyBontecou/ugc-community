import { test } from "node:test";
import assert from "node:assert/strict";
import { creatorProfileSchema } from "./profiles";
import { readProfile } from "./profile-read";

const profile = { name: "Jamie", headline: "Skincare UGC creator", bio: "I make skincare product demonstrations and reviews.", location: "US", niches: "Skincare", availability: "November", instagram: "https://instagram.com/jamie", tiktok: "", youtube: "", portfolio: "" };

test("readProfile returns what creatorProfileSchema saved", () => {
  for (const input of [profile, { ...profile, rates: { oneVideo: 150, rawFootage: null }, ratesVisibility: "applications" }, { ...profile, name: "  Jamie  ", tiktok: " https://tiktok.com/@jamie " }]) {
    const saved = creatorProfileSchema.parse(input);
    assert.deepEqual(readProfile(JSON.stringify(saved)), saved);
  }
});

test("readProfile is lenient but never shows unsafe links", () => {
  assert.equal(readProfile(JSON.stringify({ ...profile, instagram: "javascript:alert(1)", tiktok: "https://user:pw@tiktok.com" }))?.instagram, "");
  assert.equal(readProfile(JSON.stringify({ ...profile, tiktok: "https://user:pw@tiktok.com" }))?.tiktok, "");
  const old = readProfile(JSON.stringify({ name: "Old", headline: 7, rates: { oneVideo: -5, bundle3: 1.5 }, ratesVisibility: "everyone" }));
  assert.deepEqual(old, { name: "Old", headline: "", bio: "", location: "", niches: "", availability: "", instagram: "", tiktok: "", youtube: "", portfolio: "", rates: {} });
  for (const json of ["", "not json", "null", "[]", JSON.stringify({ ...profile, name: " " }), null, undefined]) assert.equal(readProfile(json), null);
});
