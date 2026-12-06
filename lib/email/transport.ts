import { getCloudflareContext } from "@opennextjs/cloudflare";
import { deliverEmail, EmailDeliveryError, emailPlainText } from "./delivery";
export interface TransactionalEmail {
  to: string;
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
  headers?: Record<string, string>;
  /** Defaults to noreply@. Any other sender must be in the binding's allowed_sender_addresses. */
  from?: { email: string; name: string };
}
export async function sendEmail(message: TransactionalEmail) {
  const { env } = await getCloudflareContext({ async: true });
  if (!env.EMAIL) throw new EmailDeliveryError("E_CONFIGURATION");
  return deliverEmail(env.EMAIL, {
    ...message,
    from: message.from ?? { email: "noreply@ugc.community", name: "ugc.community" },
    text: message.text || emailPlainText(message.html),
  });
}
