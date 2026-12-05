import { test } from "node:test";
import assert from "node:assert/strict";
import { creatorProfileData } from "./creator-profile";
import { jsonLd } from "./job-posting";

test("ProfilePage markup names the creator and links only the profiles they gave", () => {
  const data = creatorProfileData({ name: "Maya", headline: "Beauty UGC creator", bio: "Bio text that is long enough.", location: "Austin, TX", niches: "beauty, skincare ",
    availability: "", instagram: "https://instagram.com/maya", tiktok: "", youtube: "", portfolio: "" }, "maya-abc123", "2026-12-05T00:00:00.000Z");
  assert.equal(data["@type"], "ProfilePage");
  assert.equal(data.url, "https://ugc.community/ugc-creators/maya-abc123");
  assert.deepEqual(data.mainEntity.sameAs, ["https://instagram.com/maya"]);
  assert.deepEqual(data.mainEntity.knowsAbout, ["beauty", "skincare"]);
  assert.equal(JSON.stringify(data).includes("@example"), false);
  assert.equal(jsonLd({ name: "</script>" }).includes("</script>"), false);
});
