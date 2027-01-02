import { emailBrandMark } from "@/lib/email/brand";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer, emailOTP, magicLink } from "better-auth/plugins";
import { generateSignInCodeEmail } from "./sign-in-code-email";
import { appleOptions, enabledSocialProviders, TRUSTED_LINK_PROVIDERS } from "./providers";
import { authD1, authDb, authSchema as schema } from "./db";
import { claimOrphanedListings } from "@/lib/job-board/relink";
import { sendEmail } from "@/lib/email/transport";


function generateMagicLinkEmail(url: string): string {
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin: 0; padding: 0; background-color: #FFFBF9; -webkit-font-smoothing: antialiased;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #FFFBF9;">
    <tr>
      <td align="center" style="padding: 48px 20px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: 520px; background-color: #FFFFFF; border-radius: 24px; box-shadow: 0 8px 40px rgba(26, 22, 20, 0.08);">
          <tr>
            <td style="height: 4px; background: linear-gradient(90deg, #FF9A8B 0%, #FF6B95 50%, #A855F7 100%); border-radius: 24px 24px 0 0;"></td>
          </tr>
          <tr>
            <td align="center" style="padding: 48px 40px 0 40px;">
              ${emailBrandMark()}
            </td>
          </tr>
          <tr>
            <td align="center" style="padding: 40px 40px 0 40px;">
              <h1 style="margin: 0; font-family: Georgia, 'Times New Roman', serif; font-size: 28px; font-weight: 400; line-height: 1.2; color: #1A1614;">
                Sign in to ugc.community
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding: 24px 40px 0 40px;">
              <p style="margin: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; font-size: 16px; line-height: 1.7; color: #625850;">
                Click the button below to sign in. This link will expire in 5 minutes.
              </p>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding: 32px 40px 0 40px;">
              <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td style="border-radius: 50px; background: linear-gradient(135deg, #FF9A8B 0%, #FF6B95 100%); box-shadow: 0 4px 16px rgba(255, 107, 149, 0.3);">
                    <a href="${url}" target="_blank" style="display: inline-block; padding: 14px 32px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; font-size: 15px; font-weight: 600; color: #FFFFFF; text-decoration: none;">
                      Sign In
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 40px 0 40px;">
              <p style="margin: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; font-size: 14px; line-height: 1.6; color: #A69B91;">
                If you didn't request this link, you can safely ignore this email.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 40px 48px 40px;">
              <p style="margin: 0; font-family: Georgia, 'Times New Roman', serif; font-size: 16px; color: #1A1614;">
                — The ugc.community team
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `.trim();
}

const socialProviders = enabledSocialProviders();

export const auth = betterAuth({
  database: drizzleAdapter(authDb, {
    provider: "sqlite",
    schema: {
      user: schema.users,
      session: schema.sessions,
      account: schema.accounts,
      verification: schema.verifications,
    },
  }),
  plugins: [
    magicLink({
      sendMagicLink: async ({ email, url }) => {
        await sendEmail({
          to: email,
          subject: "Sign in to ugc.community",
          html: generateMagicLinkEmail(url),
          text: `Sign in to ugc.community: ${url}\n\nThis link expires in 5 minutes. If you did not request it, ignore this email.`,
        });
      },
      expiresIn: 60 * 5, // 5 minutes
      disableSignUp: false,
    }),
    // The mobile app signs in with a code typed from the same email address: a link would open the browser instead.
    emailOTP({
      otpLength: 6,
      expiresIn: 60 * 5,
      allowedAttempts: 3,
      storeOTP: "hashed",
      sendVerificationOTP: async ({ email, otp, type }) => {
        if (type !== "sign-in") return;
        await sendEmail({
          to: email,
          subject: `${otp} is your ugc.community sign-in code`,
          html: generateSignInCodeEmail(otp),
          text: `Your ugc.community sign-in code is ${otp}\n\nIt expires in 5 minutes. If you did not request it, ignore this email.`,
        });
      },
    }),
    // The app has no cookie jar: it sends the signed session token it got at sign-in. Unsigned tokens are refused.
    bearer({ requireSignature: true }),
  ],
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      enabled: !!process.env.GOOGLE_CLIENT_ID,
      disableSignUp: false,
    },
    apple: appleOptions,
    linkedin: {
      clientId: process.env.LINKEDIN_CLIENT_ID || "",
      clientSecret: process.env.LINKEDIN_CLIENT_SECRET || "",
      enabled: socialProviders.includes("linkedin"),
    },
    tiktok: {
      clientKey: process.env.TIKTOK_CLIENT_KEY || "",
      clientSecret: process.env.TIKTOK_CLIENT_SECRET || "",
      // better-auth asks only for user.info.profile, but the open_id, name and avatar it reads need user.info.basic.
      scope: ["user.info.basic"],
      enabled: socialProviders.includes("tiktok"),
    },
  },
  account: {
    // Signing in with a second provider that has the same verified email joins the
    // existing account instead of failing. TikTok gives no email, so it never links by email.
    accountLinking: { enabled: true, trustedProviders: TRUSTED_LINK_PROVIDERS },
  },
  user: {
    additionalFields: {
      username: {
        type: "string",
        required: false,
        unique: true,
      },
      displayName: {
        type: "string",
        required: false,
      },
      bio: {
        type: "string",
        required: false,
      },
      websiteUrl: {
        type: "string",
        required: false,
      },
      role: {
        type: "string",
        required: false,
        defaultValue: "creator",
      },
    },
  },
  databaseHooks: {
    session: {
      create: {
        // Nothing reads the sign-in IP address, so it isn't stored (the privacy policy says so). Not done with
        // `advanced.ipAddress.disableIpTracking`: that also switches off better-auth's per-IP rate limits.
        before: async (session) => ({ data: { ...session, ipAddress: null } }),
        // On every sign-in, hand back brand listings from before the D1 move (lib/job-board/relink.ts).
        // It never blocks signing in.
        after: async (session) => {
          try {
            const user = await authD1.prepare("SELECT id, email, email_verified FROM users WHERE id=?")
              .bind(session.userId).first<{ id: string; email: string; email_verified: number }>();
            if (!user) return;
            const claimed = await claimOrphanedListings(authD1, { id: user.id, email: user.email, emailVerified: user.email_verified === 1 });
            if (claimed) console.log(`Re-linked ${claimed} earlier listing(s) to a signed-in account`);
          } catch (error) {
            console.error("Re-linking earlier listings failed", error);
          }
        },
      },
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // 1 day
    cookieCache: {
      enabled: true,
      maxAge: 5 * 60, // 5 minutes
    },
  },
  trustedOrigins: [
    "http://localhost:3000",
    "https://ugc.community",
    // Apple posts its sign-in result back to the callback (response_mode=form_post).
    "https://appleid.apple.com",
  ],
  onAPIError: {
    errorURL: `${process.env.BETTER_AUTH_URL || "http://localhost:3000"}/auth/error`,
  },
});

export type Session = typeof auth.$Infer.Session;
