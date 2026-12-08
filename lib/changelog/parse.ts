/**
 * The weekly changelog's markdown (content/changelog/<monday>.md): a "## For creators" and/or "## For brands" section,
 * each a bullet list. Only `**bold**`, `[links](/path)`, `code` and plain text are understood, so the page and the
 * emails render the same thing and nothing in a file can inject HTML. Anything else fails the build (generate-changelog).
 */

export const AUDIENCES = ["creators", "brands"] as const;
export type Audience = (typeof AUDIENCES)[number];

export type Inline =
  | { type: "text"; text: string }
  | { type: "strong"; text: string }
  | { type: "code"; text: string }
  | { type: "link"; text: string; href: string };

/** One bullet: a bold lead-in title (optional) and the rest of the line. */
export interface ChangelogEntry { title: string; body: Inline[] }
export interface ChangelogWeek { week: string; creators: ChangelogEntry[]; brands: ChangelogEntry[] }

const HEADINGS: Record<string, Audience> = { "for creators": "creators", "for brands": "brands" };
const SAFE_HREF = /^(\/(?!\/)[^\s]*|https:\/\/[^\s]+)$/;

export function parseInline(source: string): Inline[] {
  const parts: Inline[] = [];
  const pattern = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)|`([^`]+)`/g;
  let last = 0;
  for (const match of source.matchAll(pattern)) {
    if (match.index! > last) parts.push({ type: "text", text: source.slice(last, match.index) });
    if (match[1] !== undefined) parts.push({ type: "strong", text: match[1] });
    else if (match[2] !== undefined) {
      if (!SAFE_HREF.test(match[3])) throw new Error(`Changelog link must be a site path or https URL: ${match[3]}`);
      parts.push({ type: "link", text: match[2], href: match[3] });
    } else parts.push({ type: "code", text: match[4] });
    last = match.index! + match[0].length;
  }
  if (last < source.length) parts.push({ type: "text", text: source.slice(last) });
  return parts;
}

function entry(line: string): ChangelogEntry {
  const body = parseInline(line.trim());
  const [first] = body;
  if (first?.type !== "strong") return { title: "", body };
  const rest = body.slice(1);
  if (rest[0]?.type === "text") rest[0] = { type: "text", text: rest[0].text.replace(/^\s+/, "") };
  return { title: first.text.trim(), body: rest.filter(part => part.type !== "text" || part.text) };
}

/** Parses one week's file body (front matter already removed). Throws on anything it doesn't understand. */
export function parseWeek(week: string, markdown: string): ChangelogWeek {
  const result: ChangelogWeek = { week, creators: [], brands: [] };
  let audience: Audience | null = null, current: string | null = null;
  const flush = () => { if (audience && current !== null) result[audience].push(entry(current)); current = null; };
  for (const raw of markdown.split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim()) { flush(); continue; }
    const heading = line.match(/^##\s+(.+)$/);
    if (heading) {
      flush();
      audience = HEADINGS[heading[1].trim().toLowerCase()] ?? null;
      if (!audience) throw new Error(`${week}: unknown changelog section "${heading[1]}" (use "For creators" or "For brands")`);
      continue;
    }
    if (!audience) throw new Error(`${week}: text before the first "## For creators" / "## For brands" heading`);
    if (/^[-*]\s+/.test(line)) { flush(); current = line.replace(/^[-*]\s+/, ""); continue; }
    if (current !== null && /^\s+/.test(raw)) { current += ` ${line.trim()}`; continue; }
    throw new Error(`${week}: only bullet lists are allowed in a section, got "${line.slice(0, 60)}"`);
  }
  flush();
  return result;
}

export const plainText = (parts: Inline[]) => parts.map(part => part.text).join("");
