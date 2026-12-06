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
    assert.deepEqual(indexes, ["board_jobs_company_slug", "board_jobs_featured", "board_jobs_owner_created", "board_jobs_public"]);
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
