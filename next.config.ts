import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

const nextConfig: NextConfig = {
  // Enable React strict mode for better development experience
  reactStrictMode: true,

  // `next dev` rejects its HMR socket and dev resources from hosts other than
  // localhost, which leaves the page unhydrated (no buttons work). Allow the
  // Mac mini's LAN/Tailscale names so previews from other devices work.
  allowedDevOrigins: ["mac-mini", "mac-mini.local", "*.ts.net"],

  // Avoid a render-blocking stylesheet round trip on cold mobile visits.
  experimental: {
    inlineCss: true,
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
