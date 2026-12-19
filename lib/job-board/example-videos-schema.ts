import * as z from "zod";
import { parseVideoUrl } from "./space-video";
import { EXAMPLE_VIDEO_LIMITS, exampleVideoProblem } from "./example-videos-shared";

/** What the form sends: up to 3 links, each with an optional note. Links are stored in their canonical form, once each. */
export const exampleVideosSchema = z.array(z.object({
  url: z.string().trim().min(1).max(2000).transform((value, ctx) => {
    const link = parseVideoUrl(value);
    if (!link) { ctx.addIssue({ code: "custom", message: exampleVideoProblem(value) }); return z.NEVER; }
    return link.url;
  }),
  note: z.string().trim().max(EXAMPLE_VIDEO_LIMITS.maxNote, `Keep each note under ${EXAMPLE_VIDEO_LIMITS.maxNote} characters`).default(""),
})).max(EXAMPLE_VIDEO_LIMITS.max, `Add up to ${EXAMPLE_VIDEO_LIMITS.max} example videos`).default([])
  .transform(videos => videos.filter((video, index) => videos.findIndex(other => other.url === video.url) === index));
export type ExampleVideoInput = z.infer<typeof exampleVideosSchema>[number];
