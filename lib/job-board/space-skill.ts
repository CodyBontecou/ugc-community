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
  const preview = spaceDocument("SPACE_HTML", ".space-css{}", "light", "local-preview")
    .replace("SPACE_HTML", "\n<!-- paste space.html here -->\n").replace(".space-css{}", "\n/* paste space.css here (the policy blocks <link> stylesheets, as on the site) */\n")
    .replace("<body>", `<body style="max-width:${SPACE_LIMITS.cardWidth}px;margin:0 auto">`);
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
- **No network.** Nothing loads from anywhere: no remote images, web fonts, stylesheets, \`@import\` or \`url(https://…)\`. Images must be inline \`data:image/png|jpeg|gif|webp;base64,…\` URIs, and they count toward the size limit, so keep them small. Prefer CSS shapes, gradients and text over images.
- **Fonts.** Use the system font stacks below. \`--ugc-font-display\` names Instrument Serif first but it cannot load inside the space, so it renders as Georgia.
- **Links** (\`http:\`, \`https:\`, \`mailto:\` only) always open in a new tab. Other schemes are removed.
- **Size.** HTML and CSS together: at most ${SPACE_LIMITS.maxCodeChars / 1000} KB.
- **Width.** ${SPACE_LIMITS.cardWidth}px on desktop, the full screen width minus 32px on phones (often 343–398px). Make it responsive: fluid widths, \`flex-wrap\`, \`grid-template-columns: repeat(auto-fit, minmax(…, 1fr))\`, no fixed widths over 320px.
- **Height** fits the content automatically, up to ${SPACE_LIMITS.maxHeight}px; beyond that the space scrolls. Don't use \`100vh\`/\`height: 100%\` on the root: the frame sizes to your content, so viewport-height layouts collapse or grow without end.
- **Background.** The frame is transparent over the site's light or dark page. Set your own \`background\` and \`color\` on your outer element so it reads on both: that's the simplest choice. If you want the design to change with the site's theme, style \`:root[data-theme="dark"]\` too (the theme is set on \`<html>\` inside the frame).
- **Your CSS only styles your space.** It cannot change the profile card or the rest of ugc.community, so selectors don't need prefixes. Still wrap everything in one outer element (e.g. \`<section class="space">\`) to hold the padding and background.
- **Motion.** \`<marquee>\`, \`<center>\` and CSS animation work, for that MySpace feel. Keep motion small, and put animations inside \`@media (prefers-reduced-motion: no-preference)\`.

## What survives

- **Tags kept:** ${list(ALLOWED_TAGS)}. Any other tag is unwrapped (its text stays). These are removed with their content: ${list(DROPPED_WITH_CONTENT)} (a \`<style>\` element's CSS is moved into the CSS instead).
- **Attributes kept on any tag:** ${list(GLOBAL_ATTRIBUTES)}. Per tag: ${perTag}. Everything else, including \`target\` and \`rel\`, is removed (links get a new-tab target automatically).
- **CSS:** anything except \`@import\`, \`@font-face\`, \`@charset\`, \`@namespace\`, \`url()\` other than inline images, \`expression()\` and \`-moz-binding\`. Comments are dropped. Inline \`style\` attributes follow the same rules.
- Unclosed tags are closed, and text is escaped.

## Variables

Defined on \`:root\` for you to use or ignore:

${variables}

## Content rules

ugc.community shows spaces to brands next to job applications. Keep it to the creator's own work and facts.

- Only facts the creator gave you. Never invent follower counts, brand names, rates, results or testimonials: leave \`[PLACEHOLDERS]\` for anything you don't know and tell the creator to fill them in.
- No fake buttons or forms that look like ugc.community's (no "Apply", "Pay", "Log in"), no payment requests or off-platform payment instructions, and nothing that impersonates a brand.
- Readable text: at least 14px body text and 4.5:1 contrast against your own background.

## Workflow

1. Use what the creator has already told you. If you can ask them, ask about anything missing (what they make, links, style); if you can't, leave \`[PLACEHOLDERS]\` and list them when you hand over.
2. Write \`space.html\` (markup only: no \`<html>\`, \`<head>\` or \`<body>\`) and \`space.css\`.
3. Check it against the rules above: no scripts, no remote URLs, under ${SPACE_LIMITS.maxCodeChars / 1000} KB, works from 343px to ${SPACE_LIMITS.cardWidth}px wide, readable on light and dark.
4. To preview locally, paste your code into this wrapper (the same document ugc.community builds, light theme, all variables defined), save it as \`preview.html\` and open it in a browser. To check the dark page, change \`data-theme=\"light\"\` to \`data-theme=\"dark\"\` and add \`style=\"background:#14110F;--ugc-text:#F3EFEC;--ugc-link:#FF9A8B\"\` to \`<html>\`. Narrow the window to check phones:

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
