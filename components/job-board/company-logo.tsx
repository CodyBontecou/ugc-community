import { companyLogoPath } from "@/lib/job-board/company-logo-path";
import { brandInitial, brandSwatch } from "@/lib/job-board/showcase-display";

/**
 * A brand's tile: its logo on a white square, or (no logo) the v3 tile, the brand's first letter on its swatch color,
 * so rows line up either way. Every brand mark on the site goes through here (the showcase's BrandTile included).
 * `labelled`: the tile stands in for the company name (no name text next to it), so it gets the name as alt text.
 * Otherwise it is decorative: the name is right beside it. `eager`: above the fold, load it straight away.
 */
export function CompanyLogo({ company, file, size, round = false, labelled = false, eager = false, className = "" }: { company: string; file?: string | null; size: number; round?: boolean; labelled?: boolean; eager?: boolean; className?: string }) {
  const src = companyLogoPath(file);
  const box = `grid shrink-0 place-items-center overflow-hidden ${round ? "rounded-full" : size >= 48 ? "rounded-[10px]" : "rounded-[8px]"} ${className}`;
  const dims = { width: size, height: size };
  // A white tile in both themes: most logos are drawn for a light background.
  // eslint-disable-next-line @next/next/no-img-element -- Served from our own bucket; the Worker has no image optimizer.
  if (src) return <span className={`${box} border border-field-line bg-white`} style={dims}><img src={src} alt={labelled ? company : ""} width={size} height={size} loading={eager ? "eager" : "lazy"} decoding="async" className="size-full object-contain" /></span>;
  return <span aria-hidden={labelled ? undefined : true} role={labelled ? "img" : undefined} aria-label={labelled ? company : undefined}
    className={`${box} font-bold text-white`} style={{ ...dims, fontSize: Math.round(size * 0.42), background: brandSwatch(company).solid }}>{brandInitial(company)}</span>;
}
