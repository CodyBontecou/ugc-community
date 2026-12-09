import { getServerSession } from "@/lib/auth/session";

/**
 * On a public creator page: marks the page when the signed-in viewer is that creator, so the browser doesn't count
 * their own visit as a profile view (lib/analytics/observe-page.ts). Renders nothing for anyone else.
 */
export async function OwnProfileMarker({ creatorUserId, viewerId }: { creatorUserId: string; viewerId?: string | null }) {
  const viewer = viewerId !== undefined ? viewerId : (await getServerSession().catch(() => null))?.user.id;
  return viewer && viewer === creatorUserId ? <span hidden data-analytics-own-profile="" /> : null;
}
