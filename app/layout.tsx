import { structuredData } from "@/lib/public-site/metadata";
import { PAY_RANGE_SCRIPT } from "@/lib/job-board/pay-range-script";
import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import AIReferralTracker from "@/components/analytics/ai-referral-tracker";
import { EmailSignupScript } from "@/components/email/email-signup-script";
import { CLOUDFLARE_BEACON_CONFIG, CLOUDFLARE_BEACON_SRC } from "@/lib/analytics/cloudflare";
import { THEME_SCRIPT } from "@/lib/theme";
import { HOME_VIEW_SCRIPT } from "@/lib/home-view";
import { EXPERIMENT_SCRIPT } from "@/lib/experiments/experiment";
import { I18nProvider } from "@/lib/i18n/provider";
import { InlineScript } from "@/components/inline-script";
import "./globals.css";

// Fonts are served from this site (app/fonts, latin subsets as Google Fonts served them, SIL OFL), not fetched
// from Google at build time: that fetch failed CI and production deploys on 2026-12-06.
// Geist for all text, Geist Mono for pay, dates and other figures (redesign, 2026-12).
const geist = localFont({
  src: "./fonts/geist-latin.woff2",
  weight: "100 900",
  variable: "--font-geist",
  display: "swap",
});

const geistMono = localFont({
  src: "./fonts/geist-mono-latin.woff2",
  weight: "400 500",
  variable: "--font-geist-mono",
  display: "swap",
  preload: false,
});

// Fonts of the ended glaze design experiment (docs/experiments.md). Nothing sets data-design="glaze" any more, so
// browsers never fetch them; they go when the glaze skin is removed from app/globals.css.
const glazeDisplay = localFont({
  src: "./fonts/inter-tight-latin.woff2",
  weight: "100 900",
  variable: "--font-glaze-display",
  display: "swap",
  preload: false,
});

const glazeBody = localFont({
  src: "./fonts/inter-latin.woff2",
  weight: "100 900",
  variable: "--font-glaze-body",
  display: "swap",
  preload: false,
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // theme-color is set by THEME_SCRIPT (lib/theme.ts) to match the chosen theme.
};

export const metadata: Metadata = {
  metadataBase: new URL("https://ugc.community"),
  title: "ugc.community — UGC Job Board & Creator Opportunities",
  description:
    "Find UGC jobs and brand opportunities in one searchable feed. Browse reviewed jobs posted by brands. Free for creators.",
  other: { "is-agentic-site-type": "app" },
  keywords: [
    "UGC",
    "creator",
    "user generated content",
    "brand deals",
    "influencer",
  ],
  openGraph: {
    title: "ugc.community — UGC Job Board & Creator Opportunities",
    description:
      "Find reviewed UGC jobs posted by brands, with pay, deliverables and usage rights up front. Free for creators.",
    images: [{ url: "/social-preview.png?v=brand-icon", width: 1200, height: 630, alt: "ugc.community — UGC jobs and creator opportunities" }],
    type: "website",
    locale: "en_US",
    siteName: "ugc.community",
  },
  twitter: {
    card: "summary_large_image",
    images: ["/social-preview.png?v=brand-icon"],
    title: "ugc.community — UGC Job Board & Creator Opportunities",
    description:
      "Find reviewed UGC jobs posted by brands, with pay, deliverables and usage rights up front. Free for creators.",
  },
  alternates: { canonical: "/" },
};


export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${geist.variable} ${geistMono.variable} ${glazeDisplay.variable} ${glazeBody.variable}`}>
      <head>
        <InlineScript html={THEME_SCRIPT} />
        <InlineScript html={EXPERIMENT_SCRIPT} />
        {/* The homepage's Jobs / Creators choice, before first paint (lib/home-view.ts). */}
        <InlineScript html={HOME_VIEW_SCRIPT} />
        {/* The feed's pay slider label, for pages reached by client navigation (lib/job-board/pay-range-script.ts). */}
        <InlineScript html={PAY_RANGE_SCRIPT} />
        <InlineScript html={`(function(){try{if(localStorage.getItem("ugc.analytics.consent")!==null||navigator.doNotTrack==="1"||navigator.globalPrivacyControl)document.documentElement.dataset.analyticsPreference="set"}catch(e){document.documentElement.dataset.analyticsPreference="set"}})()`} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        />
      </head>
      <body>
        <I18nProvider>{children}</I18nProvider>
        <AIReferralTracker />
        <EmailSignupScript />
        <InlineScript type="module" async src={CLOUDFLARE_BEACON_SRC} data-cf-beacon={CLOUDFLARE_BEACON_CONFIG} />
      </body>
    </html>
  );
}
