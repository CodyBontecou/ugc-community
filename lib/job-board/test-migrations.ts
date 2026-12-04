import { readdir, readFile } from "node:fs/promises";
import type { D1Database } from "@/cloudflare-env";

const folder = new URL("../../migrations/job-board/", import.meta.url);
export const jobBoardMigrations = async () => (await readdir(folder)).filter(name => name.endsWith(".sql")).sort();

/**
 * Tests: apply job-board migrations in order (all of them by default). Each file runs as one batch, which D1 runs in
 * one transaction, as `wrangler d1 migrations apply` does: 0009 relies on that for its deferred foreign key check.
 */
export async function applyJobBoardMigrations(db: D1Database, names?: string[]) {
  for (const name of names ?? await jobBoardMigrations()) {
    const sql = await readFile(new URL(name, folder), "utf8");
    await db.batch(sql.replace(/^--.*$/gm, "").split(";").filter(s => s.trim()).map(statement => db.prepare(statement)));
  }
}
