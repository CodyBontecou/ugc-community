import { formatShortDate } from "@/lib/job-board/dates";
import { PAY_LABELS } from "@/lib/job-board/display";

// One tint per pay type, so a scan down the feed reads the money first (Foundations board).
const TONES: Record<string, string> = {
  cash: "bg-[#E9F8EE] text-[#0F6B33] dark:bg-[#12291D] dark:text-[#8FE0B5]",
  mixed: "bg-[#EAF2FF] text-[#0A54C2] dark:bg-[#0F2238] dark:text-[#93C5FD]",
  performance_only: "bg-[#FFF4E0] text-[#8A4B00] dark:bg-[#2E2410] dark:text-[#FCD34D]",
  affiliate: "bg-[#F4ECFF] text-[#6B2FC2] dark:bg-[#24163A] dark:text-[#C4A5FF]",
};

export function PayType({ type, className = "", size = "md" }: { type: string; className?: string; size?: "sm" | "md" }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 font-medium ${size === "sm" ? "h-5 text-[11px]" : "h-6 text-xs"} ${TONES[type] || "bg-peach-100 text-warm-gray-700"} ${className}`}>{PAY_LABELS[type] || PAY_LABELS.unspecified}</span>;
}

export function shortDate(iso: string | null | undefined) {
  if (!iso || Number.isNaN(Date.parse(iso))) return null;
  return formatShortDate(iso);
}
