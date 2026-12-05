import { spaceSkillMarkdown } from "@/lib/job-board/space-skill";

/** The Agent Skill creators give their coding agent for building a profile space. Generated from the sanitizer's rules. */
export function GET() {
  return new Response(spaceSkillMarkdown(), {
    headers: { "Content-Type": "text/markdown; charset=utf-8", "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex" },
  });
}
