import { ExternalLink, Play } from "lucide-react";
import { jobMediaPath, parseExampleVideos, platformLabel } from "@/lib/job-board/example-videos-shared";

/**
 * The example videos a brand linked on its listing (lib/job-board/example-videos.ts). Each card shows the stored
 * thumbnail and opens the video on its platform in a new tab: no player or third-party script runs on the job page.
 */
/** Platforms whose videos are vertical; YouTube and Vimeo thumbnails are landscape (YouTube's carry letterbox bars that a 16:9 crop removes). */
const VERTICAL = new Set(["tiktok", "instagram"]);

export function ExampleVideos({ json, company, headingLevel = 3 }: { json: string | null | undefined; company: string; headingLevel?: 2 | 3 }) {
  const videos = parseExampleVideos(json);
  if (!videos.length) return null;
  const Heading = `h${headingLevel}` as const;
  return <div className="mt-6">
    <Heading className="mb-1 text-[14px] font-bold">Example videos</Heading>
    <p className="mb-3 text-[13px] text-warm-gray-600">{company} shared {videos.length === 1 ? "this video" : "these videos"} to show the style they want.</p>
    <ul className="grid max-w-[696px] grid-cols-1 gap-3 @[19rem]:grid-cols-2 @lg:grid-cols-3">
      {videos.map(video => {
        const thumb = jobMediaPath(video.file), label = platformLabel(video.platform);
        return <li key={video.url} className="min-w-0">
          <a href={video.url} target="_blank" rel="noopener noreferrer nofollow ugc" className="group flex h-full flex-col overflow-hidden rounded-[12px] border border-field-line bg-surface hover:border-field-line-strong">
            <span className={`relative block overflow-hidden bg-peach-100 ${VERTICAL.has(video.platform) ? "aspect-[4/5]" : "aspect-video"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- Stored thumbnail served from our own bucket. */}
              {thumb && <img src={thumb} alt="" loading="lazy" className="absolute inset-0 size-full !h-full object-cover" />}
              <span aria-hidden="true" className="absolute left-1/2 top-1/2 grid size-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-black/60 text-white group-hover:bg-black/75"><Play size={16} fill="currentColor" /></span>
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-1 p-3">
              <span className="inline-flex items-center gap-1 text-[12px] text-warm-gray-600">{label}<ExternalLink size={11} aria-hidden="true" /></span>
              <span className="line-clamp-2 break-words text-[13px] font-semibold leading-[1.35] text-warm-gray-900">{video.title || `Watch on ${label}`}<span className="sr-only"> (opens {label} in a new tab)</span></span>
              {video.note && <span className="line-clamp-3 break-words text-[13px] leading-[1.45] text-warm-gray-700">{video.note}</span>}
            </span>
          </a>
        </li>;
      })}
    </ul>
  </div>;
}
