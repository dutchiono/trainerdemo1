import "server-only";
import nodemailer from "nodemailer";

export type MailInput = { to: string; subject: string; text: string; html?: string };

export function mailerStatus() {
  const resend = Boolean(process.env.RESEND_API_KEY);
  const smtp = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
  return { configured: resend || smtp, provider: resend ? "resend" : smtp ? "smtp" : null };
}

/** Sends via Resend (preferred) or SMTP. Returns false instead of throwing so callers never fail on email. */
export async function sendMail(input: MailInput): Promise<boolean> {
  const from =
    process.env.MAIL_FROM ||
    process.env.RESEND_FROM_EMAIL ||
    process.env.SMTP_USER ||
    "DeLoCo Training <alerts@jontrainer.miono.live>";

  try {
    if (process.env.RESEND_API_KEY) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [input.to],
          subject: input.subject,
          text: input.text,
          html: input.html,
        }),
      });
      return res.ok;
    }

    if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
      const port = Number(process.env.SMTP_PORT || 465);
      const transport = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port,
        secure: port === 465,
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      });
      await transport.sendMail({ from, ...input });
      return true;
    }
  } catch {
    // Transport errors can embed recipient addresses and message data.
    console.error("[mailer] send failed");
  }
  return false;
}
