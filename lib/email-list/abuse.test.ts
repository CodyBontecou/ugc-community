import { test } from "node:test";
import assert from "node:assert/strict";
import { hostingAsn } from "./abuse";

test("sign-ups from hosting networks are recognised; homes, phones and consumer VPNs are not", () => {
  assert.equal(hostingAsn({ asn: 20473 }), 20473); // Vultr: 62 of 79 bombing requests on 2026-12-11/12
  assert.equal(hostingAsn({ asn: "16509" }), 16509); // AWS, as a string
  assert.equal(hostingAsn({ asn: 7922 }), null); // Comcast
  assert.equal(hostingAsn({ asn: 9009 }), null); // M247: consumer VPNs, real people use it
  assert.equal(hostingAsn({ asn: 13335 }), null); // Cloudflare WARP
  assert.equal(hostingAsn(undefined), null); // local development
  assert.equal(hostingAsn({}), null);
});
