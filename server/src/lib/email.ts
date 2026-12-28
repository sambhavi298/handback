import { config } from "../config.ts";
import { logger } from "./logger.ts";

type Email = { to: string; subject: string; text: string };

async function deliver(email: Email) {
  if (!config.RESEND_API_KEY) {
    // Local development: show the email in the terminal instead of sending it.
    if (config.NODE_ENV === "development") console.log(`\n--- email to ${email.to}\n${email.subject}\n\n${email.text}\n---\n`);
    else if (config.NODE_ENV === "production") logger.warn("email not sent: RESEND_API_KEY is not set");
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${config.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: config.EMAIL_FROM, ...email }),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`Resend replied ${res.status}`);
}

export const mailer = { deliver };

// Sends in the background. A failed email is logged, but never undoes the action it is about.
export function sendEmail(email: Email) {
  mailer.deliver(email).catch((error: Error) => logger.error({ reason: error.message }, "email failed"));
}
