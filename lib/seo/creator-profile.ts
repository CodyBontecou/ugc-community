import type { CreatorProfile } from "@/lib/job-board/profiles";

// Google ProfilePage structured data for an opted-in creator:
// https://developers.google.com/search/docs/appearance/structured-data/profile-page
export function creatorProfileData(profile: CreatorProfile, slug: string, updatedAt: string) {
  const sameAs = [profile.instagram, profile.tiktok, profile.youtube, profile.portfolio].filter(Boolean);
  return {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    url: `https://ugc.community/ugc-creators/${slug}`,
    dateModified: updatedAt,
    mainEntity: {
      "@type": "Person",
      name: profile.name,
      description: profile.headline,
      ...(profile.location && { homeLocation: { "@type": "Place", name: profile.location } }),
      ...(profile.niches && { knowsAbout: profile.niches.split(",").map(value => value.trim()).filter(Boolean) }),
      ...(sameAs.length && { sameAs }),
    },
  };
}
