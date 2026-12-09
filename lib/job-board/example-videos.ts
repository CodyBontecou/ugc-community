import type { R2Bucket } from "@/cloudflare-env";
import { IMAGE_TYPES, detectImage, getImage, stripImageMetadata, videoDetails } from "./space-media";
import { parseVideoUrl } from "./space-video";
import { isJobMediaFile, type ExampleVideo } from "./example-videos-shared";
import type { ExampleVideoInput } from "./example-videos-schema";

export * from "./example-videos-shared";
export * from "./example-videos-schema";

/**
 * Example videos on job listings (server side). A brand links up to 3 TikTok, Instagram, YouTube or Vimeo videos on
 * /post-job to show the style it wants. Links only: no uploads, so nothing new needs moderating beyond the listing's
 * own review, and admins can take them off a listing there. On submit the platform's title and thumbnail are fetched
 * once; the thumbnail is stored in CREATOR_MEDIA under job-media/ and served at /job-media/<file>, so job pages make no
 * third-party requests. The card opens the video on its platform.
 */

type Fetch = typeof fetch;

/**
 * Resolves submitted links into stored videos. A link already resolved on this listing (`previous`) keeps its title and
 * thumbnail. A platform that can't be reached gives a card without a thumbnail; the submission never fails on it.
 */
export async function resolveExampleVideos(bucket: R2Bucket, inputs: ExampleVideoInput[], previous: ExampleVideo[] = [], fetcher: Fetch = fetch): Promise<ExampleVideo[]> {
  return Promise.all(inputs.map(async ({ url, note }) => {
    const kept = previous.find(video => video.url === url);
    if (kept) return { ...kept, note };
    const link = parseVideoUrl(url);
    if (!link) throw new Error("Example video links are checked before they are resolved");
    const { title, thumbnail } = await videoDetails(link, fetcher);
    let file: string | null = null;
    if (thumbnail) {
      try {
        const bytes = await getImage(fetcher, thumbnail), type = bytes && detectImage(bytes);
        if (bytes && type) {
          file = `${crypto.randomUUID().replace(/-/g, "")}.${type}`;
          await bucket.put(`job-media/${file}`, stripImageMetadata(bytes, type), { httpMetadata: { contentType: IMAGE_TYPES[type], cacheControl: "public, max-age=86400" } });
        }
      } catch (error) { console.error("Example video thumbnail unavailable", link.url, error); file = null; }
    }
    return { url: link.url, platform: link.platform, title, file, note };
  }));
}

/** Thumbnails in `before` that `after` no longer uses. */
export const unusedThumbnails = (before: ExampleVideo[], after: ExampleVideo[]) => {
  const kept = new Set(after.map(video => video.file));
  return before.map(video => video.file).filter((file): file is string => Boolean(file) && !kept.has(file));
};

export async function deleteJobMedia(bucket: R2Bucket, files: string[]) {
  const valid = files.filter(isJobMediaFile).map(file => `job-media/${file}`);
  if (valid.length) await bucket.delete(valid);
}

export async function serveJobMedia(bucket: R2Bucket, file: string) {
  if (!isJobMediaFile(file)) return new Response("Not found", { status: 404 });
  const object = await bucket.get(`job-media/${file}`);
  if (!object) return new Response("Not found", { status: 404 });
  return new Response(object.body as unknown as BodyInit, { headers: {
    "Content-Type": IMAGE_TYPES[file.split(".")[1] as keyof typeof IMAGE_TYPES], "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'", "Content-Disposition": "inline",
  } });
}
