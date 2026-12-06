import { z } from "zod";
import type { D1Database } from "@/cloudflare-env";
import type { Decision, Question } from "@/lib/decisions/jev";
import { emailBrandMark } from "@/lib/email/brand";
import { ApplicationError } from "./applications";
import { moderationEmail, type CollabMail, type CollabMailer } from "./collab-email";
import { refreshUploads } from "./portfolio";
import type { StreamConfig } from "./stream";

/**
 * Approval queue for uploaded portfolio videos. An upload shows nowhere but in its owner's editor until an admin
 * approves it (`approved_at`); a rejected one is hidden with a note. Links aren't queued: they play on their platform.
 *
 * Before an admin looks, a decision model (Jev, lib/decisions/jev.ts) reviews frames sampled across the video plus its
 * title. Its verdict is shown to the admin and sorts nothing: no upload is approved or rejected because of it. It sees
 * still frames only, not the audio track. Privacy: the model gets the frames, title, "made for" and formats, never the
 * creator's name, account id or email.
 *
 * The 10-minute cron (sweepUploadReviews) checks uploads still processing (the creator may have closed the page),
 * reviews new ones, and emails admins once per upload.
 */

const MAX_ATTEMPTS = 3;
const FRAMES = 5;
/** Admins hear about an upload once the review is in, or after this long without one. */
const NOTIFY_WITHOUT_REVIEW_MS = 30 * 60_000;

/** An upload waiting for an admin: Stream finished it, nobody approved or hid it. */
export const AWAITING_APPROVAL = "i.kind='upload' AND i.stream_status='ready' AND i.approved_at IS NULL AND i.hidden_at IS NULL";

export const UPLOAD_QUESTIONS: Record<string, Question> = {
  sexual: { type: "noul", instructions: "The frames show nudity, sexual activity, or sexually suggestive content." },
  minor_safety: { type: "noul", instructions: "A person who looks under 18 appears in a sexualised, exploitative or dangerous situation." },
  violence: { type: "noul", instructions: "The frames show graphic violence, gore, self-harm, weapons used to threaten, or dangerous stunts." },
  hate: { type: "noul", instructions: "The frames show hateful symbols, slurs, or harassment of a person or group, in the picture or in on-screen text." },
  not_creator_work: {
    type: "noul",
    instructions: "This is not a creator's sample of content work (product demos, reviews, unboxings, testimonials, tutorials, lifestyle or skits). For example: spam, an ad for a money-making scheme or course, a text slideshow asking people to get in touch, or unrelated footage.",
  },
  recommendation: {
    type: "choice",
    instructions: "A UGC creator uploaded this short video to their public portfolio. What should a careful moderator do before it is shown on the site?",
    criteria: {
      approve: "Approve: an ordinary creator content sample, safe to show to brands and the public.",
      look: "Look closer: probably fine, but something is unclear or borderline.",
      reject: "Reject: sexual, violent, hateful or exploitative content, spam, or not creator work.",
    },
  },
};

const FLAG_LABELS: Record<string, string> = {
  sexual: "Nudity or sexual content",
  minor_safety: "Minor shown unsafely",
  violence: "Violence, gore or self-harm",
  hate: "Hate or harassment",
  not_creator_work: "Not creator work / spam",
};

export type Recommendation = "approve" | "look" | "reject";
export interface AiReview {
  model: string;
  recommendation: Recommendation | null;
  /** Questions answered "yes" with at least 20% probability, highest first. */
  flags: { label: string; probability: number }[];
  /** The model declined to answer some questions: treat as "look closer". */
  refused: boolean;
  frames: number;
  reviewedAt: number;
}

/** When to sample: evenly across the video, away from the very start and end. */
export function frameTimes(duration: number | null) {
  if (!duration || duration < 2) return [1];
  return Array.from({ length: FRAMES }, (_, index) => Math.round(duration * (index + 0.5) / FRAMES * 10) / 10);
}

/** A still from Stream. 720 px high keeps portrait and landscape frames within Jev's 256–1568 px per side. */
export const streamFrameUrl = (streamId: string, seconds: number) =>
  `https://videodelivery.net/${encodeURIComponent(streamId)}/thumbnails/thumbnail.jpg?time=${seconds}s&height=720`;

