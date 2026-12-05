import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "./test-migrations";
import { ALLOWED_TAGS, SPACE_LIMITS, SPACE_SANDBOX, SPACE_STARTER, cleanSpace, emptyReport, sanitizeSpaceCss, sanitizeSpaceHtml, spaceCsp, spaceDocument } from "./profile-space";
import { deleteCreatorSpace, getCreatorSpace, saveCreatorSpace, visibleCreatorSpace } from "./spaces";
import { spaceSkillMarkdown } from "./space-skill";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;
before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });

const PIXEL = "data:image/png;base64,iVBORw0KGgo=";

test("scripts, handlers, embeds and navigation tricks are removed", () => {
  const attacks = [
    `<script>alert(1)</script>`,
    `<img src="x" onerror="alert(1)">`,
    `<a href="javascript:alert(1)">x</a>`,
    `<a href="java\tscript:alert(1)">x</a>`,
    `<a href="&#106;avascript:alert(1)">x</a>`,
    `<a href=" JAVASCRIPT:alert(1)">x</a>`,
    `<iframe src="https://evil.example"></iframe>`,
    `<object data="x"></object><embed src="x">`,
    `<meta http-equiv="refresh" content="0;url=https://evil.example">`,
    `<base href="https://evil.example/"><link rel="stylesheet" href="https://evil.example/x.css">`,
    `<svg><script>alert(1)</script><a href="javascript:alert(1)">x</a></svg>`,
    `<form action="https://evil.example"><input name="password"><button>Log in</button></form>`,
    `<div style="background:url(https://evil.example/pixel)">x</div>`,
    `<scr<script>ipt>alert(1)</script>`,
    `<p nonce="abc">x</p><script nonce="abc">alert(1)</script>`,
    `<a href="https://ok.example" target="_self" rel="opener">x</a>`,
  ];
  for (const attack of attacks) {
    const out = sanitizeSpaceHtml(attack);
    assert.doesNotMatch(out, /<(script|iframe|object|embed|meta|base|link|svg|style|form|input|button)\b/i, attack);
    assert.doesNotMatch(out, /\son[a-z]+=|nonce=/i, attack);
    assert.doesNotMatch(out, /javascript:|evil\.example|target="_self"|rel="opener"/i, attack);
  }
  assert.equal(sanitizeSpaceHtml(`<p title='" onmouseover="alert(1)'>x</p>`), `<p title="&quot; onmouseover=&quot;alert(1)">x</p>`);
});

test("allowed markup survives, links open outside the sandbox, only inline images load, and <style> moves to the CSS", () => {
  assert.equal(sanitizeSpaceHtml(`<section class="space"><h2>Hi</h2><marquee>new work</marquee></section>`), `<section class="space"><h2>Hi</h2><marquee>new work</marquee></section>`);
  assert.equal(sanitizeSpaceHtml(`<a href="https://brand.example/book">Book</a>`), `<a href="https://brand.example/book" target="_blank" rel="noopener noreferrer nofollow ugc">Book</a>`);
  assert.match(sanitizeSpaceHtml(`<img src="${PIXEL}" alt="dot">`), /src="data:image\/png/);
  assert.equal(sanitizeSpaceHtml(`<img src="https://tracker.example/p.gif" alt="dot">`), `<img alt="dot">`);
  assert.equal(sanitizeSpaceHtml(`<blink>Hi & <b>bye`), `Hi &amp; <b>bye</b>`);
  const report = emptyReport();
  assert.equal(sanitizeSpaceHtml(`<style>.a{color:red}</style><p class="a">x</p>`, report), `<p class="a">x</p>`);
  assert.deepEqual(report.movedStyles, [".a{color:red}"]);
  assert.equal(report.removed, 0);
  const clean = cleanSpace({ html: `<style>.a{color:red}</style><p onclick="x">x</p>`, css: ".b{color:blue}" });
  assert.equal(clean.css, ".b{color:blue}\n\n.a{color:red}");
  assert.equal(clean.movedStyles, 1);
  assert.equal(clean.removed, 1);
});

test("CSS cannot import, load remote files or close its style element", () => {
  const css = sanitizeSpaceCss(`@import url(https://evil.example/a.css); @font-face { font-family: x; src: url(https://evil.example/f.woff) }
    .a { background: url("https://evil.example/p.png"); width: expression(alert(1)) } .b { background: url(${PIXEL}) } </style><script>alert(1)</script>`);
  assert.doesNotMatch(css, /@import|@font-face|evil\.example|expression\(|<\/style|<script/i);
  assert.match(css, /data:image\/png/);
});

test("the space document runs only our nonced height script and blocks every request", () => {
  const doc = spaceDocument(`<p>Hi</p><script>alert(1)</script>`, `p { color: red }`, "dark", "n0nce123");
  assert.ok(doc.indexOf(`content="${spaceCsp("n0nce123")}"`) < doc.indexOf("<style>"), "CSP comes before any space content");
  assert.match(spaceCsp("x"), /default-src 'none'; script-src 'nonce-x';/);
  assert.equal(doc.match(/<script/g)?.length, 1);
  assert.match(doc, /<script nonce="n0nce123">/);
  assert.match(doc, /<html data-theme="dark">/);
  assert.doesNotMatch(SPACE_SANDBOX, /allow-same-origin|allow-forms|allow-top-navigation|allow-modals/);
});

test("the skill documents the rules the sanitizer enforces", () => {
  const skill = spaceSkillMarkdown("https://ugc.community");
  assert.match(skill, /^---\nname: ugc-profile-space\ndescription: /);
  for (const tag of ALLOWED_TAGS) assert.ok(skill.includes(`\`${tag}\``), tag);
  assert.ok(skill.includes(`${SPACE_LIMITS.maxCodeChars / 1000} KB`));
  assert.ok(skill.includes(`${SPACE_LIMITS.cardWidth}px`));
  assert.ok(skill.includes(SPACE_STARTER.css));
  // The starter it hands out survives the sanitizer unchanged.
  const starter = cleanSpace(SPACE_STARTER);
  assert.equal(starter.html, SPACE_STARTER.html);
  assert.equal(starter.removed, 0);
});

test("a creator has one space, stored sanitized, that they can hide and remove", async () => {
  assert.equal(await getCreatorSpace(db, "creator"), null);
  const first = await saveCreatorSpace(db, "creator", { html: `<p>Hi</p><script>alert(1)</script>`, css: "p{color:red}" });
  assert.equal(first.space.html, "<p>Hi</p>");
  assert.equal(first.removed, 1);
  assert.deepEqual(await visibleCreatorSpace(db, "creator"), { html: "<p>Hi</p>", css: "p{color:red}" });

  const hidden = await saveCreatorSpace(db, "creator", { html: "<p>Hi</p>", css: "", enabled: false });
  assert.equal(hidden.removed, 0);
  assert.equal(await visibleCreatorSpace(db, "creator"), null);
  assert.equal((await getCreatorSpace(db, "creator"))?.enabled, false);
  assert.equal(await visibleCreatorSpace(db, "someone-else"), null);

  await deleteCreatorSpace(db, "creator");
  assert.equal(await getCreatorSpace(db, "creator"), null);
  await assert.rejects(saveCreatorSpace(db, "creator", { html: "x".repeat(60_000), css: "y".repeat(60_000) }), /under 100 KB/);
  await assert.rejects(saveCreatorSpace(db, "creator", { html: "  ", css: "" }), /Add some HTML/);
});
