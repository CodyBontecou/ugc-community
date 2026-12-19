import * as z from "zod";
import type { D1Database } from "@/cloudflare-env";
import { ApplicationError } from "./applications";
import { publicCreator } from "./profiles";
import type { VideoMap } from "./space-video";
import { REPORT_REASONS, type ReportReason } from "./space-report-reasons";
export { REPORT_REASONS, type ReportReason, type ReportTarget } from "./space-report-reasons";

/**
 * Moderation for creator custom spaces. Anyone viewing a space can report it; reports are counted once per
 * reporter. A space reported by AUTO_HIDE_REPORTS different reporters is hidden until an admin reviews it. Admins
 * keep (dismiss the reports), hide (with a note the creator sees) or restore a space. A creator who edits a hidden
 * space asks for a review; it stays hidden until an admin restores it.
 */

export const AUTO_HIDE_REPORTS = 3;
export const AUTO_HIDE_NOTE = `Hidden automatically after reports from ${AUTO_HIDE_REPORTS} people. An admin will review it.`;

/** Where the report came from: the page's own public identifier, never the creator's account id. */
export const reportTargetSchema = z.object({
  source: z.enum(["share", "public", "application"]),
  id: z.string().trim().min(1).max(100),
});
export const reportInputSchema = reportTargetSchema.extend({
  reason: z.enum(Object.keys(REPORT_REASONS) as [ReportReason, ...ReportReason[]]),
  details: z.string().trim().max(500).default(""),
});

/** The creator behind a page someone reported from, or null when that page doesn't exist or isn't public. */
export async function reportedCreator(db: D1Database, target: z.infer<typeof reportTargetSchema>) {
  if (target.source === "share") {
    return (await db.prepare("SELECT user_id FROM board_creator_profiles WHERE share_id=?").bind(target.id).first<{ user_id: string }>())?.user_id ?? null;
  }
  if (target.source === "application") {
    return (await db.prepare("SELECT user_id FROM board_applications WHERE id=? AND status='sent'").bind(target.id).first<{ user_id: string }>())?.user_id ?? null;
  }
  return (await publicCreator(db, target.id))?.userId ?? null;
}

/** A stable, non-reversible key for an anonymous reporter, so one person counts once. */
export async function anonymousReporterKey(ip: string, salt: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}:${ip}`));
  return `ip:${[...new Uint8Array(digest)].slice(0, 16).map(byte => byte.toString(16).padStart(2, "0")).join("")}`;
}

export interface ReportResult { counted: boolean; openReports: number; autoHidden: boolean; firstReport: boolean }

/**
 * Records a report on a creator's visible space. A second report from the same reporter while the first is open is
 * not counted again. Creators can't report their own space.
 */
export async function reportSpace(db: D1Database, report: { userId: string; reporterKey: string; reporterUserId: string | null; reason: ReportReason; details: string; page: string }, now = Date.now()): Promise<ReportResult> {
  if (report.reporterUserId === report.userId) throw new ApplicationError("You can’t report your own space", 400);
  const space = await db.prepare("SELECT enabled, moderation FROM creator_spaces WHERE user_id=?").bind(report.userId).first<{ enabled: number; moderation: string }>();
  if (!space?.enabled || space.moderation !== "ok") throw new ApplicationError("This space isn’t shown any more", 404);
  const inserted = await db.prepare(`INSERT OR IGNORE INTO creator_space_reports (id, user_id, reporter_key, reporter_user_id, reason, details, page, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(crypto.randomUUID(), report.userId, report.reporterKey, report.reporterUserId, report.reason, report.details.slice(0, 500), report.page.slice(0, 200), now).run();
  const open = (await db.prepare("SELECT COUNT(*) AS n FROM creator_space_reports WHERE user_id=? AND resolved_at IS NULL").bind(report.userId).first<{ n: number }>())?.n ?? 0;
  let autoHidden = false;
  if (inserted.meta.changes && open >= AUTO_HIDE_REPORTS) {
    const hidden = await db.prepare("UPDATE creator_spaces SET moderation='hidden', moderation_note=?, moderated_at=?, review_requested_at=NULL WHERE user_id=? AND moderation='ok'")
      .bind(AUTO_HIDE_NOTE, now, report.userId).run();
    autoHidden = Boolean(hidden.meta.changes);
  }
  return { counted: Boolean(inserted.meta.changes), openReports: open, autoHidden, firstReport: Boolean(inserted.meta.changes) && open === 1 };
}

export interface QueueItem {
  userId: string; name: string; shareId: string; publicSlug: string | null;
  html: string; css: string; videos: VideoMap; enabled: boolean;
  moderation: "ok" | "hidden"; note: string | null; moderatedAt: number | null; reviewRequestedAt: number | null; updatedAt: number;
  reports: { id: string; reason: ReportReason; details: string; page: string; signedIn: boolean; createdAt: number }[];
}

