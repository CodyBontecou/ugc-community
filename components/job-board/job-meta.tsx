import { Bookmark, BookmarkCheck, Eye, MousePointerClick } from "lucide-react";
import type { BoardJob } from "@/lib/job-board/model";
import { parseTags, TAG_INFO, tagPath } from "@/lib/job-board/tags";

/** Tag chips linking to their tag pages. */
export function JobTags({ job, className = "" }: { job: Pick<BoardJob, "tags">; className?: string }) {
  const tags = parseTags(job.tags);
  if (!tags.length) return null;
  return <ul aria-label="Tags" className={`flex flex-wrap gap-1.5 ${className}`}>{tags.map(tag => <li key={tag}>
    <a href={tagPath(tag)} className="inline-flex h-7 items-center rounded-full border border-field-line bg-surface px-2.5 text-xs font-medium text-warm-gray-700 hover:bg-peach-100">{TAG_INFO[tag].label}</a>
  </li>)}</ul>;
}

/** "120 views · 14 clicked apply", from recent consented analytics. Nothing until a listing has views. */
export function JobStats({ job, className = "" }: { job: Pick<BoardJob, "view_count" | "apply_count">; className?: string }) {
  const views = Number(job.view_count) || 0, applied = Number(job.apply_count) || 0;
  if (!views) return null;
  const n = (value: number) => value.toLocaleString("en-US");
  return <span className={`inline-flex flex-wrap items-center gap-x-3 gap-y-1 ${className}`} title="Visitors in the last 90 days who allowed analytics">
    <span className="inline-flex items-center gap-1"><Eye size={14} aria-hidden="true" />{n(views)} view{views === 1 ? "" : "s"}</span>
    {applied > 0 && <span className="inline-flex items-center gap-1"><MousePointerClick size={14} aria-hidden="true" />{n(applied)} clicked apply</span>}
  </span>;
}

/** Save for later. A plain form: signed-out visitors are sent to sign in first. */
export function SaveJobButton({ jobId, saved = false, className = "" }: { jobId: string; saved?: boolean; className?: string }) {
  return <form method="post" action="/api/job-board/saved" className={className}>
    <input type="hidden" name="jobId" value={jobId} />{saved && <input type="hidden" name="action" value="remove" />}
    <button aria-pressed={saved} className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-[6px] border border-field-line bg-surface px-3.5 text-sm font-medium text-warm-gray-900 hover:bg-peach-100">
      {saved ? <><BookmarkCheck size={15} aria-hidden="true" />Saved</> : <><Bookmark size={15} aria-hidden="true" />Save</>}
    </button>
  </form>;
}
