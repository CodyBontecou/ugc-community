import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../../../app/globals.css", import.meta.url), "utf8");
const theme = readFileSync(new URL("../src/theme.ts", import.meta.url), "utf8");
const block = (source, start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
const tokens = text => Object.fromEntries([...text.matchAll(/"?([a-z0-9-]+)"?: "(#[0-9A-F]{6})"/g)].map(match => [match[1], match[2]]));
const cssTokens = text => Object.fromEntries([...text.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9A-F]{6});/g)].map(match => [match[1], match[2]]));

for (const [name, ours, site] of [
  ["light", block(theme, "export const light", "};"), block(css, "@theme {", "\n}")],
  ["dark", block(theme, "export const dark", "};"), block(css, ':root[data-theme="dark"] {', "\n}")],
]) test(`${name} colors match the website's`, () => {
  const app = tokens(ours), web = cssTokens(site);
  assert.ok(Object.keys(app).length > 20);
  for (const [token, value] of Object.entries(app)) assert.equal(value, web[token], token);
});
