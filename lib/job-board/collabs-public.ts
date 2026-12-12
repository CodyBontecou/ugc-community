import type { D1Database } from "@/cloudflare-env";

/** Verified work as public pages show it, without zod, so the public Worker can render profiles. The rest is in ./collabs. */
export interface PublicCollab { id: string; company: string; companyHidden: boolean; jobTitle: string; decidedAt: number; testimonial: string | null; byline: string | null }

interface Row {
  id: string; company: string; job_title: string; decided_at: number | null; created_at: number; show_company: number;
  testimonial: string | null; testimonial_name: string | null; testimonial_role: string | null;
}

export const byline = (row: { testimonial_name: string | null; testimonial_role: string | null }) =>
  [row.testimonial_name, row.testimonial_role].filter(Boolean).join(", ") || null;

export async function publicCollabs(db: D1Database, userId: string): Promise<PublicCollab[]> {
  const rows = (await db.prepare("SELECT * FROM board_collabs WHERE user_id=? AND status='confirmed' AND hidden_by_creator=0 ORDER BY decided_at DESC").bind(userId).all<Row>()).results;
  return rows.map(row => ({
    id: row.id, company: row.show_company ? row.company : "A brand", companyHidden: !row.show_company, jobTitle: row.job_title,
    decidedAt: row.decided_at ?? row.created_at, testimonial: row.testimonial, byline: byline(row),
  }));
}
