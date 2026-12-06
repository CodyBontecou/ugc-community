import type { D1Database } from "@/cloudflare-env";
import { USD_RATES } from "./pay";
import { MAX_NICHES, normalizeTags, type Niche, type Tag } from "./tags";

// Tags and comparable pay for listings saved without structured terms (before the structured brand form, or
// entered by an admin). Structured listings get both from the form (lib/job-board/store.ts). For the rest we read the
// listing's own text. The rules are deliberately narrow: a missed tag or pay figure only leaves a listing out of a
// filter, while a wrong one would put it in front of creators who filtered it out. Admins can correct tags in review.

export interface InferSource {
  company: string; title: string; description: string; deliverables: string; eligibility: string;
  compensation_type: string; compensation_text: string; cash_amount: number | null; applicant_countries?: string | null;
}

const PLATFORMS: [Tag, RegExp][] = [
  ["tiktok", /\btik\s?tok/i],
  ["instagram", /\binstagram\b|\breels\b/i],
  ["youtube", /\byou\s?tube\b/i],
];

// Words that place a brand in a niche. One mention in the description isn't enough ("Shows. Food. Pop-ups." is
// an events app): a niche needs two mentions, or one in the company name or title.
const NICHE_WORDS: Record<Niche, RegExp> = {
  beauty: /\b(beauty|skin\s?care|makeup|make-up|cosmetics?|hair\s?care|serums?)\b/gi,
  fashion: /\b(fashion|apparel|clothing|jewel(?:le)?ry|outfits?|streetwear|dressed)\b/gi,
  fitness: /\b(fitness|workouts?|gym|sportswear|athletic)\b/gi,
  wellness: /\b(wellness|supplements?|health|self-care)\b/gi,
  food: /\b(food|foods|recipes?|restaurants?|snacks?|beverages?|coffee|kitchen|meal)\b/gi,
  tech: /\b(gadgets?|electronics|tech|headphones|earbuds|devices?)\b/gi,
  apps: /\b(apps?|software|saas)\b/gi,
  gaming: /\b(gaming|games?|gamers?|esports)\b/gi,
  home: /\b(home decor|decor|furniture|cleaning|garden|homeware|interiors?)\b/gi,
  pets: /\b(pets?|dogs?|cats?|pupp(?:y|ies))\b/gi,
  travel: /\b(travel|hotels?|hospitality|vacations?)\b/gi,
  parenting: /\b(parents?|parenting|bab(?:y|ies)|moms?|toddlers?)\b/gi,
  finance: /\b(finance|fintech|banking|investing|budgeting|credit cards?)\b/gi,
  lifestyle: /\b(lifestyle)\b/gi,
};

const WORLDWIDE = /\b(worldwide|world-wide|globally|any country|all countries|anywhere in the world|internationally)\b/i;
const NEGATED = /\b(not|isn't|aren't|no)\b[^.\n]{0,15}$/i;

/** Tags read from a listing's text: platforms named in it, up to three niches, and "worldwide" when it says so. */
export function inferTags(job: InferSource): Tag[] {
  const about = [job.title, job.description, job.deliverables].join("\n");
  const tags: string[] = PLATFORMS.filter(([, pattern]) => pattern.test(about)).map(([tag]) => tag);

  const headline = `${job.company}\n${job.title}`;
  const body = `${job.description}\n${job.deliverables}`;
  const scores = (Object.entries(NICHE_WORDS) as [Niche, RegExp][])
    .map(([niche, pattern]) => [niche, 2 * (headline.match(pattern)?.length ?? 0) + (body.match(pattern)?.length ?? 0)] as const)
    .filter(([, score]) => score >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_NICHES);
  tags.push(...scores.map(([niche]) => niche));

  // A listing limited to named countries isn't worldwide, whatever the text says.
  if (!job.applicant_countries) {
    const text = `${job.eligibility}\n${job.description}`;
    const match = WORLDWIDE.exec(text);
    if (match && !NEGATED.test(text.slice(0, match.index))) tags.push("worldwide");
  }
  return normalizeTags(tags);
}

