type AccountMailKind = "verification" | "password-reset";

const brand = "DeLoCo Training";
const field = { forest: "#26302A", moss: "#A5C45E", fern: "#3F8F5E", mist: "#EEF0EA", stone: "#BDB2A1", gray: "#6B665E" };

const copy = {
  verification: {
    subject: "Verify your email for DeLoCo Training",
    heading: "Verify your email",
    intro: "Confirm your email address to finish creating your DeLoCo Training account.",
    action: "Verify email",
  },
  "password-reset": {
    subject: "Reset your DeLoCo Training password",
    heading: "Reset your password",
    intro: "Use the link below to choose a new password for your DeLoCo Training account.",
    action: "Reset password",
  },
} as const;

const entities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => entities[char]);
}

export function accountEmail(kind: AccountMailKind, link: string) {
  const { subject, heading, intro, action } = copy[kind];
  // The account routes supply their existing origin-pinned URL. Escape it for both HTML contexts
  // without changing its path, fragment, or token. No external images, fonts, or tracking.
  const url = escapeHtml(link);
  const fallback = "If the button doesn’t open, copy and paste this link into your browser:";
  const expiry = "This link can be used once and expires in 30 minutes.";
  const ignore = "If you didn’t request this, you can ignore this email.";
  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><title>${subject}</title></head>
<body style="margin:0;padding:0;background-color:${field.mist};color:${field.forest};font-family:Arial,Helvetica,sans-serif;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="${field.mist}" style="background-color:${field.mist};"><tr><td align="center" style="padding:24px 12px;">
<!--[if mso]><table role="presentation" width="560" cellspacing="0" cellpadding="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="${field.mist}" style="width:100%;max-width:560px;border:1px solid ${field.stone};background-color:${field.mist};">
<tr><td bgcolor="${field.forest}" style="padding:20px 24px;background-color:${field.forest};color:${field.mist};border-bottom:4px solid ${field.fern};font-size:21px;line-height:28px;font-weight:bold;">${brand}</td></tr>
<tr><td style="padding:24px;color:${field.forest};">
<h1 style="margin:0 0 14px;font-size:28px;line-height:34px;">${heading}</h1>
<p style="margin:0 0 22px;font-size:16px;line-height:24px;">${intro}</p>
<table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td align="center" bgcolor="${field.moss}" style="background-color:${field.moss};border-radius:8px;mso-padding-alt:14px 22px;">
<a href="${url}" rel="noreferrer" style="display:inline-block;padding:14px 22px;mso-padding-alt:0;color:${field.forest};font-size:16px;line-height:20px;font-weight:bold;text-decoration:none;">${action}</a>
</td></tr></table>
<p style="margin:22px 0 0;font-size:14px;line-height:21px;">${expiry} ${ignore}</p>
<p style="margin:20px 0 4px;font-size:14px;line-height:21px;color:${field.gray};">${fallback}</p>
<p style="margin:0;font-size:14px;line-height:21px;overflow-wrap:anywhere;word-break:break-all;"><a href="${url}" rel="noreferrer" style="color:${field.forest};text-decoration:underline;">${url}</a></p>
</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body></html>`;
  const text = [brand, heading, intro, link, expiry + " " + ignore].join("\n\n");
  return { subject, text, html };
}
