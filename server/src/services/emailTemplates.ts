import { env } from "../config/env";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function layout(title: string, body: string): string {
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title></head>
<body style="margin:0;background:#F5F9FF;font-family:Arial,Helvetica,sans-serif;color:#0A1837;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5F9FF;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #dbe7f3;">
        <tr>
          <td style="background:#0A1837;padding:24px 28px;">
            <div style="color:#22D3BE;font-size:12px;letter-spacing:1.5px;font-weight:700;text-transform:uppercase;">MedVault</div>
            <div style="color:#F5F9FF;font-size:24px;font-weight:700;margin-top:8px;">${escapeHtml(title)}</div>
          </td>
        </tr>
        <tr><td style="padding:28px;line-height:1.6;font-size:15px;">${body}</td></tr>
        <tr><td style="padding:18px 28px;background:#f8fbff;border-top:1px solid #e6eef7;color:#51627a;font-size:12px;">
          MedVault Administration Team<br/>This is an automated security message. Do not share credentials.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

export function buildDoctorApprovalEmail(input: {
  doctorName: string;
  doctorId: string;
  email: string;
  temporaryPassword: string;
  expiresAt: Date;
}) {
  const loginUrl = `${env.appBaseUrl.replace(/\/$/, "")}/login?role=doctor`;
  const subject = "MedVault — Doctor Registration Approved";
  const text = `Dear Dr. ${input.doctorName},

Your MedVault registration application has been successfully approved.

Doctor ID: ${input.doctorId}
Registered Email: ${input.email}
Temporary Password: ${input.temporaryPassword}

Login URL: ${loginUrl}

Your temporary password is valid for 24 hours and expires at ${input.expiresAt.toISOString()}. You must change your password and complete passkey registration during your first login.

Welcome to MedVault.

Regards,
MedVault Administration Team`;

  const body = `
    <p>Dear Dr. ${escapeHtml(input.doctorName)},</p>
    <p>Your MedVault registration application has been <strong style="color:#0f766e;">successfully approved</strong>.</p>
    <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin:18px 0;border-collapse:collapse;">
      <tr><td style="padding:10px 12px;background:#F5F9FF;border:1px solid #dbe7f3;font-weight:700;width:180px;">Doctor ID</td><td style="padding:10px 12px;border:1px solid #dbe7f3;font-family:Consolas,monospace;">${escapeHtml(input.doctorId)}</td></tr>
      <tr><td style="padding:10px 12px;background:#F5F9FF;border:1px solid #dbe7f3;font-weight:700;">Registered Email</td><td style="padding:10px 12px;border:1px solid #dbe7f3;">${escapeHtml(input.email)}</td></tr>
      <tr><td style="padding:10px 12px;background:#F5F9FF;border:1px solid #dbe7f3;font-weight:700;">Temporary Password</td><td style="padding:10px 12px;border:1px solid #dbe7f3;font-family:Consolas,monospace;">${escapeHtml(input.temporaryPassword)}</td></tr>
      <tr><td style="padding:10px 12px;background:#F5F9FF;border:1px solid #dbe7f3;font-weight:700;">Login URL</td><td style="padding:10px 12px;border:1px solid #dbe7f3;"><a href="${escapeHtml(loginUrl)}" style="color:#0A7EA4;">${escapeHtml(loginUrl)}</a></td></tr>
    </table>
    <p style="padding:12px 14px;background:#FFF8E6;border:1px solid #F5D57A;border-radius:10px;color:#6b4f00;">
      <strong>Important:</strong> Your temporary password is valid for 24 hours (expires ${escapeHtml(input.expiresAt.toUTCString())}).
      You must change your password and complete passkey registration during your first login.
    </p>
    <p>Welcome to MedVault.</p>
    <p>Regards,<br/><strong>MedVault Administration Team</strong></p>`;
  return { subject, text, html: layout(subject, body) };
}

export function buildApplicationStatusEmail(input: {
  doctorName: string;
  applicationRef: string;
  status: "submitted" | "correction_required" | "rejected" | "email_verification";
  message?: string;
  verificationUrl?: string;
  trackingUrl?: string;
}) {
  const titles = {
    submitted: "Doctor Application Submitted",
    correction_required: "Doctor Application Correction Required",
    rejected: "Doctor Application Update",
    email_verification: "Verify Your MedVault Doctor Application Email"
  } as const;
  const subject = `MedVault — ${titles[input.status]}`;
  const lead = {
    submitted: "Your doctor registration application has been submitted and is pending administrator review.",
    correction_required: "Your doctor registration application requires corrections before it can be approved.",
    rejected: "Your doctor registration application was reviewed by the MedVault administration team.",
    email_verification: "Please verify your email address to continue your MedVault doctor registration."
  }[input.status];
  const action = input.verificationUrl
    ? `<p><a href="${escapeHtml(input.verificationUrl)}" style="display:inline-block;background:#0A1837;color:#F5F9FF;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:700;">Verify Email</a></p>`
    : input.trackingUrl
      ? `<p><a href="${escapeHtml(input.trackingUrl)}" style="display:inline-block;background:#0A1837;color:#F5F9FF;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:700;">View Application Status</a></p>`
      : "";
  const messageBlock = input.message
    ? `<p style="padding:12px 14px;background:#F5F9FF;border:1px solid #dbe7f3;border-radius:10px;"><strong>Message:</strong><br/>${escapeHtml(input.message)}</p>`
    : "";
  const text = `Dear Dr. ${input.doctorName},

${lead}

Application Reference: ${input.applicationRef}
${input.message ? `\nMessage: ${input.message}\n` : ""}${input.verificationUrl ? `\nVerify Email: ${input.verificationUrl}\n` : ""}${input.trackingUrl ? `\nTrack Application: ${input.trackingUrl}\n` : ""}

Regards,
MedVault Administration Team`;
  const body = `
    <p>Dear Dr. ${escapeHtml(input.doctorName)},</p>
    <p>${escapeHtml(lead)}</p>
    <p><strong>Application Reference:</strong> <span style="font-family:Consolas,monospace;">${escapeHtml(input.applicationRef)}</span></p>
    ${messageBlock}
    ${action}
    <p>Regards,<br/><strong>MedVault Administration Team</strong></p>`;
  return { subject, text, html: layout(subject, body) };
}
