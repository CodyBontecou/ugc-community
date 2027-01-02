// The 6-digit sign-in code the local dev site just "sent". Local email isn't delivered: miniflare writes each message to
// .wrangler/tmp/email. Works against a local site only, so it can never read a real inbox.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../.wrangler/tmp/email", import.meta.url)), since = Date.now() - 30_000;
function newest() {
  let files = [];
  try { files = readdirSync(root, { recursive: true }).map(String).filter(name => name.includes("email-text") && name.endsWith(".txt")).map(name => join(root, name)); } catch { /* no email yet */ }
  return files.map(path => ({ path, at: statSync(path).mtimeMs })).filter(file => file.at > since).sort((a, b) => b.at - a.at)
    .map(file => readFileSync(file.path, "utf8").match(/\b\d{6}\b/)?.[0]).find(Boolean);
}
let code;
for (let tries = 0; tries < 40 && !(code = newest()); tries++) await wait(250);
if (!code) throw new Error("No sign-in email in .wrangler/tmp/email from the last 30 seconds. Is the app using the local site?");
output.signIn = { code };
