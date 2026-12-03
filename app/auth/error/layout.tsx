import type { Metadata } from "next";

// Sign-in error screens are user-specific and thin; keep them out of search.
export const metadata: Metadata = {
  title: "Sign-in error — ugc.community",
  robots: { index: false, follow: false },
};

export default function AuthErrorLayout({ children }: { children: React.ReactNode }) {
  return children;
}
