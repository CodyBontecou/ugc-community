import { emailBrandMark } from "@/lib/email/brand";

/** The code the mobile app asks for. Plain ink on white, like the site. `code` is digits only. */
export function generateSignInCodeEmail(code: string) {
  const font = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;background-color:#F5F5F5;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td align="center" style="padding:48px 20px;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:480px;background-color:#FFFFFF;border:1px solid #E5E5E5;border-radius:12px;">
      <tr><td style="padding:32px 32px 0;">${emailBrandMark()}</td></tr>
      <tr><td style="padding:24px 32px 0;font-family:${font};font-size:16px;line-height:1.6;color:#171717;">Enter this code in the app to sign in. It expires in 5 minutes.</td></tr>
      <tr><td style="padding:20px 32px 0;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:34px;font-weight:700;letter-spacing:8px;color:#171717;">${code}</td></tr>
      <tr><td style="padding:24px 32px 32px;font-family:${font};font-size:14px;line-height:1.6;color:#5C5C5C;">If you didn't ask for this code, you can ignore this email. Never share it with anyone.</td></tr>
    </table>
  </td></tr></table>
</body></html>`;
}
