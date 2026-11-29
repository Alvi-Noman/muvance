import nodemailer from 'nodemailer';

// On the Muvance server the outgoing relay's login comes as RELAY_USER / RELAY_PASSWORD.
const smtpUser = () => process.env.SMTP_USER || process.env.RELAY_USER;

export function emailConfigured() {
  return Boolean(process.env.SMTP_HOST && smtpUser());
}

export async function sendEmail(to: string, subject: string, text: string, html: string) {
  if (!emailConfigured()) return false;
  const port = Number(process.env.SMTP_PORT ?? 587);
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: smtpUser()
      ? { user: smtpUser()!, pass: process.env.SMTP_PASSWORD ?? process.env.RELAY_PASSWORD ?? '' }
      : undefined,
  });
  await transport.sendMail({
    from: process.env.EMAIL_FROM ?? 'Muvance Script Studio <no-reply@muvance.com>',
    to,
    subject,
    text,
    html,
  });
  return true;
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) =>
    c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&#39;',
  );
}
