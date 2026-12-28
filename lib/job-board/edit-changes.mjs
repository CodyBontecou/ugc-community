/**
 * What an edit changes on its live listing, field by field, for the people and agents reviewing it. Plain JS so the
 * terminal view (scripts/live) can use it too. Pure: takes two board_jobs rows (any subset of columns).
 */
const FIELDS = [
  ["company", "Company"], ["title", "Title"], ["description", "Description"], ["compensation_type", "Pay type"],
  ["compensation_text", "Pay details"], ["cash_amount", "Guaranteed cash"], ["deliverables", "Deliverables"],
  ["eligibility", "Eligibility"], ["usage_rights", "Usage rights"], ["application_url", "Application link"],
  ["application_email", "Application email"], ["closing_at", "Closing date"], ["company_website", "Brand website"],
  ["company_logo", "Logo"], ["example_videos", "Example videos"], ["tags", "Tags"],
];

function shown(field, value) {
  if (value === null || value === undefined || value === "") return "";
  if (field === "closing_at") return String(value).slice(0, 10);
  if (field === "tags") return String(value).split(",").filter(Boolean).sort().join(", ");
  if (field === "example_videos") {
    try { return JSON.parse(value).map(v => (v.note ? `${v.url} (${v.note})` : v.url)).join(", "); } catch { return String(value); }
  }
  return String(value).trim();
}

/** The fields that differ, as { field, label, from, to }. A field missing from either row is skipped, not reported. */
export function editChanges(live, edit) {
  return FIELDS.filter(([field]) => live[field] !== undefined && edit[field] !== undefined)
    .map(([field, label]) => ({ field, label, from: shown(field, live[field]), to: shown(field, edit[field]) }))
    .filter(change => change.from !== change.to);
}
