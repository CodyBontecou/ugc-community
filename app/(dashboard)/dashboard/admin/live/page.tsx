import { redirect } from "next/navigation";
import { boardAdmin } from "@/lib/job-board/access";
import { analyticsDatabase } from "@/lib/analytics/server";
import { readLiveSnapshot } from "@/lib/analytics/live-view";
import { LiveView } from "@/components/analytics/live-view";

export const dynamic = "force-dynamic";

/** ugc live in the browser: the Rex view (`pnpm live`, palette "ugc: Live") as an admin tab, re-read every 15 s. */
export default async function AdminLivePage() {
  if (!await boardAdmin()) redirect("/sign-in");
  const initial = await analyticsDatabase().then(readLiveSnapshot).catch(() => null);
  return <LiveView initial={initial} />;
}
