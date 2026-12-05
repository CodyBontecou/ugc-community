import { Parser } from "htmlparser2";
import { MAX_VIDEOS, VIDEO_CARD_CSS, parseVideoUrl, videoCardHtml, type VideoMap } from "./space-video";

/**
 * Creator custom space: one optional HTML/CSS section a creator writes themselves (MySpace style), shown under
 * their profile card. This module runs on the server (on save and render) and in the browser (the editor preview).
 *
 * Safety comes in layers, and the iframe is the one that matters:
 * 1. The space renders in a sandboxed iframe (`SPACE_SANDBOX`) with an opaque origin: it cannot read the page, its
 *    cookies or session, submit forms, navigate the page, or draw outside its box.
 * 2. The space document starts with a Content-Security-Policy that blocks every request (images only as data: URIs)
 *    and runs no script except ours, by nonce: a few lines that report the content height so the frame can fit it.
 * 3. Saved code is reduced to an allowlist of tags, attributes and URL schemes. Links always open a new tab.
 *
 * The skill served at /skills/ugc-profile-space/SKILL.md is generated from these constants: change the rules
 * here and the documentation coding agents read changes with them.
 */

/** Widths: profile pages are fluid, about 343px on phones up to 1136px (the 1200px container less its padding). */
export const SPACE_LIMITS = { maxCodeChars: 100_000, maxHeight: 8000, minHeight: 40, phoneWidth: 343, maxWidth: 1136 } as const;

/** Scripts run only for our height reporter (CSP nonce). `allow-popups-to-escape-sandbox` lets links open normal tabs. */
export const SPACE_SANDBOX = "allow-scripts allow-popups allow-popups-to-escape-sandbox";
/** `origin` is the site's own origin: images load only from its /space-media/ path (uploads and video thumbnails). */
export const spaceCsp = (nonce: string, origin: string) =>
  `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src data: ${origin}/space-media/; base-uri 'none'; form-action 'none'`;
export const SPACE_MESSAGE = "ugc-space-height";

export const ALLOWED_TAGS = [
  "div", "span", "p", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "dl", "dt", "dd", "strong", "b", "em", "i", "u", "s",
  "small", "mark", "br", "hr", "blockquote", "q", "cite", "code", "pre", "kbd", "a", "img", "section", "article", "header", "footer",
  "aside", "nav", "main", "figure", "figcaption", "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption", "sup", "sub",
  "abbr", "time", "details", "summary", "wbr", "center", "marquee",
] as const;
/** Removed together with everything inside them (a <style> element's CSS is moved to the CSS instead). */
export const DROPPED_WITH_CONTENT = [
  "script", "style", "template", "noscript", "iframe", "frame", "frameset", "object", "embed", "applet", "textarea", "select",
  "option", "title", "head", "svg", "math", "canvas", "audio", "video", "noembed", "noframes", "xmp", "plaintext", "button",
] as const;
export const GLOBAL_ATTRIBUTES = ["class", "id", "title", "lang", "dir", "style", "aria-*"] as const;
export const TAG_ATTRIBUTES: Record<string, readonly string[]> = {
  a: ["href"], img: ["src", "alt", "width", "height"], td: ["colspan", "rowspan"], th: ["colspan", "rowspan", "scope"],
  ol: ["start", "reversed"], time: ["datetime"], details: ["open"], marquee: ["direction", "behavior", "scrollamount", "loop"],
};