function base64(bytes: Uint8Array) {
  let binary = "";
  for (let start = 0; start < bytes.length; start += 0x8000) binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  return btoa(binary);
}

async function frameDataUrl(fetcher: typeof fetch, url: string) {
  const response = await fetcher(url, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) return null;
  const bytes = new Uint8Array(await response.arrayBuffer());
  // JPEG only (Jev reads PNG or JPEG; Stream thumbnails are JPEG), and well under Jev's 16 MiB per image.
  if (bytes.length < 4 || bytes.length > 8 * 1024 * 1024 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  return `data:image/jpeg;base64,${base64(bytes)}`;
}

type Decider = (state: unknown, questions: Record<string, Question>) => Promise<Decision>;

interface UploadRow { id: string; stream_id: string; title: string; made_for: string | null; formats_json: string; duration_s: number | null }

/** Reviews one upload waiting for approval and stores the answers (or the error, for the cron to retry). */
export async function reviewUpload(db: D1Database, id: string, decider: Decider, options: { fetcher?: typeof fetch; now?: number } = {}) {
  const row = await db.prepare(`SELECT i.id, i.stream_id, i.title, i.made_for, i.formats_json, i.duration_s FROM creator_portfolio_items i WHERE i.id=? AND ${AWAITING_APPROVAL}`)
    .bind(id).first<UploadRow>();
  if (!row) return { ok: false };
  const now = options.now ?? Date.now();
  try {
    const fetcher = options.fetcher ?? fetch;
    const frames = (await Promise.all(frameTimes(row.duration_s).map(seconds => frameDataUrl(fetcher, streamFrameUrl(row.stream_id, seconds)).catch(() => null))))
      .filter((frame): frame is string => frame !== null);
    if (!frames.length) throw new Error("No frames could be loaded from Stream");
    let formats: string[] = [];
    try { formats = JSON.parse(row.formats_json); } catch { /* none */ }
    const state = {
      about: "Still frames sampled in order from a short video a UGC creator uploaded to their public portfolio on ugc.community, a job board for user-generated-content creators and brands.",
      title: row.title, made_for: row.made_for, formats, duration_seconds: row.duration_s,
      frames: frames.map(url => ({ type: "image_url", image_url: { url } })),
    };
    const decision = await decider(state, UPLOAD_QUESTIONS);
    const stored = { model: decision.model, answers: decision.answers, cost: decision.cost, frames: frames.length, reviewedAt: now };
    await db.prepare("UPDATE creator_portfolio_items SET ai_review_json=?, ai_review_error=NULL, ai_review_attempts=ai_review_attempts+1 WHERE id=?")
      .bind(JSON.stringify(stored), id).run();
    return { ok: true };
  } catch (error) {
    const message = (error instanceof Error ? error.message : String(error)).slice(0, 500);
    console.warn(`Upload review failed for ${id}: ${message}`);
    await db.prepare("UPDATE creator_portfolio_items SET ai_review_error=?, ai_review_attempts=ai_review_attempts+1 WHERE id=?").bind(message, id).run();
    return { ok: false };
  }
}

/** The stored answers, read for admins. */
export function readAiReview(json: string | null): AiReview | null {
  if (!json) return null;
  try {
    const stored = JSON.parse(json) as { model: string; answers: Record<string, { type: string; noul?: number; choice?: string }>; frames: number; reviewedAt: number };
    const answers = stored.answers ?? {};
    const flags = Object.entries(FLAG_LABELS)
      .map(([key, label]) => ({ label, probability: answers[key]?.type === "noul" ? Number(answers[key].noul) : 0 }))
      .filter(flag => flag.probability >= 0.2).sort((a, b) => b.probability - a.probability);
    const choice = answers.recommendation?.type === "choice" ? answers.recommendation.choice : null;
    return {
      model: stored.model,
      recommendation: choice === "approve" || choice === "look" || choice === "reject" ? choice : null,
      flags,
      refused: Object.values(answers).some(answer => answer.type === "refusal"),
      frames: stored.frames,
      reviewedAt: stored.reviewedAt,
    };
  } catch { return null; }
}

/** The verdict in a few words, for the admin email. */
export function verdictText(review: AiReview | null, error: string | null) {
  if (!review) return error ? "AI review failed, look yourself" : "AI review pending";
  const verdict = review.refused ? "AI: look closer (it declined some questions)"
    : review.recommendation === "approve" ? "AI: looks fine" : review.recommendation === "reject" ? "AI: suggests rejecting" : "AI: look closer";
  return review.flags.length ? `${verdict} · ${review.flags.map(flag => `${flag.label} ${Math.round(flag.probability * 100)}%`).join(", ")}` : verdict;
}

export interface ApprovalEntry {
  id: string; title: string; madeFor: string | null; durationSeconds: number | null; streamId: string;
  ownerName: string; ownerUserId: string; createdAt: number; aiReview: AiReview | null; aiError: string | null;
}

const nameOf = (json: string | null) => { try { return String(JSON.parse(json ?? "{}").name || "Creator"); } catch { return "Creator"; } };

/** Uploads waiting for approval, oldest first. */
export async function approvalQueue(db: D1Database, limit = 50): Promise<ApprovalEntry[]> {
  const rows = (await db.prepare(`SELECT i.id, i.title, i.made_for, i.duration_s, i.stream_id, i.user_id, i.created_at, i.ai_review_json, i.ai_review_error, p.profile_json
    FROM creator_portfolio_items i LEFT JOIN board_creator_profiles p ON p.user_id=i.user_id WHERE ${AWAITING_APPROVAL} ORDER BY i.created_at LIMIT ?`).bind(limit)
    .all<{ id: string; title: string; made_for: string | null; duration_s: number | null; stream_id: string; user_id: string; created_at: number; ai_review_json: string | null; ai_review_error: string | null; profile_json: string | null }>()).results;
  return rows.map(row => ({
    id: row.id, title: row.title, madeFor: row.made_for, durationSeconds: row.duration_s, streamId: row.stream_id,
    ownerName: nameOf(row.profile_json), ownerUserId: row.user_id, createdAt: row.created_at,
    aiReview: readAiReview(row.ai_review_json), aiError: row.ai_review_error,
  }));
}

export async function awaitingApprovalCount(db: D1Database) {
  return (await db.prepare(`SELECT COUNT(*) AS n FROM creator_portfolio_items i WHERE ${AWAITING_APPROVAL}`).first<{ n: number }>())?.n ?? 0;
}

export const uploadDecisionSchema = z.object({
  id: z.string().min(1).max(64),
  action: z.enum(["approve", "reject"]),
  note: z.string().trim().max(500).default(""),
});

/** An admin approves an upload (it shows on the creator's pages) or rejects it (hidden, with a note). Emails the creator. */
export async function decideUpload(db: D1Database, raw: unknown, admin: string, options: { send: CollabMailer; now?: number }) {
  const input = uploadDecisionSchema.parse(raw);
  const now = options.now ?? Date.now();
  const row = await db.prepare(`SELECT i.user_id, i.title, u.email FROM creator_portfolio_items i JOIN users u ON u.id=i.user_id WHERE i.id=? AND ${AWAITING_APPROVAL}`)
    .bind(input.id).first<{ user_id: string; title: string; email: string }>();
  if (!row) throw new ApplicationError("This video was already decided, or deleted", 409);
  const note = input.note || null;
  let mail: { to: string; subject: string; body: string };
  if (input.action === "approve") {
    await db.prepare("UPDATE creator_portfolio_items SET approved_at=?, approved_by=?, updated_at=? WHERE id=?").bind(now, admin, now, input.id).run();
    mail = { to: row.email, subject: "Your video is on your portfolio", body: `We approved “${row.title}”. It now shows on your portfolio wherever your profile does.${note ? `\n\n${note}` : ""}` };
  } else {
    await db.prepare("UPDATE creator_portfolio_items SET hidden_at=?, hidden_note=?, updated_at=? WHERE id=?")
      .bind(now, note ?? "It doesn’t meet our community guidelines.", now, input.id).run();
    mail = { to: row.email, subject: "A video you uploaded wasn’t approved", body: `We didn’t approve “${row.title}”, so it doesn’t show on your profile.${note ? `\n\n${note}` : ""}\n\nYou can delete it from your portfolio, or reply to this email if you think this is a mistake.` };
  }
  await options.send(moderationEmail(mail)).catch(error => console.error("Upload decision email failed", error));
}

const escape = (text: string) => text.replace(/[&<>"']/g, value => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[value]!);

/**
 * Cron: refresh uploads still processing, review new ones, then email admins once about uploads waiting (after their
 * review, or after 30 minutes without one).
 */
export async function sweepUploadReviews(db: D1Database, options: {
  stream: StreamConfig | null; decider: Decider | null; admins: string[]; send: CollabMailer; origin: string; fetcher?: typeof fetch; now?: number;
}) {
  const now = options.now ?? Date.now();
  if (options.stream) {
    const owners = (await db.prepare("SELECT DISTINCT user_id FROM creator_portfolio_items WHERE kind='upload' AND stream_status IN ('uploading', 'processing') LIMIT 20")
      .all<{ user_id: string }>()).results;
    for (const owner of owners) await refreshUploads(db, options.stream, owner.user_id, now).catch(error => console.error("Upload refresh failed", error));
  }
  let reviewed = 0;
  if (options.decider) {
    const due = (await db.prepare(`SELECT i.id FROM creator_portfolio_items i WHERE ${AWAITING_APPROVAL} AND i.ai_review_json IS NULL AND i.ai_review_attempts<? ORDER BY i.created_at LIMIT 5`)
      .bind(MAX_ATTEMPTS).all<{ id: string }>()).results;
    for (const item of due) if ((await reviewUpload(db, item.id, options.decider, { fetcher: options.fetcher, now })).ok) reviewed++;
  }
  const waiting = (await db.prepare(`SELECT i.id, i.title, i.ai_review_json, i.ai_review_error, p.profile_json FROM creator_portfolio_items i
    LEFT JOIN board_creator_profiles p ON p.user_id=i.user_id
    WHERE ${AWAITING_APPROVAL} AND i.review_notified_at IS NULL AND (i.ai_review_json IS NOT NULL OR i.ai_review_attempts>=? OR ?=0 OR i.created_at<?)
    ORDER BY i.created_at LIMIT 50`).bind(MAX_ATTEMPTS, options.decider ? 1 : 0, now - NOTIFY_WITHOUT_REVIEW_MS)
    .all<{ id: string; title: string; ai_review_json: string | null; ai_review_error: string | null; profile_json: string | null }>()).results;
  if (waiting.length && options.admins.length) {
    const queue = `${options.origin.replace(/\/$/, "")}/dashboard/admin/community`;
    const subject = waiting.length === 1 ? "An uploaded video is waiting for approval" : `${waiting.length} uploaded videos are waiting for approval`;
    const lines = waiting.map(row => `• “${row.title}” by ${nameOf(row.profile_json)}: ${verdictText(readAiReview(row.ai_review_json), row.ai_review_error)}`);
    const text = `${lines.join("\n")}\n\nThey don’t show anywhere until you approve them.\n\n${queue}`;
    const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#292524">${emailBrandMark()}<h1 style="font-size:20px">${escape(subject)}</h1>`
      + `<ul style="padding-left:18px">${lines.map(line => `<li style="margin:6px 0">${escape(line.slice(2))}</li>`).join("")}</ul>`
      + `<p>They don’t show anywhere until you approve them.</p><p><a href="${queue}" style="display:inline-block;padding:12px 18px;background:#be3455;color:white;border-radius:24px">Open the approval queue</a></p></div>`;
    await Promise.all(options.admins.map(to => options.send({ to, subject, html, text } satisfies CollabMail).catch(error => console.error("Upload approval email failed", error))));
  }
  if (waiting.length) {
    await db.batch(waiting.map(row => db.prepare("UPDATE creator_portfolio_items SET review_notified_at=? WHERE id=?").bind(now, row.id)));
  }
  return { reviewed, notified: waiting.length };
}
