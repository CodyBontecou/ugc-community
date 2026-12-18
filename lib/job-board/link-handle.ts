/**
 * How a work link reads to a brand: "@maya" for a TikTok, Instagram or YouTube handle, else the site's host and path
 * ("maya.studio"). Falls back to the platform name when the link has no handle (a single video, a channel id).
 * No imports, so the applicant inbox and the apply form can use it without the profile module.
 */
export function linkHandle(url: string, platform: string) {
  let parsed: URL;
  try { parsed = new URL(url); } catch { return platform; }
  const host = parsed.hostname.toLowerCase().replace(/^(www|m)\./, "");
  const first = parsed.pathname.split("/").filter(Boolean)[0] || "";
  const social = host === "instagram.com" || host === "tiktok.com" || host.endsWith(".tiktok.com") || host === "youtube.com" || host === "youtu.be";
  if (!social) return host + (parsed.pathname.length > 1 ? parsed.pathname.replace(/\/$/, "") : "");
  if (first.startsWith("@")) return first;
  if (host === "instagram.com" && /^[a-z0-9._]{1,30}$/i.test(first) && !["p", "reel", "reels", "stories", "explore", "tv"].includes(first)) return `@${first}`;
  return platform;
}
