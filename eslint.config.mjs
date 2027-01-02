import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

export default defineConfig([
  ...nextVitals,
  {
    rules: {
      "@next/next/no-html-link-for-pages": "off",
      "react/no-unescaped-entities": "off",
      "react-hooks/purity": "off",
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/static-components": "off",
      // esbuild (the Workers bundle) can't tree-shake `{ z }`: it keeps every zod locale, ~400 KB of the public
      // Worker entry, which has a 2 MiB limit (scripts/build-lazy-next-worker.mjs). The namespace import shakes.
      "no-restricted-syntax": ["error", { selector: "ImportDeclaration[source.value='zod'] > :matches(ImportSpecifier, ImportDefaultSpecifier)", message: "Use `import * as z from \"zod\"`: named and default imports keep every zod locale in the Worker bundle." }],
    },
  },
  globalIgnores([
    ".next/**",
    ".open-next/**",
    ".playwright-cli/**",
    ".vercel/**",
    ".wrangler/**",
    "next-env.d.ts",
    "cloudflare-env.d.ts",
    // The Expo app has its own checks (apps/mobile, .github/workflows/mobile.yml).
    "apps/mobile/**",
  ]),
]);
