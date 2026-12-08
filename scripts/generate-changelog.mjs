import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import matter from "gray-matter";
import { parseWeek } from "../lib/changelog/parse.ts";

// Workers can't read content files at runtime, so the weekly changelog files are bundled as JSON before every build
// (like the tutorials). The markdown itself is parsed and rendered by lib/changelog, so the page and the emails match.
const source = path.resolve("content/changelog");
const files = (await readdir(source)).filter(file => /^\d{4}-\d{2}-\d{2}\.md$/.test(file)).sort().reverse();
const weeks = await Promise.all(files.map(async file => {
  const { data, content } = matter(await readFile(path.join(source, file), "utf8"));
  const week = data.week instanceof Date ? data.week.toISOString().slice(0, 10) : String(data.week ?? "");
  if (week !== file.slice(0, 10)) throw new Error(`${file}: front matter week (${week}) must match the file name`);
  if (new Date(`${week}T00:00:00Z`).getUTCDay() !== 1) throw new Error(`${file}: a week starts on a Monday`);
  parseWeek(week, content); // Fails the build on anything the page and emails can't render.
  return { week, markdown: content.trim() };
}));
const out = path.resolve("content/changelog.generated.json");
const json = `${JSON.stringify(weeks, null, 2)}\n`;
if (process.argv.includes("--check")) {
  const current = await readFile(out, "utf8").catch(() => "");
  if (current !== json) { console.error("content/changelog.generated.json is out of date: run pnpm changelog:generate"); process.exit(1); }
} else await writeFile(out, json);
console.log(`Bundled ${weeks.length} changelog weeks`);
