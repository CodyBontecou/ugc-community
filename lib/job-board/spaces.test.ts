import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database, R2Bucket } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "./test-migrations";
import { ALLOWED_TAGS, SPACE_LIMITS, SPACE_SANDBOX, SPACE_STARTER, cleanSpace, emptyReport, resolveUploads, sanitizeSpaceCss, sanitizeSpaceHtml, spaceCsp, spaceDocument } from "./profile-space";
import { detectImage, listSpaceUploads, videoDetails, resolveSpaceVideos, serveSpaceMedia, stripImageMetadata, uploadSpaceImage, deleteSpaceUpload } from "./space-media";
import { MAX_VIDEOS, parseVideoUrl } from "./space-video";
import { deleteCreatorSpace, getCreatorSpace, saveCreatorSpace, visibleCreatorSpace } from "./spaces";
import { spaceSkillMarkdown } from "./space-skill";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"], r2Buckets: ["CREATOR_MEDIA"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;
const bucket = await mf.getR2Bucket("CREATOR_MEDIA") as unknown as R2Bucket;
const ORIGIN = "https://ugc.community";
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
  const doc = spaceDocument(`<p>Hi</p><script>alert(1)</script>`, `p { color: red }`, "dark", "n0nce123", { origin: ORIGIN });
  assert.ok(doc.indexOf(`content="${spaceCsp("n0nce123", ORIGIN)}"`) < doc.indexOf("<style>"), "CSP comes before any space content");
  assert.match(spaceCsp("x", ORIGIN), /default-src 'none'; script-src 'nonce-x'; style-src 'unsafe-inline'; img-src data: https:\/\/ugc\.community\/space-media\/;/);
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
  assert.ok(skill.includes(`${SPACE_LIMITS.maxWidth}px`));
  assert.ok(skill.includes(SPACE_STARTER.css));
  // The starter it hands out survives the sanitizer unchanged.
  const starter = cleanSpace(SPACE_STARTER);
  assert.equal(starter.html, SPACE_STARTER.html);
  assert.equal(starter.removed, 0);
});

const PNG_1PX = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg=="), c => c.charCodeAt(0));
const be32 = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
/** PNG_1PX with a tEXt chunk (where tools put metadata) inserted after IHDR. */
function pngWithText() {
  const text = new TextEncoder().encode("Comment\0GPS 37.7,-122.4");
  const chunk = [...be32(text.length), ..."tEXt".split("").map(c => c.charCodeAt(0)), ...text, 0, 0, 0, 0];
  return Uint8Array.from([...PNG_1PX.slice(0, 33), ...chunk, ...PNG_1PX.slice(33)]);
}
/** A JPEG-shaped file: SOI, an EXIF APP1 segment, a DQT segment, then scan data. */
function jpegWithExif() {
  const exif = new TextEncoder().encode("Exif\0\0GPSLatitude");
  return Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, 0, exif.length + 2, ...exif, 0xff, 0xdb, 0, 4, 1, 2, 0xff, 0xda, 0, 2, 9, 9, 0xff, 0xd9]);
}
/** A WebP-shaped file: RIFF header, VP8X with EXIF flag, VP8L data, EXIF chunk. */
function webpWithExif() {
  const le32 = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, n >>> 24];
  const fourcc = (t: string) => t.split("").map(c => c.charCodeAt(0));
  const body = [...fourcc("VP8X"), ...le32(10), 0x08, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...fourcc("VP8L"), ...le32(2), 1, 2, ...fourcc("EXIF"), ...le32(4), 9, 9, 9, 9];
  return Uint8Array.from([...fourcc("RIFF"), ...le32(body.length + 4), ...fourcc("WEBP"), ...body]);
}
const has = (bytes: Uint8Array, text: string) => new TextDecoder("latin1").decode(bytes).includes(text);

