import { ArrowUpRight } from "lucide-react";
import { formatDistanceToNowStrict } from "date-fns";
import type { PublicSocialStats } from "@/lib/job-board/social-stats/refresh";

const LABELS = { instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube" } as const;
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const handleLabel = (stats: PublicSocialStats) => stats.handle.startsWith("@") ? stats.handle : stats.platform === "youtube" ? "" : `@${stats.handle}`;

/** Follower counts and best recent posts for the creator's linked accounts, with how old the numbers are. */
export function SocialStatsView({ stats }: { stats: PublicSocialStats[] }) {
  if (!stats.length) return null;
  const updatedAt = Math.min(...stats.map(item => item.updatedAt));
  return <section aria-labelledby="social-stats-heading" className="space-y-3">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h3 id="social-stats-heading" className="font-[family-name:var(--font-body)] text-xs font-semibold uppercase tracking-[0.12em] text-warm-gray-600">Audience</h3>
      <p className="text-xs text-warm-gray-600">Updated {formatDistanceToNowStrict(updatedAt, { addSuffix: true })}</p>
    </div>
    <ul className="grid gap-2 sm:grid-cols-3">{stats.map(item => <li key={item.platform} className="rounded-2xl bg-peach-100 px-4 py-3">
      <p className="text-[13px] font-semibold text-clay">{LABELS[item.platform]} <span className="font-normal text-warm-gray-600">{handleLabel(item)}</span></p>
      <p className="text-2xl font-bold text-warm-gray-900">{item.followers === null ? "—" : compact.format(item.followers)}</p>
      <p className="text-xs text-warm-gray-600">{item.platform === "youtube" ? "subscribers" : "followers"}{item.postCount !== null && ` · ${compact.format(item.postCount)} posts`}</p>
    </li>)}</ul>
    {stats.some(item => item.topPosts.length) && <div>
      <h4 className="mb-1.5 font-[family-name:var(--font-body)] text-sm font-semibold text-warm-gray-800">Top recent posts</h4>
      <ul className="divide-y divide-peach-200">{stats.flatMap(item => item.topPosts.map(post => ({ ...post, platform: item.platform })))
        .sort((a, b) => (b.views ?? 0) - (a.views ?? 0)).slice(0, 5).map(post => <li key={`${post.platform}-${post.id}`}>
          <a href={post.url} target="_blank" rel="noopener noreferrer nofollow" className="flex min-h-11 items-center gap-3 py-2 text-sm hover:text-clay">
            <span className="w-24 shrink-0 whitespace-nowrap font-semibold text-warm-gray-900">{compact.format(post.views ?? 0)} views</span>
            <span className="min-w-0 flex-1 truncate text-warm-gray-700">{post.caption || `${LABELS[post.platform]} post`}</span>
            <span className="shrink-0 text-xs text-warm-gray-600">{LABELS[post.platform]}</span>
            <ArrowUpRight size={14} aria-hidden="true" className="shrink-0" />
          </a>
        </li>)}</ul>
    </div>}
  </section>;
}
