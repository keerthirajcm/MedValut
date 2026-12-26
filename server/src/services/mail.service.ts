import nodemailer from "nodemailer";
import { env } from "../config/env";

export type MailPayload = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

let transporter: ReturnType<typeof nodemailer.createTransport> | null = null;

function getTransporter() {
  if (transporter) return transporter;
  if (!env.smtpHost) {
    throw new Error("SMTP is not configured. Set SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASS/SMTP_FROM.");
  }
  transporter = nodemailer.createTransport({
    host: env.smtpHost,
    port: env.smtpPort,
    secure: env.smtpSecure,
    auth: env.smtpUser
      ? {
          user: env.smtpUser,
          pass: env.smtpPass
        }
      : undefined
  });
  return transporter;
}

export async function sendMail(payload: MailPayload): Promise<void> {
  const mailer = getTransporter();
  await mailer.sendMail({
    from: env.smtpFrom,
    to: payload.to,
    subject: payload.subject,
    html: payload.html,
    text: payload.text
  });
}

export function isSmtpConfigured(): boolean {
  return Boolean(env.smtpHost && env.smtpFrom);
}
