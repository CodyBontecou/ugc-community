import { test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations, jobBoardMigrations } from "./test-migrations";

test("0009 keeps brand listings and their applications, and drops external rows and source tables", async () => {
  const mf = new Miniflare({ modules: true, script: "export default {fetch(){return new Response('test')}}", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
  try {
    const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
    const names = await jobBoardMigrations();
    const last = names.indexOf("0009_remove_external_listings.sql");
    await applyJobBoardMigrations(db, names.slice(0, last));
    const at = "2026-12-01T12:00:00.000Z";
    await db.batch([
      db.prepare(`INSERT INTO board_jobs (id, source_kind, status, campaign_key, company, title, description, compensation_type, cash_amount, application_email,
        verified_at, submitter_user_id, submitter_email, created_at, updated_at, published_at, featured_paid_at, featured_until, featured_amount_cents, company_website, submission_terms, review_flags)
        VALUES ('brand', 'direct', 'published', 'brand-campaign', 'Brand', 'Role', 'Brief', 'cash', 250, 'apply@example.com', ?, 'user-1', 'owner@example.com', ?, ?, ?, ?, ?, 4900, 'https://brand.example', '{"pay":1}', '[{"code":"x"}]')`)
        .bind(at, at, at, at, at, at),
      db.prepare(`INSERT INTO board_jobs (id, source_kind, status, source_key, source_url, company, title, description, created_at, updated_at)
        VALUES ('scraped', 'external', 'rejected', 'reddit:abc:post', 'https://www.reddit.com/r/ugc/comments/abc/', 'Employer needs review', 'Old', 'Old', ?, ?)`).bind(at, at),
      db.prepare(`INSERT INTO board_applications (id, job_id, user_id, recipient, reply_email, job_title, company, profile_json, message, status, created_at)
        VALUES ('app-1', 'brand', 'creator-1', 'apply@example.com', 'creator@example.com', 'Role', 'Brand', '{}', 'Hi', 'sent', ?)`).bind(at),
    ]);
    await applyJobBoardMigrations(db, names.slice(last));

    const rows = await db.prepare("SELECT * FROM board_jobs").all<Record<string, unknown>>();
    assert.deepEqual(rows.results.map(row => row.id), ["brand"]);
    const brand = rows.results[0];
    for (const column of ["source_kind", "source_key", "source_url", "source_published_at", "captured_at"]) assert.equal(column in brand, false, column);
    assert.equal(brand.campaign_key, "brand-campaign"); assert.equal(brand.cash_amount, 250); assert.equal(brand.application_email, "apply@example.com");
    assert.equal(brand.submitter_user_id, "user-1"); assert.equal(brand.featured_amount_cents, 4900); assert.equal(brand.featured_until, at);
    assert.equal(brand.company_website, "https://brand.example"); assert.equal(brand.submission_terms, '{"pay":1}'); assert.equal(brand.review_flags, '[{"code":"x"}]');
    assert.equal((await db.prepare("SELECT job_id FROM board_applications").first<{ job_id: string }>())?.job_id, "brand");

    const tables = (await db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all<{ name: string }>()).results.map(row => row.name);
    for (const table of ["board_sources", "board_observations", "board_imports", "board_import_errors", "board_sync_state", "board_validation_window", "board_qualifications", "board_jobs_stash"]) assert.ok(!tables.includes(table), table);
    const indexes = (await db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='board_jobs' AND name NOT LIKE 'sqlite_%'").all<{ name: string }>()).results.map(row => row.name).sort();
    assert.deepEqual(indexes, ["board_jobs_company_slug", "board_jobs_edit_of", "board_jobs_featured", "board_jobs_one_open_edit", "board_jobs_owner_created", "board_jobs_public"]);
    // The application's foreign key still points at the rebuilt table.
    await assert.rejects(() => db.prepare(`INSERT INTO board_applications (id, job_id, user_id, recipient, reply_email, job_title, company, profile_json, message, status, created_at)
      VALUES ('app-2', 'missing-job', 'creator-2', 'a@example.com', 'b@example.com', 'Role', 'Brand', '{}', 'Hi', 'sent', ?)`).bind(at).run(), /FOREIGN KEY/);
  } finally { await mf.dispose(); }
});

test("0009 rolls back entirely if an external row still has applications", async () => {
  const mf = new Miniflare({ modules: true, script: "export default {fetch(){return new Response('test')}}", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
  try {
    const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
    const names = await jobBoardMigrations();
    const last = names.indexOf("0009_remove_external_listings.sql");
    await applyJobBoardMigrations(db, names.slice(0, last));
    const at = "2026-12-01T12:00:00.000Z";
    await db.batch([
      db.prepare("INSERT INTO board_jobs (id, source_kind, company, title, description, created_at, updated_at) VALUES ('scraped', 'external', 'Brand', 'Role', 'Brief', ?, ?)").bind(at, at),
      db.prepare(`INSERT INTO board_applications (id, job_id, user_id, recipient, reply_email, job_title, company, profile_json, message, status, created_at)
        VALUES ('app-1', 'scraped', 'creator-1', 'a@example.com', 'b@example.com', 'Role', 'Brand', '{}', 'Hi', 'sent', ?)`).bind(at),
    ]);
    await assert.rejects(() => applyJobBoardMigrations(db, names.slice(last)), /FOREIGN KEY/);
    assert.equal((await db.prepare("SELECT source_kind FROM board_jobs WHERE id='scraped'").first<{ source_kind: string }>())?.source_kind, "external");
    assert.ok(await db.prepare("SELECT name FROM sqlite_master WHERE name='board_sources'").first());
  } finally { await mf.dispose(); }
});

test("0026 rebuilds board_jobs with foreign keys on, keeping every row, application and index", async () => {
  const mf = new Miniflare({ modules: true, script: "export default {fetch(){return new Response('test')}}", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
  try {
    const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
    const names = await jobBoardMigrations();
    const at = names.indexOf("0026_needs_changes.sql");
    assert.ok(at > 0);
    await applyJobBoardMigrations(db, names.slice(0, at));
    // D1 runs with foreign keys enforced.
    await db.prepare("PRAGMA foreign_keys = ON").run();
    assert.equal((await db.prepare("PRAGMA foreign_keys").first<{ foreign_keys: number }>())?.foreign_keys, 1);

    const columns = (await db.prepare("PRAGMA table_info(board_jobs)").all<{ name: string; type: string }>()).results;
    const statuses = ["pending_review", "published", "rejected", "closed"];
    const stamp = "2026-12-01T12:00:00.000Z";
    for (const [i, status] of statuses.entries()) {
      const values = columns.map(c => c.name === "id" ? `job-${i}` : c.name === "status" ? status : c.name === "campaign_key" ? `campaign-${i}`
        : c.type === "REAL" ? 12.5 + i : c.type === "INTEGER" ? 4900 + i : `${c.name}-${i}-${stamp}`);
      await db.prepare(`INSERT INTO board_jobs (${columns.map(c => c.name).join(",")}) VALUES (${columns.map(() => "?").join(",")})`).bind(...values).run();
      for (const n of [1, 2]) {
        await db.prepare(`INSERT INTO board_applications (id, job_id, user_id, recipient, reply_email, job_title, company, profile_json, message, status, created_at)
          VALUES (?, ?, ?, 'a@example.com', 'b@example.com', 'Role', 'Brand', '{}', 'Hi', 'sent', ?)`).bind(`app-${i}-${n}`, `job-${i}`, `creator-${n}`, stamp).run();
      }
    }
    const jobsBefore = (await db.prepare("SELECT * FROM board_jobs ORDER BY id").all()).results;
    const appsBefore = (await db.prepare("SELECT * FROM board_applications ORDER BY id").all()).results;
    const indexesBefore = (await db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='board_jobs' AND name NOT LIKE 'sqlite_%'").all<{ name: string }>()).results.map(r => r.name).sort();
    assert.equal(jobsBefore.length, 4); assert.equal(appsBefore.length, 8);

    await applyJobBoardMigrations(db, names.slice(at, at + 1));

    assert.deepEqual((await db.prepare("SELECT * FROM board_jobs ORDER BY id").all()).results, jobsBefore);
    assert.deepEqual((await db.prepare("SELECT * FROM board_applications ORDER BY id").all()).results, appsBefore);
    const indexesAfter = (await db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='board_jobs' AND name NOT LIKE 'sqlite_%'").all<{ name: string }>()).results.map(r => r.name).sort();
    assert.deepEqual(indexesAfter, indexesBefore);
    assert.deepEqual((await db.prepare("PRAGMA foreign_key_check").all()).results, []);
    // The foreign key still points at the new table, and no stash is left behind.
    const fks = (await db.prepare("PRAGMA foreign_key_list(board_applications)").all<{ table: string }>()).results;
    assert.deepEqual(fks.map(f => f.table), ["board_jobs"]);
    assert.equal(await db.prepare("SELECT name FROM sqlite_master WHERE name='board_jobs_stash'").first(), null);
    await assert.rejects(() => db.prepare(`INSERT INTO board_applications (id, job_id, user_id, recipient, reply_email, job_title, company, profile_json, message, status, created_at)
      VALUES ('app-x', 'missing-job', 'creator-2', 'a@example.com', 'b@example.com', 'Role', 'Brand', '{}', 'Hi', 'sent', ?)`).bind(stamp).run(), /FOREIGN KEY/);

    await db.prepare("UPDATE board_jobs SET status='needs_changes' WHERE id='job-0'").run();
    assert.equal((await db.prepare("SELECT status FROM board_jobs WHERE id='job-0'").first<{ status: string }>())?.status, "needs_changes");
    await assert.rejects(() => db.prepare("UPDATE board_jobs SET status='bogus' WHERE id='job-1'").run(), /CHECK/);
    assert.ok(await db.prepare("SELECT name FROM sqlite_master WHERE name='board_job_clarifications'").first());
  } finally { await mf.dispose(); }
});

test("0030 lets community reports take profile_images and keeps the reports already filed", async () => {
  const mf = new Miniflare({ modules: true, script: "export default {fetch(){return new Response('test')}}", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
  try {
    const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
    const names = await jobBoardMigrations();
    const at = names.indexOf("0030_profile_image_reports.sql");
    await applyJobBoardMigrations(db, names.slice(0, at));
    const insert = (id: string, type: string) => db.prepare(`INSERT INTO community_reports (id, subject_type, subject_id, owner_user_id, reporter_key, reason, created_at)
      VALUES (?, ?, 'subject', 'creator-1', 'anon:1', 'other', 1)`).bind(id, type).run();
    // As production ran 0023: profile_images is refused.
    await assert.rejects(insert("r-before", "profile_images"), /CHECK constraint/);
    await insert("r-1", "testimonial");
    await applyJobBoardMigrations(db, names.slice(at));
    await insert("r-2", "profile_images");
    const rows = await db.prepare("SELECT id, subject_type FROM community_reports ORDER BY id").all<{ id: string; subject_type: string }>();
    assert.deepEqual(rows.results, [{ id: "r-1", subject_type: "testimonial" }, { id: "r-2", subject_type: "profile_images" }]);
    // One open report per reporter and subject still holds.
    await assert.rejects(insert("r-3", "profile_images"), /UNIQUE constraint/);
    const indexes = (await db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='community_reports' AND name NOT LIKE 'sqlite_%'").all<{ name: string }>()).results.map(row => row.name).sort();
    assert.deepEqual(indexes, ["community_reports_once", "community_reports_open"]);
  } finally { await mf.dispose(); }
});
