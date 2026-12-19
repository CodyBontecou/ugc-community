import type { D1Database } from "@/cloudflare-env";
import type { BoardJob } from "./model";
import { PUBLIC_FIELDS, RECENCY, VISIBLE, visibleBindings } from "./search";

// Company pages (/companies/<slug>): every listing a brand has had published, grouped by its name. Listings are
// reviewed before publication, so a page only ever shows listings an admin approved.

/** "Glow Lab Co." becomes "glow-lab-co". Null when the name has no letters or digits. */
export function companySlug(company: string): string | null {
  const slug = company.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80).replace(/-+$/, "");
  return slug || null;
}

export { companyPath } from "./company-path";
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface CompanyPage {
  slug: string; name: string; website: string | null;
  /** The logo on the latest published listing that has one. */
  logo: string | null;
  open: BoardJob[];
  /** Earlier published listings that have closed or expired: titles and dates only, their pages are gone. */
  past: { title: string; published_at: string | null }[];
  firstPublishedAt: string | null; totalPublished: number;
}

/** A company's page, or null when no published listing ever used that slug. */
export async function companyPage(db: D1Database, slug: string, now = new Date().toISOString()): Promise<CompanyPage | null> {
  if (!SLUG.test(slug) || slug.length > 80) return null;
  const [open, past, summary] = await Promise.all([
    db.prepare(`SELECT ${PUBLIC_FIELDS} FROM board_jobs WHERE company_slug=? AND ${VISIBLE} ORDER BY ${RECENCY} DESC, id`).bind(slug, ...visibleBindings(now)).all<BoardJob>(),
    db.prepare(`SELECT title, published_at FROM board_jobs WHERE company_slug=? AND published_at IS NOT NULL AND status IN ('published', 'closed')
      AND NOT (${VISIBLE}) ORDER BY published_at DESC LIMIT 50`).bind(slug, ...visibleBindings(now)).all<{ title: string; published_at: string | null }>(),
    // The name and website shown are the ones on the brand's latest published listing.
    db.prepare(`SELECT company, company_website, (SELECT MIN(published_at) FROM board_jobs b WHERE b.company_slug=?1 AND b.published_at IS NOT NULL) AS first,
        (SELECT COUNT(*) FROM board_jobs b WHERE b.company_slug=?1 AND b.published_at IS NOT NULL AND b.status IN ('published', 'closed')) AS total,
        (SELECT b.company_logo FROM board_jobs b WHERE b.company_slug=?1 AND b.company_logo IS NOT NULL AND b.published_at IS NOT NULL
          AND b.status IN ('published', 'closed') ORDER BY b.published_at DESC LIMIT 1) AS logo
      FROM board_jobs WHERE company_slug=?1 AND published_at IS NOT NULL AND status IN ('published', 'closed') ORDER BY published_at DESC LIMIT 1`)
      .bind(slug).first<{ company: string; company_website: string | null; first: string | null; total: number; logo: string | null }>(),
  ]);
  if (!summary) return null;
  return { slug, name: summary.company, website: summary.company_website, logo: summary.logo, open: open.results, past: past.results, firstPublishedAt: summary.first, totalPublished: summary.total };
}

/** Companies with at least one open listing, for the sitemap. */
export async function sitemapCompanies(db: D1Database, now = new Date().toISOString()) {
  const rows = await db.prepare(`SELECT company_slug AS slug, MAX(updated_at) AS updated FROM board_jobs WHERE company_slug IS NOT NULL AND company_slug<>'' AND ${VISIBLE}
    GROUP BY company_slug ORDER BY updated DESC LIMIT 5000`).bind(...visibleBindings(now)).all<{ slug: string; updated: string }>();
  // A slug companyPage would refuse is left out: its page would 404.
  return rows.results.filter(row => SLUG.test(row.slug) && row.slug.length <= 80);
}

/** Fills company_slug on listings saved before it existed. Run from the cron, a batch at a time. */
export async function fillCompanySlugs(db: D1Database, limit = 200) {
  const rows = await db.prepare("SELECT id, company FROM board_jobs WHERE company_slug IS NULL AND company<>'' LIMIT ?").bind(limit).all<{ id: string; company: string }>();
  // A name with no letters or digits gets an empty slug, so it isn't picked up again.
  const updates = rows.results.map(row => ({ id: row.id, slug: companySlug(row.company) ?? "" }));
  if (updates.length) await db.batch(updates.map(row => db.prepare("UPDATE board_jobs SET company_slug=? WHERE id=? AND company_slug IS NULL").bind(row.slug, row.id)));
  return updates.length;
}
