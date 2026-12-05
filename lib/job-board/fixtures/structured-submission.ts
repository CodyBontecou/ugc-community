// A complete structured brand submission for tests. Override any part.
export function structuredInput(overrides: Record<string, unknown> = {}) {
  return {
    contactEmail: "hiring@glowlab.com", company: "Glow Lab", companyWebsite: "https://glowlab.com", title: "3 TikToks for our new serum",
    description: "Morning routine videos featuring our vitamin C serum.", niches: ["beauty"],
    pay: { type: "cash", amount: 250, upTo: null, unit: "per_video", currency: "USD", commissionPercent: null, variable: "", notes: "Paid within 14 days of approval." },
    deliverables: { videos: 3, per: "campaign", minSeconds: 15, maxSeconds: 30, platforms: ["tiktok", "instagram"], postedFrom: "delivered_only", revisions: 1, deliveryDays: 14, notes: "" },
    eligibility: { worldwide: false, countries: ["US", "CA"], minAge: 18, languages: ["English"], notes: "" },
    usage: { organic: true, paid: true, whitelisting: false, rawFootage: false, duration: "90d", exclusivityDays: null, notes: "" },
    applicationUrl: "https://glowlab.com/creators", applicationEmail: "", closingAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
    ...overrides,
  };
}