test("image types come from the bytes, and location metadata is stripped", () => {
  assert.equal(detectImage(PNG_1PX), "png");
  assert.equal(detectImage(jpegWithExif()), "jpg");
  assert.equal(detectImage(webpWithExif()), "webp");
  assert.equal(detectImage(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>")), null);
  assert.equal(detectImage(new TextEncoder().encode("GIF89a\x01\x00")), "gif");

  const png = stripImageMetadata(pngWithText(), "png");
  assert.equal(has(png, "GPS"), false);
  assert.deepEqual([...png], [...PNG_1PX]);
  const jpg = stripImageMetadata(jpegWithExif(), "jpg");
  assert.equal(has(jpg, "Exif"), false);
  assert.deepEqual([...jpg.slice(0, 4)], [0xff, 0xd8, 0xff, 0xdb]);
  assert.deepEqual([...jpg.slice(-2)], [0xff, 0xd9]);
  const webp = stripImageMetadata(webpWithExif(), "webp");
  assert.equal(has(webp, "EXIF"), false);
  assert.equal(webp[20] & 0x08, 0, "VP8X EXIF flag cleared");
  assert.equal(new DataView(webp.buffer).getUint32(4, true), webp.length - 8, "RIFF size matches");
});

test("images whose structure can't be followed are refused, not stored with their metadata", () => {
  const jpeg = jpegWithExif();
  const badLength = jpeg.slice(); badLength[5] = 250; // APP1 claims to run past the end of the file.
  assert.throws(() => stripImageMetadata(badLength, "jpg"), /couldn't be read/);
  const strayByte = Uint8Array.from([0xff, 0xd8, 0x00, ...jpeg.slice(2)]); // EXIF hidden after a non-marker byte.
  assert.throws(() => stripImageMetadata(strayByte, "jpg"), /couldn't be read/);
  assert.throws(() => stripImageMetadata(jpeg.slice(0, 10), "jpg"), /couldn't be read/, "no scan data");
  const filled = Uint8Array.from([0xff, 0xd8, 0xff, ...jpeg.slice(2)]); // Fill bytes before a marker are valid.
  assert.equal(has(stripImageMetadata(filled, "jpg"), "Exif"), false);

  const png = pngWithText();
  const truncated = png.slice(0, png.length - 20);
  assert.throws(() => stripImageMetadata(truncated, "png"), /couldn't be read/);
  const noEnd = png.slice(0, png.length - 12);
  assert.throws(() => stripImageMetadata(noEnd, "png"), /couldn't be read/);

  const webp = webpWithExif();
  assert.throws(() => stripImageMetadata(webp.slice(0, webp.length - 2), "webp"), /couldn't be read/);
});

test("uploaded images are the only outside images a space can show", () => {
  const media = "/space-media/0123456789abcdef0123456789abcdef.jpg";
  assert.equal(sanitizeSpaceHtml(`<img src="${media}" alt="me">`), `<img src="${media}" alt="me">`);
  assert.equal(sanitizeSpaceHtml(`<img src="https://evil.example/space-media/0123456789abcdef0123456789abcdef.jpg">`), "<img>");
  assert.equal(sanitizeSpaceHtml(`<img src="/space-media/../api/x.jpg">`), "<img>");
  assert.match(sanitizeSpaceCss(`.a{background:url(${media})}`), /space-media/);
  const uploads = [{ originalName: "Portrait.JPG", file: "0123456789abcdef0123456789abcdef.jpg" }];
  assert.equal(resolveUploads(`<img src="upload:portrait.jpg">`, uploads), `<img src="${media}">`);
  const clean = cleanSpace({ html: `<img src="upload:portrait.jpg"><img src="upload:missing.png">`, css: ".a{background:url(upload:portrait.jpg)}" }, uploads);
  assert.equal(clean.html, `<img src="${media}"><img>`);
  assert.equal(clean.css, `.a{background:url(${media})}`);
  assert.deepEqual(clean.unresolved, ["missing.png"]);
});

test("video links are recognised, stored as tags and shown as cards", () => {
  assert.equal(parseVideoUrl("https://youtu.be/dQw4w9WgXcQ?t=3")?.url, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  assert.equal(parseVideoUrl("https://www.youtube.com/shorts/dQw4w9WgXcQ")?.platform, "youtube");
  assert.equal(parseVideoUrl("https://www.tiktok.com/@sam.rivera/video/7300000000000000000?lang=en")?.url, "https://www.tiktok.com/@sam.rivera/video/7300000000000000000");
  assert.equal(parseVideoUrl("https://www.instagram.com/reels/C0deAbC123/")?.url, "https://www.instagram.com/reel/C0deAbC123/");
  assert.equal(parseVideoUrl("https://vimeo.com/channels/staffpicks/123456789")?.url, "https://vimeo.com/123456789");
  assert.equal(parseVideoUrl("https://evil.example/watch?v=dQw4w9WgXcQ"), null);
  assert.equal(parseVideoUrl("javascript:alert(1)"), null);

  const clean = cleanSpace({ html: `<ugc-video src="https://youtu.be/dQw4w9WgXcQ"><script>x</script>inner</ugc-video><ugc-video src="https://evil.example/v"></ugc-video>`, css: "" });
  assert.equal(clean.html, `<ugc-video src="https://www.youtube.com/watch?v=dQw4w9WgXcQ"></ugc-video>`);
  assert.deepEqual(clean.videos, ["https://www.youtube.com/watch?v=dQw4w9WgXcQ"]);
  assert.equal(clean.removed, 1);

  const doc = spaceDocument(clean.html, "", "light", "n", { origin: ORIGIN, videos: { "https://www.youtube.com/watch?v=dQw4w9WgXcQ": { platform: "youtube", title: "My <b>routine</b>", file: "0123456789abcdef0123456789abcdef.jpg" } } });
  assert.match(doc, /<a class="ugc-video" data-platform="youtube" href="https:\/\/www\.youtube\.com\/watch\?v=dQw4w9WgXcQ" target="_blank" rel="noopener noreferrer nofollow ugc">/);
  assert.match(doc, /<img src="\/space-media\/0123456789abcdef0123456789abcdef\.jpg" alt="">/);
  assert.match(doc, /My &lt;b&gt;routine&lt;\/b&gt;/);
  const many = Array.from({ length: MAX_VIDEOS + 2 }, (_, i) => `<ugc-video src="https://vimeo.com/${100000 + i}"></ugc-video>`).join("");
  assert.equal(cleanSpace({ html: many, css: "" }).videos.length, MAX_VIDEOS);
});

test("uploads are checked, stripped, limited to their owner and served safely", async () => {
  await assert.rejects(uploadSpaceImage(db, bucket, "uploader", { name: "x.svg", bytes: new TextEncoder().encode("<svg><script>alert(1)</script></svg>") }), /PNG, JPEG, GIF or WebP/);
  const upload = await uploadSpaceImage(db, bucket, "uploader", { name: "me.png", bytes: pngWithText() });
  assert.match(upload.file, /^[a-z0-9]{32}\.png$/);
  const served = await serveSpaceMedia(bucket, upload.file);
  assert.equal(served.headers.get("Content-Type"), "image/png");
  assert.equal(served.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(has(new Uint8Array(await served.arrayBuffer()), "GPS"), false);
  assert.equal((await serveSpaceMedia(bucket, "../secrets.png")).status, 404);
  await assert.rejects(deleteSpaceUpload(db, bucket, "someone-else", upload.id), /not found/);
  await deleteSpaceUpload(db, bucket, "uploader", upload.id);
  assert.equal((await serveSpaceMedia(bucket, upload.file)).status, 404);
  assert.deepEqual(await listSpaceUploads(db, "uploader"), []);
  await assert.rejects(uploadSpaceImage(db, bucket, "uploader", { name: "big.png", bytes: new Uint8Array(6 * 1024 * 1024) }), /up to 5 MB/);
  const broken = jpegWithExif(); broken[5] = 250;
  await assert.rejects(uploadSpaceImage(db, bucket, "uploader", { name: "broken.jpg", bytes: broken }), /couldn't be read/);
  assert.deepEqual(await listSpaceUploads(db, "uploader"), []);
});

test("TikTok and Instagram thumbnails come from the video page", async () => {
  const tt = parseVideoUrl("https://www.tiktok.com/@sam/video/7300000000000000000")!, ig = parseVideoUrl("https://www.instagram.com/reel/C2BelawtIyG/")!;
  const seen: { url: string; ua: string }[] = [];
  const pages = (cover: boolean) => (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input), ua = new Headers(init?.headers).get("User-Agent") ?? "";
    seen.push({ url, ua });
    if (url.includes("tiktok.com") && !ua.startsWith("facebookexternalhit"))
      return new Response(cover ? `<script>{"desc":"Morning \\u0026 night","cover":"https:\\u002F\\u002Fp16.tiktokcdn.com\\u002Fc.image?a=1&b=2"}</script>` : "<html></html>");
    if (url.includes("tiktok.com")) return new Response(`<meta property="og:image" content="https://p16.tiktokcdn.com/card.jpeg?a=1&amp;b=2">`);
    if (url.includes("instagram.com")) return new Response(`<meta property="og:image" content="https://scontent.cdninstagram.com/v/reel.jpg?x=1&amp;y=2" />`);
    return new Response("", { status: 404 });
  }) as typeof fetch;
  assert.deepEqual(await videoDetails(tt, pages(true)), { title: "Morning & night", thumbnail: "https://p16.tiktokcdn.com/c.image?a=1&b=2" });
  assert.deepEqual(await videoDetails(tt, pages(false)), { title: "", thumbnail: "https://p16.tiktokcdn.com/card.jpeg?a=1&b=2" }, "falls back to the link-preview card");
  assert.deepEqual(await videoDetails(ig, pages(true)), { title: "", thumbnail: "https://scontent.cdninstagram.com/v/reel.jpg?x=1&y=2" });
  assert.ok(seen.every(call => call.ua), "page fetches send a user agent");
});

test("video thumbnails are fetched once on save and cleaned up when the link goes", async () => {
  const calls: string[] = [];
  const fetcher = (async (input: RequestInfo | URL) => {
    const url = String(input); calls.push(url);
    if (url.startsWith("https://www.youtube.com/oembed")) return Response.json({ title: "Morning routine" });
    if (url.startsWith("https://i.ytimg.com/")) return new Response(PNG_1PX);
    if (url.startsWith("https://www.tiktok.com/")) return new Response("nope", { status: 500 });
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
  const yt = "https://www.youtube.com/watch?v=dQw4w9WgXcQ", tt = "https://www.tiktok.com/@sam/video/7300000000000000000";
  const first = await resolveSpaceVideos(db, bucket, "videos", [yt, tt], {}, fetcher);
  assert.equal(first[yt].title, "Morning routine");
  assert.ok(first[yt].file);
  assert.deepEqual(first[tt], { platform: "tiktok", title: "", file: null });
  const fetched = calls.length;
  const again = await resolveSpaceVideos(db, bucket, "videos", [yt, tt], first, fetcher);
  assert.equal(calls.length, fetched, "already-resolved videos are not fetched again");
  assert.deepEqual(again, first);
  await resolveSpaceVideos(db, bucket, "videos", [], first, fetcher);
  assert.equal((await serveSpaceMedia(bucket, first[yt].file!)).status, 404, "removed video's thumbnail is deleted");
});

test("a creator has one space, stored sanitized, that they can hide and remove with its images", async () => {
  const noFetch = (async () => new Response("", { status: 404 })) as unknown as typeof fetch;
  assert.equal(await getCreatorSpace(db, "creator"), null);
  const image = await uploadSpaceImage(db, bucket, "creator", { name: "me.png", bytes: PNG_1PX });
  const first = await saveCreatorSpace(db, bucket, "creator", { html: `<p>Hi</p><img src="upload:me.png"><script>alert(1)</script>`, css: "p{color:red}" }, { fetcher: noFetch });
  assert.equal(first.space.html, `<p>Hi</p><img src="/space-media/${image.file}">`);
  assert.equal(first.removed, 1);
  assert.deepEqual(first.missingUploads, []);
  assert.deepEqual(await visibleCreatorSpace(db, "creator"), { html: first.space.html, css: "p{color:red}", videos: {} });

  const hidden = await saveCreatorSpace(db, bucket, "creator", { html: "<p>Hi</p>", css: "", enabled: false }, { fetcher: noFetch });
  assert.equal(hidden.removed, 0);
  assert.equal(await visibleCreatorSpace(db, "creator"), null);
  assert.equal(await visibleCreatorSpace(db, "someone-else"), null);

  await deleteCreatorSpace(db, bucket, "creator");
  assert.equal(await getCreatorSpace(db, "creator"), null);
  assert.equal((await serveSpaceMedia(bucket, image.file)).status, 404, "the space's images go with it");
  await assert.rejects(saveCreatorSpace(db, bucket, "creator", { html: "x".repeat(60_000), css: "y".repeat(60_000) }), /under 100 KB/);
  await assert.rejects(saveCreatorSpace(db, bucket, "creator", { html: "  ", css: "" }), /Add some HTML/);
});
