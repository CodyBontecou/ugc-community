/** The listing's applicant countries (a JSON array of ISO codes). No zod here: the public Worker imports it. */
export function applicantCountries(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((code): code is string => typeof code === "string" && /^[A-Z]{2}$/.test(code)) : [];
  } catch { return []; }
}
