import { test } from "node:test";
import assert from "node:assert/strict";
import { agentRedirect, jobMarkdownId } from "./agent-paths";

const id = "b318f29b-110a-4138-aa9c-759fbd194be0";

test("a job's Markdown is at /jobs/<id>.md and by Accept on the job page", () => {
  assert.equal(jobMarkdownId(`/jobs/${id}.md`, null), id);
  assert.equal(jobMarkdownId(`/jobs/${id}`, "text/markdown"), id);
  assert.equal(jobMarkdownId(`/jobs/${id}`, "text/html,application/xhtml+xml"), null);
  assert.equal(jobMarkdownId(`/jobs/${id}`, null), null);
  assert.equal(jobMarkdownId("/jobs", "text/markdown"), null);
  assert.equal(jobMarkdownId(`/jobs/${id}/apply`, "text/markdown"), null);
  assert.equal(jobMarkdownId("/jobs/../secret.md", null), null);
});

test("guessed llms.txt and Apple icon URLs redirect to what exists", () => {
  assert.equal(agentRedirect(`/jobs/${id}/llms.txt`), `/jobs/${id}.md`);
  assert.equal(agentRedirect("/jobs/llms.txt"), "/llms.txt");
  assert.equal(agentRedirect("/tutorials/llms.txt"), "/llms.txt");
  assert.equal(agentRedirect("/llms.txt"), null);
  assert.equal(agentRedirect("/apple-touch-icon-240x240-precomposed.png"), "/apple-touch-icon.png");
  assert.equal(agentRedirect("/apple-touch-icon-167x167.png"), "/apple-touch-icon.png");
  assert.equal(agentRedirect("/apple-touch-icon.png"), null);
  assert.equal(agentRedirect("/apple-touch-icon-precomposed.png"), null);
  assert.equal(agentRedirect("/jobs"), null);
});
