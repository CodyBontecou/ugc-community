import { SignInForm } from "@/components/auth";
import { signInCallback } from "@/lib/auth/callback";
import type { Metadata } from "next";
import { visibleSocialProviders } from "@/lib/auth/providers";

export const metadata: Metadata = {
  title: "Sign In - ugc.community",
  alternates: { canonical: "/sign-in" },
  robots: { index: false, follow: true },
  description: "Sign in to your ugc.community account",
};

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ callbackUrl?: string; tiktok?: string }> }) {
  const params = await searchParams;
  const callbackURL = signInCallback(params.callbackUrl);
  return (
    <>
      <SignInForm callbackURL={callbackURL} providers={visibleSocialProviders({ showTikTok: params.tiktok === "1" })} />
      <div className="w-full max-w-md px-2 text-center text-sm leading-relaxed text-warm-gray-600 sm:px-4">
        <p>Create an account or sign in to post a job, save a creator profile, or apply to email-enabled jobs. Reading listings and guides requires no account; seeing every job and creator takes a free account. Job posting is free during launch.</p>
        <a href="/" className="mt-3 inline-flex min-h-11 items-center justify-center text-rose-deep underline underline-offset-4">See the newest UGC jobs without signing in</a>
      </div>
    </>
  );
}