const MONEY = /(US\$|USD|CA\$|C\$|CAD|AU\$|A\$|AUD|EUR|GBP|[$€£])?\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)(?:\s?[–-]\s?[$€£]?\d[\d,.]*)?\s?(USD|EUR|GBP|CAD|AUD|euros?|dollars?)?/gi;
const CURRENCY: Record<string, string> = {
  "$": "USD", "us$": "USD", usd: "USD", dollar: "USD", dollars: "USD",
  "ca$": "CAD", "c$": "CAD", cad: "CAD", "au$": "AUD", "a$": "AUD", aud: "AUD",
  "€": "EUR", eur: "EUR", euro: "EUR", euros: "EUR", "£": "GBP", gbp: "GBP",
};
const VIDEO = String.raw`(?:(?:approved|original|accepted|posted|finished|short[- ]form|ugc|vertical)\s+){0,2}(?:videos?|clips?|reels?|tiktoks?)\b`;
const PER_VIDEO = new RegExp(String.raw`^\s*(?:\/\s*|per\s+|a\s+|each\s+|for\s+(?:each|every)\s+)${VIDEO}`, "i");
const FOR_VIDEOS = new RegExp(String.raw`^\s*for\s+(\d+)\s+${VIDEO}`, "i");
const PERIOD = { month: /^\s*(?:\/\s*|per\s+|a\s+|each\s+)(?:month|mo)\b|^\s*monthly\b/i, week: /^\s*(?:\/\s*|per\s+|a\s+|each\s+)(?:week|wk)\b|^\s*weekly\b/i };
const videosPer = (period: "month" | "week") => new RegExp(String.raw`(\d+)(?:\s*[–-]\s*(\d+))?\s+(?:[\w-]+\s+){0,3}?videos?\s+(?:a|per|each|every)\s+${period}`, "gi");

/**
 * Guaranteed pay per video in approximate USD, read from the pay text, or null.
 *
 * The figure must be the listing's guaranteed cash amount, written with a currency and a unit: "$100 USD per approved
 * video", "$20 for each original video", "$300 for 3 videos", or "$1,000/month" with "60 videos a month" in the
 * deliverables. Bonuses and other amounts in the text are ignored. With a range of videos per period, the larger
 * count is used, so the figure is never higher than what the brand guarantees.
 */
export function inferPayPerVideoUsd(job: Pick<InferSource, "compensation_type" | "compensation_text" | "cash_amount" | "deliverables" | "description">): number | null {
  const amount = Number(job.cash_amount);
  if (!["cash", "mixed"].includes(job.compensation_type) || !(amount > 0)) return null;
  for (const match of job.compensation_text.matchAll(MONEY)) {
    const symbol = (match[1] || match[3] || "").toLowerCase();
    const rate = USD_RATES[CURRENCY[symbol] ?? ""];
    if (!rate || Math.abs(Number(match[2].replace(/,/g, "")) - amount) > 0.005) continue;
    const rest = job.compensation_text.slice(match.index + match[0].length, match.index + match[0].length + 60);
    let perVideo: number | null = null;
    if (PER_VIDEO.test(rest)) perVideo = amount;
    else if (FOR_VIDEOS.test(rest)) perVideo = amount / Number(FOR_VIDEOS.exec(rest)![1]);
    else for (const period of ["month", "week"] as const) {
      if (!PERIOD[period].test(rest)) continue;
      const counts = [...`${job.deliverables}\n${job.description}`.matchAll(videosPer(period))].map(m => Number(m[2] || m[1])).filter(n => n > 0);
      if (counts.length) perVideo = amount / Math.max(...counts);
    }
    if (perVideo !== null && perVideo > 0) return Math.round(perVideo * rate * 100) / 100;
  }
  return null;
}

/**
 * Infers tags and per-video pay once for each listing without structured terms. Run from the cron, a batch at a time.
 * Tags are only added to a listing that has none, and pay only where it's unset, so an admin's choices stay.
 */
export async function fillInferredTerms(db: D1Database, limit = 100, now = new Date().toISOString()) {
  const rows = await db.prepare(`SELECT id, company, title, description, deliverables, eligibility, compensation_type, compensation_text, cash_amount,
      applicant_countries, pay_per_video_usd, EXISTS (SELECT 1 FROM board_job_tags t WHERE t.job_id=board_jobs.id) AS tagged
    FROM board_jobs WHERE terms_inferred_at IS NULL AND (submission_terms IS NULL OR NOT json_valid(submission_terms)) LIMIT ?`)
    .bind(limit).all<InferSource & { id: string; pay_per_video_usd: number | null; tagged: number }>();
  const statements = rows.results.flatMap(row => {
    const pay = row.pay_per_video_usd ?? inferPayPerVideoUsd(row);
    const tags = row.tagged ? [] : inferTags(row);
    return [
      db.prepare("UPDATE board_jobs SET terms_inferred_at=?, pay_per_video_usd=COALESCE(pay_per_video_usd, ?) WHERE id=?").bind(now, pay, row.id),
      ...tags.map(tag => db.prepare("INSERT OR IGNORE INTO board_job_tags (job_id, tag) VALUES (?, ?)").bind(row.id, tag)),
    ];
  });
  if (statements.length) await db.batch(statements);
  return rows.results.length;
}
