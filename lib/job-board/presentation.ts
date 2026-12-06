import { PAY_LABELS } from "./display";

// Keep the source wording and payment unit; all qualifications remain in the brief.
export function compensationSummary(text: string, payType: string) {
  const value = text.trim();
  let summary = value.split(/,(?!\d)|;|\.(?:\s|$)/, 1)[0].trim();
  // A cut inside "(…" would leave a dangling aside: drop the aside instead.
  if (summary.lastIndexOf("(") > summary.lastIndexOf(")")) summary = summary.slice(0, summary.lastIndexOf("(")).trim();
  return summary || PAY_LABELS[payType] || "Pay not specified";
}
