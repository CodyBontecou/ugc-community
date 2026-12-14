import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SubmissionForm } from "@/components/job-board/submission-form";
import { parseDraftFields } from "./post-drafts";

// The job form's draft goes to parseDraftFields as [name, value] pairs. A field name the parser refuses fails every save
// with 400 while the form still says "Draft saved" (example videos, Dec 9–14), so check every name the real form renders.
test("every field the job form renders is accepted in a server draft", () => {
  const html = renderToStaticMarkup(createElement(SubmissionForm));
  const names = [...new Set([...html.matchAll(/<(?:input|select|textarea)\b[^>]*?\sname="([^"]+)"/g)].map(match => match[1]))];
  assert.ok(names.includes("company") && names.includes("exampleVideo1"), `the form rendered too few fields: ${names.join(", ")}`);
  const refused = names.filter(name => !parseDraftFields([[name, "x"]]));
  assert.deepEqual(refused, [], `draft saves would fail with 400 for: ${refused.join(", ")}`);
  assert.ok(parseDraftFields(names.map(name => [name, "x"])), "a draft with every field at once is refused");
});
