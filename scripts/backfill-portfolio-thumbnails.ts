/**
 * Fetches thumbnails for portfolio links that have none (TikTok's oEmbed stopped returning them on 2026-12-09, and
 * Instagram had none before), stores them in CREATOR_MEDIA under portfolio-media/ and sets media_file.
 *
 *   pnpm tsx scripts/backfill-portfolio-thumbnails.ts            # dry run: lists what it would store
 *   pnpm tsx scripts/backfill-portfolio-thumbnails.ts --apply    # production
 *   pnpm tsx scripts/backfill-portfolio-thumbnails.ts --apply --env staging
 *
 * Only rows still without a thumbnail are updated, so it is safe to run again.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { IMAGE_TYPES, detectImage, getImage, stripImageMetadata, videoDetails } from "../lib/job-board/space-media";
import { parseVideoUrl } from "../lib/job-board/space-video";

const apply = process.argv.includes("--apply");
const staging = process.argv.includes("--env") && process.argv[process.argv.indexOf("--env") + 1] === "staging";
const env = staging ? ["--env", "staging"] : [];
const bucket = staging ? "ugc-creator-media-staging" : "ugc-creator-media";
const wrangler = (args: string[]) => execFileSync("npx", ["wrangler", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
const sql = (command: string) => JSON.parse(wrangler(["d1", "execute", "JOB_BOARD", "--remote", "--json", ...env, "--command", command]))[0].results;
const quote = (value: string) => `'${value.replace(/'/g, "''")}'`;

const rows: { id: string; url: string; platform: string }[] = sql("SELECT id, url, platform FROM creator_portfolio_items WHERE kind='link' AND media_file IS NULL ORDER BY created_at");
console.log(`${rows.length} link(s) without a thumbnail${apply ? "" : " (dry run)"}`);
const dir = mkdtempSync(join(tmpdir(), "portfolio-thumbs-"));
let stored = 0;
try {
  for (const row of rows) {
    const link = parseVideoUrl(row.url);
    const details = link ? await videoDetails(link) : { thumbnail: null };
    const bytes = details.thumbnail ? await getImage(fetch, details.thumbnail).catch(() => null) : null;
    const type = bytes && detectImage(bytes);
    if (!bytes || !type) { console.log(`  skip ${row.platform} ${row.url}: no thumbnail`); continue; }
    const file = `${crypto.randomUUID().replace(/-/g, "")}.${type}`;
    console.log(`  ${row.platform} ${row.url} -> ${file} (${bytes.length} B)`);
    if (!apply) continue;
    const path = join(dir, file);
    writeFileSync(path, stripImageMetadata(bytes, type));
    wrangler(["r2", "object", "put", `${bucket}/portfolio-media/${file}`, "--remote", "--file", path,
      "--content-type", IMAGE_TYPES[type], "--cache-control", "public, max-age=86400"]);
    sql(`UPDATE creator_portfolio_items SET media_file=${quote(file)} WHERE id=${quote(row.id)} AND media_file IS NULL`);
    stored++;
  }
} finally { rmSync(dir, { recursive: true, force: true }); }
if (apply) console.log(`Stored ${stored} thumbnail(s).`);