/** Spaces that need a look: open reports, auto-hidden, or hidden and edited since (review requested). Oldest first. */
export async function moderationQueue(db: D1Database, limit = 50): Promise<QueueItem[]> {
  const spaces = (await db.prepare(`SELECT s.user_id, s.html, s.css, s.videos_json, s.enabled, s.moderation, s.moderation_note, s.moderated_at,
      s.review_requested_at, s.updated_at, p.profile_json, p.share_id, p.public_slug,
      (SELECT MIN(created_at) FROM creator_space_reports r WHERE r.user_id=s.user_id AND r.resolved_at IS NULL) AS first_open
    FROM creator_spaces s JOIN board_creator_profiles p ON p.user_id=s.user_id
    WHERE EXISTS (SELECT 1 FROM creator_space_reports r WHERE r.user_id=s.user_id AND r.resolved_at IS NULL)
      OR s.review_requested_at IS NOT NULL OR (s.moderation='hidden' AND s.moderation_note=?)
    ORDER BY COALESCE(first_open, s.review_requested_at, s.moderated_at) LIMIT ?`).bind(AUTO_HIDE_NOTE, limit)
    .all<{ user_id: string; html: string; css: string; videos_json: string; enabled: number; moderation: "ok" | "hidden"; moderation_note: string | null; moderated_at: number | null; review_requested_at: number | null; updated_at: number; profile_json: string; share_id: string; public_slug: string | null }>()).results;
  if (!spaces.length) return [];
  const reports = (await db.prepare(`SELECT id, user_id, reason, details, page, reporter_user_id, created_at FROM creator_space_reports
    WHERE resolved_at IS NULL AND user_id IN (${spaces.map(() => "?").join(",")}) ORDER BY created_at`).bind(...spaces.map(space => space.user_id))
    .all<{ id: string; user_id: string; reason: ReportReason; details: string; page: string; reporter_user_id: string | null; created_at: number }>()).results;
  return spaces.map(space => {
    let name = "Creator", videos: VideoMap = {};
    try { name = String(JSON.parse(space.profile_json).name || name); } catch { /* keep default */ }
    try { videos = JSON.parse(space.videos_json); } catch { /* none */ }
    return {
      userId: space.user_id, name, shareId: space.share_id, publicSlug: space.public_slug, html: space.html, css: space.css, videos,
      enabled: Boolean(space.enabled), moderation: space.moderation, note: space.moderation_note, moderatedAt: space.moderated_at,
      reviewRequestedAt: space.review_requested_at, updatedAt: space.updated_at,
      reports: reports.filter(report => report.user_id === space.user_id).map(report => ({ id: report.id, reason: report.reason, details: report.details, page: report.page, signedIn: Boolean(report.reporter_user_id), createdAt: report.created_at })),
    };
  });
}

export const moderationActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("keep") }),
  z.object({ action: z.literal("restore") }),
  z.object({ action: z.literal("hide"), note: z.string().trim().min(5, "Tell the creator why (at least 5 characters)").max(500) }),
]);

/**
 * keep: the space is fine; open reports are dismissed (an auto-hidden space comes back).
 * hide: hidden with a note the creator sees; open reports are resolved as hidden.
 * restore: shown again (after the creator fixed it); open reports are dismissed.
 */
export async function moderateSpace(db: D1Database, userId: string, raw: unknown, now = Date.now()) {
  const input = moderationActionSchema.parse(raw);
  const exists = await db.prepare("SELECT 1 AS found FROM creator_spaces WHERE user_id=?").bind(userId).first();
  if (!exists) throw new ApplicationError("Space not found", 404);
  const resolve = (resolution: "dismissed" | "hidden") =>
    db.prepare("UPDATE creator_space_reports SET resolved_at=?, resolution=? WHERE user_id=? AND resolved_at IS NULL").bind(now, resolution, userId);
  if (input.action === "hide") {
    await db.batch([
      db.prepare("UPDATE creator_spaces SET moderation='hidden', moderation_note=?, moderated_at=?, review_requested_at=NULL WHERE user_id=?").bind(input.note, now, userId),
      resolve("hidden"),
    ]);
  } else {
    await db.batch([
      db.prepare("UPDATE creator_spaces SET moderation='ok', moderation_note=NULL, moderated_at=?, review_requested_at=NULL WHERE user_id=?").bind(now, userId),
      resolve("dismissed"),
    ]);
  }
}

export async function openSpaceReportCount(db: D1Database) {
  return (await db.prepare(`SELECT COUNT(DISTINCT s.user_id) AS n FROM creator_spaces s WHERE s.review_requested_at IS NOT NULL
    OR (s.moderation='hidden' AND s.moderation_note=?) OR EXISTS (SELECT 1 FROM creator_space_reports r WHERE r.user_id=s.user_id AND r.resolved_at IS NULL)`)
    .bind(AUTO_HIDE_NOTE).first<{ n: number }>())?.n ?? 0;
}
