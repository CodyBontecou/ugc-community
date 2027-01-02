import { deleteAccount, revokeAppleAccess } from "@/lib/account/delete-account";
import { activeSession } from "@/lib/auth/active-session";
import { appleOptions, ensureAppleClientSecret, isPlaceholderEmail } from "@/lib/auth/providers";
import { emailBrandMark } from "@/lib/email/brand";
import { sendEmail } from "@/lib/email/transport";
import { boardBindings, spaceMediaBucket } from "@/lib/job-board/bindings";
import { refundRejectedFeatured } from "@/lib/job-board/featured";
import { readBody, sameOrigin } from "@/lib/job-board/http";
import { refundUnusableUpgrades } from "@/lib/job-board/upgrades";

/** Deletes the signed-in account for good: { confirm: "DELETE" }. Used by the settings page and the app. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  const session = await activeSession("Sign in to delete your account");
  if (session instanceof Response) return session;
  const body = await readBody(request, 1_000).catch(() => null) as { confirm?: unknown } | null;
  if (body?.confirm !== "DELETE") return Response.json({ error: "Type DELETE to confirm" }, { status: 400 });
  const user = { id: session.user.id, email: session.user.email };
  const db = (await boardBindings()).JOB_BOARD;
  try {
    // Apple being down must not keep somebody's data here.
    await ensureAppleClientSecret().then(() => revokeAppleAccess(db, user.id, appleOptions)).catch(error => console.error("Ending the Apple sign-in failed", error));
    await deleteAccount(db, await spaceMediaBucket(), user);
  } catch (error) {
    console.error("Account deletion failed", error);
    return Response.json({ error: "We couldn’t finish deleting your account. Please try again." }, { status: 503 });
  }
  // A paid listing that never went live is refunded; the cron sweep retries one that fails.
  const secret = process.env.STRIPE_SECRET_KEY;
  if (secret) await refundRejectedFeatured(db, secret).then(() => refundUnusableUpgrades(db, secret)).catch(error => console.error("Refund after account deletion failed; the cron sweep will retry", error));
  if (!isPlaceholderEmail(user.email)) await sendEmail({
    to: user.email, subject: "Your ugc.community account was deleted",
    html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#1A1614;line-height:1.6">${emailBrandMark()}
<h1 style="margin:20px 0 8px;font-size:22px;line-height:1.3">Your account was deleted</h1>
<p style="margin:0 0 12px;font-size:15px">Your listings are closed, and your profile, files and details are gone. Brands you applied to may still have the email we sent them with your application.</p>
<p style="margin:0;font-size:15px">Didn’t do this? Reply to this email.</p></div>`,
    text: "Your ugc.community account was deleted.\n\nYour listings are closed, and your profile, files and details are gone. Brands you applied to may still have the email we sent them with your application.\n\nDidn’t do this? Reply to this email.",
  }).catch(error => console.error("The account deletion email failed", error));
  return Response.json({ deleted: true });
}
