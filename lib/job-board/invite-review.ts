import type { D1Database } from "@/cloudflare-env";
import type { Question } from "@/lib/decisions/jev";
import { escape } from "@/lib/email-list/emails";
import { emailPlainText } from "@/lib/email/delivery";
import { listingStateById, type Decider } from "./decision-shadow";
import { INVITE_LIMITS, INVITE_REPORT_REASONS, type InviteReportReason } from "./invites";

// Spam check of invites (owner decision 2026-12-08: invites are on by default for listed creators, watched by Jev,
// never blocked automatically). The 10-minute cron asks Jev about a listing once it has sent a few invites, and again
// as more go out or one is reported. A flag emails the admins once per listing and severity (again only if the recommendation gets worse); an admin can then stop the brand from
// inviting at /dashboard/admin/invites. Nothing here blocks or delays an invite.

/** Review a listing once it has this many invites, and again every this many more. */
const REVIEW_EVERY = 3;
const BATCH = 5;
/** An alert claim older than this is treated as abandoned (the run died mid-send). */
const CLAIM_TTL_MS = 10 * 60_000;
/** Jev's spam probability at or above this flags the listing. */
export const SPAM_THRESHOLD = 0.5;

export const INVITE_QUESTIONS: Record<string, Question> = {
  spam: {
    type: "noul",
    instructions: "This brand is using \"invite to apply\" as spam: inviting creators whose work doesn't fit the listing, inviting to a scam, low-pay or misleading listing, inviting far more creators than the listing needs, or creators are reporting the invites.",
  },
  recommendation: {
    type: "choice",
    instructions: "What should a careful moderator do about this brand's invites?",
    criteria: {
      fine: "Fine: a real listing, and the invited creators plausibly fit it.",
      watch: "Watch: probably fine, but something is off (fit, volume, pay or reports).",
      spam: "Stop: the invites are spam or the listing is a scam.",
    },
  },
};

interface Candidate { job_id: string; invites: number; reported: number; last_report: string | null; reviewed: number | null; reviewed_at: string | null; notified_severity: number | null }

/** What Jev sees: the listing as creators see it, the invite numbers, and the invited creators' public headline and
 * niches. No account ids, names or email addresses. */
export async function inviteState(db: D1Database, jobId: string, now = new Date()) {
  const listing = await listingStateById(db, jobId);
  if (!listing) return null;
  const stats = await db.prepare(`SELECT COUNT(*) AS invites,
      SUM(CASE WHEN i.created_at>=? THEN 1 ELSE 0 END) AS last_day,
      SUM(CASE WHEN i.sent_at IS NOT NULL AND i.failed_at IS NULL THEN 1 ELSE 0 END) AS sent,
      SUM(CASE WHEN i.reported_at IS NOT NULL THEN 1 ELSE 0 END) AS reported,
      SUM(CASE WHEN EXISTS (SELECT 1 FROM board_applications a WHERE a.job_id=i.job_id AND a.user_id=i.creator_user_id) THEN 1 ELSE 0 END) AS applied,
      (SELECT COUNT(*) FROM board_applications a WHERE a.job_id=?) AS applications,
      (SELECT published_at FROM board_jobs WHERE id=?) AS published_at
    FROM board_invites i WHERE i.job_id=?`).bind(new Date(now.getTime() - 86400_000).toISOString(), jobId, jobId, jobId)
    .first<{ invites: number; last_day: number; sent: number; reported: number; applied: number; applications: number; published_at: string | null }>();
  const brandWeek = await db.prepare(`SELECT COUNT(*) AS n FROM board_invites WHERE created_at>=? AND brand_user_id IN (SELECT brand_user_id FROM board_invites WHERE job_id=?)`)
    .bind(new Date(now.getTime() - 7 * 86400_000).toISOString(), jobId).first<{ n: number }>();
  const reasons = (await db.prepare("SELECT report_reason FROM board_invites WHERE job_id=? AND reported_at IS NOT NULL").bind(jobId).all<{ report_reason: InviteReportReason }>())
    .results.map(row => INVITE_REPORT_REASONS[row.report_reason] ?? row.report_reason);
  const invited = (await db.prepare(`SELECT p.profile_json FROM board_invites i JOIN board_creator_profiles p ON p.user_id=i.creator_user_id WHERE i.job_id=? ORDER BY i.created_at LIMIT ?`)
    .bind(jobId, INVITE_LIMITS.perListing).all<{ profile_json: string }>()).results.map(row => {
      const profile = JSON.parse(row.profile_json) as { headline?: string; niches?: string };
      return { headline: profile.headline ?? "", niches: profile.niches ?? "" };
    });
  return {
    listing,
    invites: {
      limit_per_listing: INVITE_LIMITS.perListing, created: stats?.invites ?? 0, created_last_24h: stats?.last_day ?? 0, sent: stats?.sent ?? 0,
      reported_by_creators: stats?.reported ?? 0, report_reasons: reasons, invited_creators_who_applied: stats?.applied ?? 0,
      brand_invites_last_7_days_all_listings: brandWeek?.n ?? 0,
    },
    listing_activity: { applications_received: stats?.applications ?? 0, days_live: stats?.published_at ? Math.floor((now.getTime() - Date.parse(stats.published_at)) / 86400_000) : null },
    invited_creators: invited,
  };
}

export interface ReviewAlert { jobId: string; company: string; title: string; spam: number | null; recommendation: string | null; invites: number; reported: number }
type AdminSend = (alert: ReviewAlert) => Promise<unknown>;

