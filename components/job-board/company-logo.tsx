import { companyLogoPath } from "@/lib/job-board/company-logo-path";

const SIZES = {
  32: "size-8 rounded-[8px] text-[11px]",
  48: "size-12 rounded-[10px] text-base",
  64: "size-16 rounded-[14px] text-xl",
} as const;

function initials(company: string) {
  const words = company.replace(/[^\p{L}\p{N}\s]/gu, " ").trim().split(/\s+/).filter(Boolean);
  return words.slice(0, 2).map(word => word.charAt(0).toUpperCase()).join("") || "·";
}

/**
 * A brand's logo, or its initials on a neutral tile when it has none, so rows line up either way.
 * `labelled`: the logo stands in for the company name (no name text next to it), so it gets the name as alt text.
 * Otherwise it is decorative: the name is right beside it. `eager`: above the fold, load it straight away.
 */
export function CompanyLogo({ company, file, size, labelled = false, eager = false, className = "" }: { company: string; file?: string | null; size: keyof typeof SIZES; labelled?: boolean; eager?: boolean; className?: string }) {
  const src = companyLogoPath(file);
  const box = `${SIZES[size]} inline-flex shrink-0 items-center justify-center overflow-hidden border border-field-line ${className}`;
  // A white tile in both themes: most logos are drawn for a light background.
  // eslint-disable-next-line @next/next/no-img-element -- Served from our own bucket; the Worker has no image optimizer.
  if (src) return <span className={`${box} bg-white`}><img src={src} alt={labelled ? company : ""} width={size} height={size} loading={eager ? "eager" : "lazy"} decoding="async" className="size-full object-contain" /></span>;
  return <span aria-hidden={labelled ? undefined : true} role={labelled ? "img" : undefined} aria-label={labelled ? company : undefined} className={`${box} bg-warm-gray-100 font-semibold text-warm-gray-700`}>{initials(company)}</span>;
}
