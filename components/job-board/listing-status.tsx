import { closesLabel, featureLabel, featurePhase, listingPhase, type ListingFacts, type ListingPhase } from "@/lib/job-board/listing-state";

export const pillBase = "inline-flex h-6 items-center whitespace-nowrap rounded-full px-[9px] text-xs font-medium";
const PHASE: Record<ListingPhase, [string, string]> = {
  review: ["Awaiting review", "bg-[linear-gradient(110deg,#FFE7A3,#FFD0B8)] text-[#7A3412] dark:bg-none dark:bg-[#2E2410] dark:text-[#FCD34D]"],
  changes: ["Needs changes", "bg-[#FFF4E5] text-[#8A5300] dark:bg-[#2E2410] dark:text-[#FCD34D]"],
  live: ["Live", "bg-[#E9F8EE] text-[#0F6B33] dark:bg-[#12291D] dark:text-[#8FE0B5]"],
  closing: ["Live", "bg-[#E9F8EE] text-[#0F6B33] dark:bg-[#12291D] dark:text-[#8FE0B5]"],
  closed: ["Closed", "bg-[#F4EFEC] text-[#625850] dark:bg-[#262626] dark:text-warm-gray-600"],
  rejected: ["Not approved", "bg-[#FFF0F0] text-[#C4262F] dark:bg-[#2A1517] dark:text-[#FF8A8F]"],
  unavailable: ["Status unavailable", "bg-[#F4EFEC] text-[#625850] dark:bg-[#262626] dark:text-warm-gray-600"],
};
const CLOSING = "bg-[#FFF4E5] text-[#8A5300] dark:bg-[#2E2410] dark:text-[#FCD34D]";
const FEATURE: Record<string, string> = {
  active: "sunset-badge font-semibold",
  pending: "border border-dashed border-[#FF9A8B] text-[#C4265F] dark:text-[#FF8FB0]",
  ended: "bg-[#F4EFEC] text-[#625850] dark:bg-[#262626] dark:text-warm-gray-600",
  refunded: "bg-[#EEF4FF] text-[#1D4ED8] dark:bg-[#15203A] dark:text-[#93B4FF]",
};

export function PhasePill({ job, now }: { job: ListingFacts; now: string }) {
  const [label, tone] = PHASE[listingPhase(job, now)];
  return <span className={`${pillBase} ${tone}`}>{label}</span>;
}

/** Status, closing-soon and featuring pills for one listing. `compact` drops the less important ones for tables. */
export function ListingPills({ job, now, compact = false }: { job: ListingFacts; now: string; compact?: boolean }) {
  const phase = listingPhase(job, now), feature = featurePhase(job, now), featured = featureLabel(job, now);
  const showPhase = !compact || phase !== "live" || feature !== "active";
  return <span className="inline-flex flex-wrap items-center gap-1.5">
    {showPhase && <PhasePill job={job} now={now} />}
    {phase === "closing" && job.closingAt && <span className={`${pillBase} ${CLOSING}`}>{closesLabel(job.closingAt, now)}</span>}
    {featured && (!compact || feature === "active") && <span className={`${pillBase} ${FEATURE[feature]}`}>{compact ? "Featured" : featured}</span>}
  </span>;
}
