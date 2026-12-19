import { readFile, writeFile, copyFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
const root = process.cwd();
const config = JSON.parse(await readFile("wrangler.jsonc", "utf8"));
// Prebundle Next independently so Wrangler's Node/workerd shims are retained.
// This command never publishes or changes routes/bindings.
config.main = resolve(root, ".open-next/worker.js");
config.assets.directory = resolve(root, config.assets.directory);
config.find_additional_modules = false;
// wrangler.jsonc aliases react-dom/server to lib/public-site/react-dom-server-static.js: our Worker code only calls
// renderToStaticMarkup, and the full entry also bundles the 287 KB streaming renderer. Next streams HTML, so its
// prebundle keeps the real react-dom/server.
delete config.alias;
// The entry is minified (with source maps uploaded for readable stack traces); the Next prebundle stays as built.
delete config.minify;
delete config.upload_source_maps;
delete config.base_dir;
config.rules = [];
const configPath = resolve(root, ".open-next/next-bundle.wrangler.json");
const outdir = resolve(root, ".open-next/next-bundle");
await mkdir(outdir, { recursive: true });
await writeFile(configPath, JSON.stringify(config));
execFileSync(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "deploy", "--dry-run", "--config", configPath, "--outdir", outdir], { stdio: "inherit" });
const lazyDir = resolve(root, ".open-next/lazy");
await mkdir(lazyDir, { recursive: true });
await copyFile(resolve(outdir, "worker.js"), resolve(lazyDir, "next-worker.mjs"));
await writeFile(resolve(lazyDir, "next-loader.js"), 'export async function appHandler() { return (await import("./next-worker.mjs")).default; }\n');
console.log("Generated separately loaded Next worker with runtime shims.");

// Guard the startup boundary: a future import must not silently rebundle Next.
const publicOutdir = resolve(root, ".open-next/public-bundle");
execFileSync(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "deploy", "--dry-run", "--config", resolve(root, "wrangler.jsonc"), "--outdir", publicOutdir], { stdio: "inherit" });
const publicEntry = await readFile(resolve(publicOutdir, "cloudflare-worker.js"), "utf8");
const entryBytes = Buffer.byteLength(publicEntry), bundlesNext = publicEntry.includes("next/dist/server/next-server"), lazyImport = publicEntry.includes('import("./next-worker.mjs")');
console.log(`Public Worker entry: ${entryBytes} bytes (limit ${2 * 1024 * 1024}), bundles Next: ${bundlesNext}, lazy Next import: ${lazyImport}`);
if (entryBytes > 2 * 1024 * 1024 || bundlesNext || !lazyImport) {
  throw new Error("Public Worker startup boundary regressed: Next must remain a separate lazy module and the entry must stay below 2 MiB.");
}
console.log(`Public Worker entry verified: ${Buffer.byteLength(publicEntry)} bytes; Next loads only when requested.`);
