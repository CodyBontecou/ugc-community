import { MAX_VIDEOS, VIDEO_PLATFORMS } from "./space-video";
import { ALLOWED_TAGS, DROPPED_WITH_CONTENT, GLOBAL_ATTRIBUTES, SPACE_LIMITS, SPACE_STARTER, SPACE_VARIABLES, TAG_ATTRIBUTES, spaceDocument } from "./profile-space";

/**
 * The Agent Skill (SKILL.md) creators give their coding agent so it writes a custom space that works here.
 * Generated from the sanitizer's own constants, so the rules it states are the rules we enforce.
 * Served at /skills/ugc-profile-space/SKILL.md.
 */
export function spaceSkillMarkdown(site = "https://ugc.community") {
  const list = (items: readonly string[]) => items.map(item => `\`${item}\``).join(", ");
  const perTag = Object.entries(TAG_ATTRIBUTES).map(([tag, attributes]) => `\`<${tag}>\`: ${list(attributes)}`).join("; ");
  const variables = Object.entries(SPACE_VARIABLES).map(([name, value]) => `- \`${name}\`: ${value}`).join("\n");
  // The real wrapper, with markers where the creator's code goes, so a local preview matches the site exactly.
  const preview = spaceDocument("SPACE_HTML", ".space-css{}", "light", "local-preview", { origin: site })
    .replace("SPACE_HTML", "\n<!-- paste space.html here -->\n").replace(".space-css{}", "\n/* paste space.css here (the policy blocks <link> stylesheets, as on the site) */\n")
    .replace("<body>", `<body style="max-width:${SPACE_LIMITS.maxWidth}px;margin:0 auto">`);
  return `---
name: ugc-profile-space
description: Build or edit a creator's custom HTML/CSS "space" for their ugc.community profile. Use when the user asks for a ugc.community profile space, custom profile section, or MySpace-style profile code for ugc.community.
---

# ugc.community profile space

A space is one section of the creator's own HTML and CSS, shown under their profile card on ugc.community: on their shared profile link, their public creator page (if they opted in) and the profile brands open from their job applications. Brands read it when deciding whom to hire, so it should be clear, honest and quick to scan.

You write two files, \`space.html\` and \`space.css\`. The creator opens them in ugc.community under **Quick-apply profile → Custom HTML & CSS** (${site}/apply-profile), checks the live preview, and saves. You cannot publish for them: there is no API for this.

## The environment

The space runs inside a sandboxed iframe: it is its own HTML document, so \`vw\` units and \`@media (max-width: …)\` measure the space, not the browser window. Plan for these constraints; code that ignores them is removed on save or does nothing.

- **No JavaScript.** Scripts, inline event handlers (\`onclick\`, …) and \`javascript:\` links are removed, and the page's security policy blocks them anyway. Anything interactive must be HTML/CSS: \`<details>\`/\`<summary>\`, \`:hover\`, \`:focus-within\`, \`:target\`, CSS animations and transitions. There are no form inputs, so \`:checked\` tricks don't work.
- **No network.** Nothing loads from other sites: no remote images, web fonts, stylesheets, \`@import\` or \`url(https://…)\`. Images come from the creator's uploads (see Images) or tiny inline \`data:\` URIs.
- **Fonts.** Use the system font stacks below. \`--ugc-font-display\` names Instrument Serif first but it cannot load inside the space, so it renders as Georgia.
- **Links** (\`http:\`, \`https:\`, \`mailto:\` only) always open in a new tab. Other schemes are removed.
- **Size.** HTML and CSS together: at most ${SPACE_LIMITS.maxCodeChars / 1000} KB.
- **Width.** Fluid: the width of the profile column, from about ${SPACE_LIMITS.phoneWidth}px on phones up to ${SPACE_LIMITS.maxWidth}px on wide screens. If you want a narrower look, set a \`max-width\` on your outer element and center it. Make it responsive: fluid widths, \`flex-wrap\`, \`grid-template-columns: repeat(auto-fit, minmax(…, 1fr))\`, no fixed widths over 320px.
- **Height** fits the content automatically, up to ${SPACE_LIMITS.maxHeight}px; beyond that the space scrolls. Don't use \`100vh\`/\`height: 100%\` on the root: the frame sizes to your content, so viewport-height layouts collapse or grow without end.
- **Background.** The frame is transparent over the site's light or dark page. Set your own \`background\` and \`color\` on your outer element so it reads on both: that's the simplest choice. If you want the design to change with the site's theme, style \`:root[data-theme="dark"]\` too (the theme is set on \`<html>\` inside the frame).
- **Your CSS only styles your space.** It cannot change the profile card or the rest of ugc.community, so selectors don't need prefixes. Still wrap everything in one outer element (e.g. \`<section class="space">\`) to hold the padding and background.
- **Motion.** \`<marquee>\`, \`<center>\` and CSS animation work, for that MySpace feel. Keep motion small, and put animations inside \`@media (prefers-reduced-motion: no-preference)\`.

## What survives

- **Tags kept:** ${list(ALLOWED_TAGS)}, plus \`<ugc-video>\` (see Videos). Any other tag is unwrapped (its text stays). These are removed with their content: ${list(DROPPED_WITH_CONTENT)} (a \`<style>\` element's CSS is moved into the CSS instead).
- **Image addresses:** \`upload:<file name>\`, \`/space-media/…\` or a small \`data:image/…\` URI. Any other \`src\` is removed.
- **Attributes kept on any tag:** ${list(GLOBAL_ATTRIBUTES)}. Per tag: ${perTag}. Everything else, including \`target\` and \`rel\`, is removed (links get a new-tab target automatically).
- **CSS:** anything except \`@import\`, \`@font-face\`, \`@charset\`, \`@namespace\`, \`url()\` other than inline images, \`expression()\` and \`-moz-binding\`. Comments are dropped. Inline \`style\` attributes follow the same rules.
- Unclosed tags are closed, and text is escaped.

## Images

New image uploads are paused on ugc.community, so don't ask the creator to upload images. Images they uploaded before still work: refer to them by file name with \`upload:\`, and ugc.community swaps in the real address when the creator saves:

\`\`\`html
<img src="upload:portrait.jpg" alt="Sam filming a skincare routine">
\`\`\`

It works in CSS too: \`background-image: url(upload:texture.png)\`. Names match case-insensitively. Use only names the creator says they already uploaded; if a name has no matching upload when they save, the editor tells them. Otherwise design without photos, or with video cards (see Videos). Addresses the editor inserts look like \`/space-media/<id>.jpg\`: keep those as they are. Always write useful \`alt\` text.

## Videos

Video links become cards with the video's thumbnail and title that open the video on its platform in a new tab (no player runs on the profile):

\`\`\`html
<ugc-video src="https://www.youtube.com/watch?v=VIDEO_ID"></ugc-video>
\`\`\`

Supported: ${Object.values(VIDEO_PLATFORMS).join(", ")} video links (YouTube watch/shorts/youtu.be, \`tiktok.com/@user/video/ID\`, \`instagram.com/p|reel/ID\`, \`vimeo.com/ID\`). Up to ${MAX_VIDEOS} per space. Thumbnails are fetched when the creator saves; Instagram cards have none. Anything inside the tag is ignored. Each card is

\`\`\`html
<a class="ugc-video" data-platform="youtube" href="…"> (plus data-thumb="none" when there is no thumbnail)<span class="ugc-video-thumb"><img …><span class="ugc-video-play"></span></span><span class="ugc-video-meta"><span class="ugc-video-platform">YouTube</span><span class="ugc-video-title">…</span></span></a>
\`\`\`

so you can restyle \`.ugc-video\` and its parts (e.g. lay several out in a grid; the default card is at most 340px wide). Never invent video links: use the creator's.

## Variables

Defined on \`:root\` for you to use or ignore:

${variables}

## Content rules

ugc.community shows spaces to brands next to job applications. Keep it to the creator's own work and facts.

- Only facts the creator gave you. Never invent follower counts, brand names, rates, results or testimonials: leave \`[PLACEHOLDERS]\` for anything you don't know and tell the creator to fill them in.
- No fake buttons or forms that look like ugc.community's (no "Apply", "Pay", "Log in"), no payment requests or off-platform payment instructions, and nothing that impersonates a brand.
- Readable text: at least 14px body text and 4.5:1 contrast against your own background.
- Anyone viewing a space can report it, and ugc.community admins hide spaces that break these rules. A hidden space stays hidden until an admin reviews the creator's changes.

## Workflow

1. Use what the creator has already told you. If you can ask them, ask about anything missing (what they make, links, style); if you can't, leave \`[PLACEHOLDERS]\` and list them when you hand over.
2. Write \`space.html\` (markup only: no \`<html>\`, \`<head>\` or \`<body>\`) and \`space.css\`.
3. Check it against the rules above: no scripts, no remote URLs, under ${SPACE_LIMITS.maxCodeChars / 1000} KB, works from ${SPACE_LIMITS.phoneWidth}px to ${SPACE_LIMITS.maxWidth}px wide, readable on light and dark.
4. To preview locally, paste your code into this wrapper (the same document ugc.community builds, light theme, all variables defined), save it as \`preview.html\` and open it in a browser. To check the dark page, change \`data-theme=\"light\"\` to \`data-theme=\"dark\"\` and add \`style=\"background:#0A0A0A;--ugc-text:#EDEDED;--ugc-link:#FF9A8B\"\` to \`<html>\`. Narrow the window to check phones:

\`\`\`html
${preview}
\`\`\`

5. Tell the creator to open ${site}/apply-profile, expand **Custom HTML & CSS**, use **Open .html file** and **Open .css file** (or paste), check the preview, and press **Save**. The editor says if anything was removed.

## Starter

\`space.html\`:

\`\`\`html
${SPACE_STARTER.html}
\`\`\`

\`space.css\`:

\`\`\`css
${SPACE_STARTER.css}
\`\`\`
`;
}