const ALLOWED = new Set<string>(ALLOWED_TAGS), DROPPED = new Set<string>(DROPPED_WITH_CONTENT);
const VOID_TAGS = new Set(["br", "hr", "img", "wbr"]);
const GLOBAL = new Set<string>(GLOBAL_ATTRIBUTES);
const SAFE_LINK = /^(https?:|mailto:)/i;
const SAFE_IMAGE = /^data:image\/(png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]+$/i;
/** Files uploaded to ugc.community (or saved video thumbnails), always written as a site-relative path. */
export const MEDIA_PATH = /^\/space-media\/[a-z0-9]{16,40}\.(webp|png|jpe?g|gif)$/;
const safeImage = (value: string) => SAFE_IMAGE.test(value.trim()) || MEDIA_PATH.test(value.trim());
const escapeText = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttribute = (text: string) => escapeText(text).replace(/"/g, "&quot;");
// Browsers ignore whitespace and control characters inside a URL scheme ("java\tscript:").
const plainUrl = (value: string) => value.replace(/[\u0000- \u007f-\u009f]+/g, "");

export interface SanitizeReport { removed: number; movedStyles: string[]; videos: string[] }
export const emptyReport = (): SanitizeReport => ({ removed: 0, movedStyles: [], videos: [] });

/**
 * Allowlisted HTML: unknown tags are unwrapped, dangerous ones removed with their content, attributes filtered.
 * `report.removed` counts what was taken out; CSS from <style> elements lands in `report.movedStyles`.
 */
export function sanitizeSpaceHtml(html: string, report: SanitizeReport = emptyReport(), options: { videos?: VideoMap; expandVideos?: boolean } = {}) {
  // Stored code keeps the creator's <ugc-video> tags (normalized); cards are built only when the space is shown.
  const video = (link: NonNullable<ReturnType<typeof parseVideoUrl>>) => options.expandVideos === false
    ? `<ugc-video src="${escapeAttribute(link.url)}"></ugc-video>` : videoCardHtml(link, options.videos?.[link.url]);
  let out = "", dropping = 0, inStyle = false;
  const open: string[] = [];
  const parser = new Parser({
    onopentag(name, attributes) {
      if (!dropping && name === "style") { inStyle = true; report.movedStyles.push(""); dropping++; return; }
      // <ugc-video src="…">: a supported video link becomes a thumbnail card; anything inside the tag is ignored.
      if (!dropping && name === "ugc-video") {
        const link = parseVideoUrl(attributes.src ?? "");
        if (link && !report.videos.includes(link.url) && report.videos.length < MAX_VIDEOS) { report.videos.push(link.url); out += video(link); }
        else if (link && report.videos.includes(link.url)) out += video(link);
        else report.removed++;
        dropping++;
        return;
      }
      if (dropping || DROPPED.has(name)) { if (!dropping) report.removed++; if (!VOID_TAGS.has(name)) dropping++; return; }
      if (!ALLOWED.has(name)) { report.removed++; return; }
      const kept: string[] = [];
      for (const [rawName, value] of Object.entries(attributes)) {
        const attribute = rawName.toLowerCase();
        const allowed = (GLOBAL.has(attribute) || TAG_ATTRIBUTES[name]?.includes(attribute) || /^aria-[a-z-]+$/.test(attribute))
          && !(attribute === "href" && !SAFE_LINK.test(plainUrl(value)))
          && !(attribute === "src" && !safeImage(value));
        if (!allowed) { report.removed++; continue; }
        kept.push(`${attribute}="${escapeAttribute(attribute === "style" ? sanitizeSpaceCss(value) : value)}"`);
      }
      if (name === "a") kept.push('target="_blank"', 'rel="noopener noreferrer nofollow ugc"');
      out += `<${name}${kept.length ? ` ${kept.join(" ")}` : ""}>`;
      if (!VOID_TAGS.has(name)) open.push(name);
    },
    ontext(text) {
      if (inStyle && dropping === 1) report.movedStyles[report.movedStyles.length - 1] += text;
      else if (!dropping) out += escapeText(text);
    },
    onclosetag(name) {
      // The parser closes every tag it opened (void ones at once), so the depth count stays balanced.
      if (dropping) { if (!VOID_TAGS.has(name)) dropping--; if (!dropping) inStyle = false; return; }
      if (VOID_TAGS.has(name) || !ALLOWED.has(name)) return;
      const index = open.lastIndexOf(name);
      if (index === -1) return;
      while (open.length > index) out += `</${open.pop()}>`;
    },
  }, { decodeEntities: true, lowerCaseTags: true, lowerCaseAttributeNames: true, recognizeSelfClosing: true });
  parser.write(html);
  parser.end();
  while (open.length) out += `</${open.pop()}>`;
  report.movedStyles = report.movedStyles.map(css => css.trim()).filter(Boolean);
  return out;
}

/**
 * CSS that stays inside its own document: no imports, fonts or outside urls, and no "<" that could end the
 * surrounding <style> element. The CSP blocks any request this misses.
 */
export function sanitizeSpaceCss(css: string) {
  return css
    .replace(/\/\*[\s\S]*?(\*\/|$)/g, "")
    .replace(/@(import|charset|namespace)[^;{}]*;?/gi, "")
    .replace(/@font-face\s*\{[^}]*\}?/gi, "")
    .replace(/url\(\s*(['"]?)([\s\S]*?)\1\s*\)/gi, (match, _quote: string, url: string) => safeImage(url) ? match : "none")
    .replace(/(expression|javascript|behavior|-moz-binding)\s*[:(]/gi, "blocked-")
    .replace(/</g, "\\3c ");
}

/**
 * Replaces `upload:<file name>` (in src attributes and CSS url()) with the creator's uploaded file of that name, so an
 * agent can refer to images by the names the creator will upload them under. Unknown names are left for the sanitizer.
 */
export function resolveUploads(code: string, uploads: { originalName: string; file: string }[]) {
  const byName = new Map(uploads.map(upload => [upload.originalName.toLowerCase(), upload.file]));
  return code.replace(/upload:([^"')\s]+)/gi, (match, name: string) => {
    const file = byName.get(decodeURIComponent(name).toLowerCase());
    return file ? `/space-media/${file}` : match;
  });
}

/** What gets stored: clean HTML (video tags kept), and the CSS with any <style> elements from the HTML appended. */
export function cleanSpace(input: { html: string; css: string }, uploads: { originalName: string; file: string }[] = []) {
  const report = emptyReport();
  const resolvedHtml = resolveUploads(input.html, uploads);
  // upload: names with no matching upload are dropped by the sanitizer; list them so the creator knows what to upload.
  const unresolved = [...new Set([...`${resolvedHtml}\n${input.css}`.matchAll(/upload:([^"')\s]+)/gi)].map(match => match[1])
    .filter(name => !uploads.some(upload => upload.originalName.toLowerCase() === decodeURIComponent(name).toLowerCase())))];
  const html = sanitizeSpaceHtml(resolvedHtml, report, { expandVideos: false });
  const inputCss = resolveUploads(input.css, uploads);
  const css = sanitizeSpaceCss([inputCss.trim(), ...report.movedStyles.map(style => resolveUploads(style, uploads))].filter(Boolean).join("\n\n"));
  // CSS comments are dropped too, but losing them is not worth a warning.
  const cssChanged = sanitizeSpaceCss(inputCss) !== inputCss.replace(/\/\*[\s\S]*?(\*\/|$)/g, "");
  return { html, css, videos: report.videos, unresolved, removed: report.removed + (cssChanged ? 1 : 0), movedStyles: report.movedStyles.length };
}

/** Variables and defaults every space gets. Documented in the skill. */
export const SPACE_VARIABLES = {
  "--ugc-font-display": `"Instrument Serif", Georgia, "Times New Roman", serif`,
  "--ugc-font-body": `system-ui, -apple-system, "Segoe UI", sans-serif`,
  "--ugc-text": "#1A1614 (light) / #F3EFEC (dark)",
  "--ugc-link": "#A83B2D (light) / #FF9A8B (dark)",
  "--ugc-coral": "#FF9A8B", "--ugc-rose": "#FF6B95", "--ugc-sun": "#FFC65C", "--ugc-peach": "#FFF5F3", "--ugc-butter": "#FFF1D1",
} as const;

/**
 * The document the iframe shows. Code is sanitized again here, so old rows get today's rules. `scheme` is the site
 * theme (also set as data-theme on <html>): the frame must match it, or browsers paint an opaque backdrop behind it.
 * `nonce` must be fresh and unguessable per render: it is the only thing that lets our height script run.
 */
export function spaceDocument(html: string, css: string, scheme: "light" | "dark", nonce: string, options: { origin: string; videos?: VideoMap }) {
  const dark = scheme === "dark";
  const report = emptyReport();
  const body = sanitizeSpaceHtml(html, report, { videos: options.videos });
  const styles = sanitizeSpaceCss([css, ...report.movedStyles].join("\n"));
  const reporter = `(function(){var last=0;function send(){var h=Math.ceil(document.documentElement.getBoundingClientRect().height);`
    + `if(h!==last){last=h;parent.postMessage({type:${JSON.stringify(SPACE_MESSAGE)},height:h},"*")}}`
    + `new ResizeObserver(send).observe(document.documentElement);addEventListener("load",send);send()})()`;
  return `<!doctype html><html data-theme="${scheme}"><head><meta charset="utf-8">`
    + `<meta http-equiv="Content-Security-Policy" content="${spaceCsp(nonce, options.origin)}"><meta name="referrer" content="no-referrer">`
    + `<meta name="viewport" content="width=device-width,initial-scale=1"><style>:root{color-scheme:${scheme};`
    + `--ugc-font-display:${SPACE_VARIABLES["--ugc-font-display"]};--ugc-font-body:${SPACE_VARIABLES["--ugc-font-body"]};`
    + `--ugc-text:${dark ? "#F3EFEC" : "#1A1614"};--ugc-link:${dark ? "#FF9A8B" : "#A83B2D"};--ugc-coral:#FF9A8B;--ugc-rose:#FF6B95;`
    + `--ugc-sun:#FFC65C;--ugc-peach:#FFF5F3;--ugc-butter:#FFF1D1}html{background:transparent;color:var(--ugc-text)}`
    + `body{margin:0;font-family:var(--ugc-font-body);line-height:1.5;overflow-wrap:anywhere}img{max-width:100%;height:auto}`
    + `a{color:var(--ugc-link)}${VIDEO_CARD_CSS}</style><style>${styles}</style></head><body>${body}`
    + `<script nonce="${nonce}">${reporter}</script></body></html>`;
}

/** A starting point for the editor's empty state. */
export const SPACE_STARTER = {
  html: `<section class="space">\n  <h2>Hi, I’m [YOUR NAME]</h2>\n  <p>Write anything here: what you make, who you’ve worked with, what you’re into.</p>\n</section>`,
  css: `.space {\n  padding: 32px;\n  border-radius: 24px;\n  background: var(--ugc-butter);\n  color: #1A1614;\n}\n.space h2 {\n  font: 40px/1.05 var(--ugc-font-display);\n  font-weight: 400;\n  margin: 0 0 8px;\n}`,
};
