import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

const resolvedVercelBlobEntry = import.meta.resolve("@vercel/blob");
const vercelBlobEntry = resolvedVercelBlobEntry.startsWith("file:")
  ? fileURLToPath(resolvedVercelBlobEntry)
  : resolvedVercelBlobEntry;
const workerdFetchShim = path.join(
  path.dirname(vercelBlobEntry),
  "undici-browser.js"
);

const nextConfig: NextConfig = {
  // Enable React strict mode for better development experience
  reactStrictMode: true,

  // Avoid a render-blocking stylesheet round trip on cold mobile visits.
  experimental: {
    inlineCss: true,
  },

  // Vercel Blob imports undici directly for Node.js. Cloudflare workerd's
  // Node TLS shim does not implement undici's ALPN options, so use the package's
  // own browser transport, which delegates to the Workers-native fetch API.
  webpack(config, { isServer }) {
    if (isServer) {
      config.resolve.alias.undici = workerdFetchShim;
    }
    return config;
  },

  // Image optimization configuration for external sources
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.r2.cloudflarestorage.com",
      },
      {
        protocol: "https",
        hostname: "avatars.githubusercontent.com",
      },
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
    ],
  },
};

// The Cloudflare bindings proxy is only for `next dev`. Starting it during
// `next build` launches wrangler, which needs ~/.wrangler and fails in
// sandboxed builds; production bindings come from the Worker runtime.
export default function config(phase: string): NextConfig {
  if (phase === PHASE_DEVELOPMENT_SERVER) initOpenNextCloudflareForDev();
  return nextConfig;
}
