/**
 * Video links in a creator space. `<ugc-video src="…">` becomes a card with the video's thumbnail that opens the
 * video on its platform in a new tab: no player and no third-party script runs on profiles. Client-safe (pure).
 */

export const VIDEO_PLATFORMS = { youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram", vimeo: "Vimeo" } as const;
export type VideoPlatform = keyof typeof VIDEO_PLATFORMS;
export interface VideoLink { platform: VideoPlatform; id: string; url: string }
/** What the server resolved for a video on save. `file` is a thumbnail in /space-media, when the platform gives one. */
export interface VideoInfo { platform: VideoPlatform; title: string; file: string | null }
export type VideoMap = Record<string, VideoInfo>;
export const MAX_VIDEOS = 12;

/** The canonical form of a supported video link, or null. The canonical URL is the key in the space's video map. */
export function parseVideoUrl(raw: string): VideoLink | null {
  let url: URL;
  try { url = new URL(raw.trim()); } catch { return null; }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase().replace(/^(www\.|m\.|mobile\.)/, "");
  const parts = url.pathname.split("/").filter(Boolean);
  if (host === "youtu.be" || host === "youtube.com" || host === "youtube-nocookie.com") {
    const id = host === "youtu.be" ? parts[0] : url.searchParams.get("v") ?? (["shorts", "embed", "live"].includes(parts[0]) ? parts[1] : undefined);
    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? { platform: "youtube", id, url: `https://www.youtube.com/watch?v=${id}` } : null;
  }
  if (host === "tiktok.com") {
    const user = parts[0], id = parts[2];
    if (parts[1] === "video" && user?.startsWith("@") && /^[A-Za-z0-9._]{2,24}$/.test(user.slice(1)) && id && /^\d{8,25}$/.test(id))
      return { platform: "tiktok", id, url: `https://www.tiktok.com/${user}/video/${id}` };
    return null;
  }
  if (host === "instagram.com") {
    const kind = parts[0] === "reels" ? "reel" : parts[0], id = parts[1];
    return ["p", "reel", "tv"].includes(kind) && id && /^[A-Za-z0-9_-]{5,40}$/.test(id) ? { platform: "instagram", id, url: `https://www.instagram.com/${kind}/${id}/` } : null;
  }
  if (host === "vimeo.com") {
    const id = parts.find(part => /^\d{5,12}$/.test(part));
    return id ? { platform: "vimeo", id, url: `https://vimeo.com/${id}` } : null;
  }
  return null;
}

/** Default card styles, in every space document. Creators can restyle `.ugc-video` and its parts. */
export const VIDEO_CARD_CSS = `.ugc-video{display:flex;flex-direction:column;align-self:start;max-width:340px;border-radius:16px;overflow:hidden;background:#1A1614;color:#FFFBF9;text-decoration:none;font:600 14px/1.3 var(--ugc-font-body)}`
  + `.ugc-video-thumb{position:relative;display:block;aspect-ratio:16/9;background:linear-gradient(135deg,#FF9A8B,#FF6B95)}`
  + `.ugc-video[data-platform=tiktok] .ugc-video-thumb,.ugc-video[data-platform=instagram] .ugc-video-thumb{aspect-ratio:9/12}`
  // A card without a thumbnail stays short, whatever the platform's usual shape.
  + `.ugc-video[data-thumb=none] .ugc-video-thumb{aspect-ratio:16/9}`
  + `.ugc-video[data-platform=instagram][data-thumb=none] .ugc-video-thumb{background:linear-gradient(45deg,#F58529,#DD2A7B,#8134AF)}`
  + `.ugc-video-thumb img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}`
  + `.ugc-video-play{position:absolute;left:50%;top:50%;width:56px;height:56px;margin:-28px 0 0 -28px;border-radius:50%;background:rgba(26,22,20,.72)}`
  + `.ugc-video-play::after{content:"";position:absolute;left:22px;top:17px;border-style:solid;border-width:11px 0 11px 17px;border-color:transparent transparent transparent #fff}`
  + `.ugc-video-meta{display:flex;flex-direction:column;gap:2px;padding:10px 12px}.ugc-video-platform{font-size:12px;font-weight:500;opacity:.75}`;

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The markup a `<ugc-video>` tag turns into. Without resolved info (not saved yet) the card has no thumbnail. */
export function videoCardHtml(link: VideoLink, info?: VideoInfo) {
  const label = VIDEO_PLATFORMS[link.platform];
  const title = info?.title || `Watch on ${label}`;
  const thumb = info?.file ? `<img src="/space-media/${escapeHtml(info.file)}" alt="">` : "";
  return `<a class="ugc-video" data-platform="${link.platform}"${info?.file ? "" : ` data-thumb="none"`} href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer nofollow ugc">`
    + `<span class="ugc-video-thumb">${thumb}<span class="ugc-video-play" aria-hidden="true"></span></span>`
    + `<span class="ugc-video-meta"><span class="ugc-video-platform">${label}</span><span class="ugc-video-title">${escapeHtml(title)}</span></span></a>`;
}
