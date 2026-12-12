import type { D1Database } from "@/cloudflare-env";
import { PLATFORM_LABELS, PORTFOLIO_FORMATS, type PortfolioFormat, type PublicPortfolioItem } from "./portfolio-shared";

/**
 * The portfolio public pages show, without zod, so the public Worker can render profiles (lib/public-site). The editor
 * and its schemas are in ./portfolio.
 */
export interface Row {
  id: string; user_id: string; url: string; platform: string; media_file: string | null;
  title: string; formats_json: string; made_for: string | null; featured: number; position: number;
  hidden_at: number | null; hidden_note: string | null; created_at: number; updated_at: number;
  verified_company?: string | null;
}

export const parseFormats = (json: string): PortfolioFormat[] => {
  try { return (JSON.parse(json) as string[]).filter((format): format is PortfolioFormat => (PORTFOLIO_FORMATS as readonly string[]).includes(format)); } catch { return []; }
};
export const thumbnailOf = (row: Row) => row.media_file ? `/portfolio-media/${row.media_file}` : null;

const toPublic = (row: Row): PublicPortfolioItem => ({
  id: row.id, url: row.url, platformLabel: PLATFORM_LABELS[row.platform] ?? "Video", thumbnail: thumbnailOf(row),
  title: row.title, formats: parseFormats(row.formats_json), madeFor: row.made_for, featured: Boolean(row.featured),
  verifiedCompany: row.verified_company ?? null,
});

// A confirmed job shown on the profile can point at one item; the brand's name shows only if they allowed it.
export const SELECT = `SELECT i.*, (SELECT CASE WHEN c.show_company=1 THEN c.company ELSE 'A brand' END FROM board_collabs c
  WHERE c.portfolio_item_id=i.id AND c.user_id=i.user_id AND c.status='confirmed' AND c.hidden_by_creator=0 LIMIT 1) AS verified_company
  FROM creator_portfolio_items i`;

/** Items shown on public pages: links not hidden by moderation. */
export const PUBLIC_ITEM = "i.hidden_at IS NULL AND i.kind='link'";

export async function publicPortfolio(db: D1Database, userId: string): Promise<PublicPortfolioItem[]> {
  const rows = (await db.prepare(`${SELECT} WHERE i.user_id=? AND ${PUBLIC_ITEM} ORDER BY i.position, i.created_at`).bind(userId).all<Row>()).results;
  return rows.map(toPublic);
}