/** Cron: ask Jev about listings whose invites changed enough since the last look; email the admins about new flags. */
export async function reviewInvites(db: D1Database, decider: Decider, notify: AdminSend, now = new Date()) {
  const candidates = (await db.prepare(`SELECT i.job_id, COUNT(*) AS invites, SUM(CASE WHEN i.reported_at IS NOT NULL THEN 1 ELSE 0 END) AS reported,
      MAX(i.reported_at) AS last_report, r.invites_reviewed AS reviewed, r.reviewed_at, r.notified_severity
    FROM board_invites i LEFT JOIN board_invite_reviews r ON r.job_id=i.job_id GROUP BY i.job_id
    HAVING (COUNT(*)>=? AND (r.invites_reviewed IS NULL OR COUNT(*)>=r.invites_reviewed+?)) OR (MAX(i.reported_at) IS NOT NULL AND (r.reviewed_at IS NULL OR MAX(i.reported_at)>r.reviewed_at))
    ORDER BY MAX(i.created_at) LIMIT ?`).bind(REVIEW_EVERY, REVIEW_EVERY, BATCH).all<Candidate>()).results;
  let reviewed = 0, flagged = 0, notified = 0;
  for (const row of candidates) {
    const state = await inviteState(db, row.job_id, now);
    if (!state) continue;
    let answers: Record<string, unknown> | null = null, model: string | null = null, error: string | null = null;
    try { const decision = await decider(state, INVITE_QUESTIONS); answers = decision.answers; model = decision.model; }
    catch (caught) { error = (caught instanceof Error ? caught.message : String(caught)).slice(0, 500); }
    const spamAnswer = answers?.spam as { type?: string; noul?: number } | undefined;
    const choiceAnswer = answers?.recommendation as { type?: string; choice?: string } | undefined;
    const spam = spamAnswer?.type === "noul" && typeof spamAnswer.noul === "number" ? spamAnswer.noul : null;
    const recommendation = choiceAnswer?.type === "choice" ? choiceAnswer.choice ?? null : null;
    const isFlag = (spam !== null && spam >= SPAM_THRESHOLD) || recommendation === "spam";
    // A failed call is retried next run: it doesn't move invites_reviewed forward.
    await db.prepare(`INSERT INTO board_invite_reviews (job_id, invites_reviewed, model, answers_json, error, spam_score, flagged, reviewed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (job_id) DO UPDATE SET invites_reviewed=CASE WHEN excluded.error IS NULL THEN excluded.invites_reviewed ELSE board_invite_reviews.invites_reviewed END,
        model=excluded.model, answers_json=excluded.answers_json, error=excluded.error, spam_score=excluded.spam_score,
        flagged=MAX(board_invite_reviews.flagged, excluded.flagged), reviewed_at=CASE WHEN excluded.error IS NULL THEN excluded.reviewed_at ELSE board_invite_reviews.reviewed_at END`)
      .bind(row.job_id, error ? (row.reviewed ?? 0) : row.invites, model, answers ? JSON.stringify(answers) : null, error, spam, isFlag ? 1 : 0, error ? (row.reviewed_at ?? "") : now.toISOString()).run();
    if (error) { console.warn("Invite review failed", row.job_id, error); continue; }
    reviewed++;
    if (!isFlag) continue;
    flagged++;
    // One alert per flagged state: a new one only when the recommendation gets more severe. The claim is atomic, so
    // overlapping runs can't both send, and it is released if the send fails, and the listing is queued for another look so the next run retries.
    const severity = recommendation === "spam" ? 2 : 1;
    const claim = await db.prepare(`UPDATE board_invite_reviews SET notify_claimed_at=? WHERE job_id=? AND notified_severity<?
      AND (notify_claimed_at IS NULL OR notify_claimed_at<?)`).bind(now.toISOString(), row.job_id, severity, new Date(now.getTime() - CLAIM_TTL_MS).toISOString()).run();
    if (!claim.meta.changes) continue;
    const job = await db.prepare("SELECT company, title FROM board_jobs WHERE id=?").bind(row.job_id).first<{ company: string; title: string }>();
    try {
      await notify({ jobId: row.job_id, company: job?.company ?? "", title: job?.title ?? "", spam, recommendation, invites: row.invites, reported: row.reported });
    } catch (caught) {
      console.warn("Invite review alert failed", row.job_id, caught instanceof Error ? caught.message : caught);
      await db.prepare("UPDATE board_invite_reviews SET notify_claimed_at=NULL, invites_reviewed=0 WHERE job_id=?").bind(row.job_id).run();
      continue;
    }
    await db.prepare("UPDATE board_invite_reviews SET notified_at=?, notified_severity=MAX(notified_severity, ?), notify_claimed_at=NULL WHERE job_id=?").bind(now.toISOString(), severity, row.job_id).run();
    notified++;
  }
  return { candidates: candidates.length, reviewed, flagged, notified };
}

/** The email admins get when Jev flags a listing's invites. */
export function inviteAlertEmail(alert: ReviewAlert, origin: string) {
  const subject = `Invites flagged as possible spam: ${alert.company}`.replace(/[\r\n]+/g, " ").slice(0, 200);
  const score = alert.spam === null ? "no score" : `${Math.round(alert.spam * 100)}% spam`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#292524">
<h1 style="font-size:20px">${escape(subject)}</h1>
<p><strong>${escape(alert.title)}</strong> (${escape(alert.company)}) has sent ${alert.invites} invite${alert.invites === 1 ? "" : "s"}${alert.reported ? `, ${alert.reported} reported by creators` : ""}.</p>
<p>Jev: ${escape(score)}${alert.recommendation ? `, recommends “${escape(alert.recommendation)}”` : ""}. Nothing was blocked: invites keep sending until you stop the brand.</p>
<p><a href="${origin}/dashboard/admin/invites" style="display:inline-block;padding:12px 18px;background:#1A1614;color:white;border-radius:6px;text-decoration:none">Review invites</a></p></div>`;
  return { subject, html, text: emailPlainText(html) };
}
