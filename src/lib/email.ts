import 'server-only';
import { emailConfig, emailEnabled, siteUrl } from '@/lib/config';
import { STEPS, displayValue, isVisible, oppLabel, rankedOpportunities, stepVisible, type Answers } from '@/lib/form/rules';

/* The applicant's confirmation email, sent with Mailgun (https://www.mailgun.com) when MAILGUN_API_KEY and MAILGUN_DOMAIN are set.
   It matches the copy shown on the form's confirmation screen. */

const esc = (s: unknown) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const SCAM = 'The Hope Nation Church will never ask you to pay any money to apply for or receive any part of this scholarship.';
/* The applicants' WhatsApp group (the same link is on the confirmation page, site/vendor/form.js). */
const WA_GROUP = 'https://chat.whatsapp.com/Jn1LjBCUGdoKJpIBCyLiB0';
/* The church's details, as in the site footer (site/footer.html). */
const ADDRESS = ['The Hope Nation Church', 'Tripple C. Event Center', '8/9 Commercial Avenue, Sabo, Yaba, Lagos'];
const PHONES = [['(+234) 707 610 3456', '+2347076103456'], ['(+234) 707 684 5799', '+2347076845799']];
const SOCIALS = [
  ['Instagram', 'https://www.instagram.com/thehopenationchurch'],
  ['Telegram', 'https://t.me/+6jvG-kZdvYVjNzg8'],
  ['YouTube', 'https://www.youtube.com/@thehopenationchurch'],
  ['Spotify', 'https://open.spotify.com/show/0cdAHhKAR3u2YiMeQsXIeG'],
];
/* Images in email need a full address. The logo and title are one image on black (made by
   scripts/make-email-header.mjs) because dark mode recolours backgrounds but not images: a white logo
   on an HTML background turns invisible when the background is flipped to light. The header cell's
   background is also set as an image (linear-gradient), which Gmail's dark mode leaves alone. */
const headerUrl = () => `${siteUrl() || 'https://scholarship.thehopenation.church'}/assets/email-header.png?v=2`;

function answerRows(a: Answers) {
  const rows: [string, string][] = [];
  for (const step of STEPS) {
    if (!stepVisible(step, a)) continue;
    for (const f of step.fields) {
      if (!isVisible(f, a) || ['file', 'checkbox', 'heading', 'checkboxes', 'ranking'].includes(f.type)) continue;
      const v = displayValue(f, a);
      if (v) rows.push([f.label || f.id, v]);
    }
  }
  return rows;
}

function applied(a: Answers) {
  return rankedOpportunities(a).map((o) => {
    if (o !== 'internship') return { label: oppLabel(o), extra: '' };
    const first = String(a.track_first || ''), second = String(a.track_second || '');
    return { label: oppLabel(o), extra: first ? `First choice: ${first}${second ? `; second choice: ${second}` : ''}` : '' };
  });
}

export function confirmationEmail(ref: string, a: Answers, fileCount: number) {
  const name = String(a.full_name || '').split(' ')[0] || 'there';
  const subject = `Your application to The Hope Nation Church Scholarship — ${ref}`;
  const rows = answerRows(a);
  rows.push(['Documents uploaded', `${fileCount} files`]);
  const list = applied(a);

  const text = [
    `Hello ${name},`, '',
    'Thank you for applying for The Hope Nation Church Scholarship 2026/2027. We have received your application.', '',
    `Your reference number is ${ref}. Please keep it.`, '',
    'You applied for:', ...list.map((x, i) => `${i + 1}. ${x.label}${x.extra ? ` (${x.extra})` : ''}`), '',
    'Your answers:', ...rows.map(([k, v]) => `${k}: ${v}`), '',
    'Shortlisted applicants will be contacted by phone.', '',
    `For more information, join our WhatsApp group: ${WA_GROUP}`, '', SCAM, '',
    'Questions? Contact info@thehopenation.church.', '', 'The Hope Nation Church',
    '', '—', ADDRESS.join(', '), PHONES.map(([label]) => label).join(' · '), 'info@thehopenation.church',
    ...SOCIALS.map(([label, url]) => `${label}: ${url}`),
  ].join('\n');

  const html = `<!DOCTYPE html><html><body style="margin:0;padding:24px 12px;background:#f5f5f5;font-family:Inter,Arial,sans-serif;color:#333">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:10px;overflow:hidden">
<tr><td bgcolor="#0f0f0f" style="background-color:#0f0f0f;background-image:linear-gradient(#0f0f0f,#0f0f0f);border-bottom:3px solid #D40027;padding:22px 28px">
  <a href="https://thehopenation.church" style="text-decoration:none"><img src="${esc(headerUrl())}" width="200" height="86" alt="The Hope Nation Church — Scholarship 2026/2027" style="display:block;border:0;width:200px;height:86px;font-family:Arial,sans-serif;font-size:16px;font-weight:700;color:#ffffff"></a>
</td></tr>
<tr><td style="padding:28px;font-size:15px;line-height:1.65">
  <p style="margin:0 0 14px;font-weight:600;color:#121212">Hello ${esc(name)},</p>
  <p style="margin:0 0 14px">Thank you for applying for The Hope Nation Church Scholarship 2026/2027. We have received your application.</p>
  <div style="margin:20px 0;padding:18px;border:1px dashed #c9c9c9;border-radius:10px;background:#fafafa;text-align:center">
    <div style="font-size:12px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:#7a7a7a">Your reference number</div>
    <div style="font-family:Impact,'Arial Narrow',sans-serif;font-size:32px;letter-spacing:1.5px;color:#121212">${esc(ref)}</div>
    <div style="font-size:12px;color:#7a7a7a">Please keep it.</div>
  </div>
  <p style="margin:24px 0 8px;font-size:12px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:#6a6a6a">You applied for</p>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e6e6e6;border-radius:10px">
  ${list.map((x, i) => `<tr><td style="padding:12px 14px;${i ? 'border-top:1px solid #e6e6e6;' : ''}"><strong style="color:#121212">${i + 1}. ${esc(x.label)}</strong>${x.extra ? `<br><span style="font-size:13px;color:#6a6a6a">${esc(x.extra)}</span>` : ''}</td></tr>`).join('')}
  </table>
  <p style="margin:24px 0 8px;font-size:12px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:#6a6a6a">Your answers</p>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e6e6e6;border-radius:10px;font-size:13.5px">
  ${rows.map(([k, v], i) => `<tr style="background:${i % 2 ? '#fafafa' : '#ffffff'}"><td style="padding:10px 14px;color:#6a6a6a;vertical-align:top;width:40%">${esc(k)}</td><td style="padding:10px 14px;color:#121212;white-space:pre-wrap">${esc(v)}</td></tr>`).join('')}
  </table>
  <p style="margin:20px 0 14px">Shortlisted applicants will be contacted by phone.</p>
  <p style="margin:0 0 14px;padding:14px;border-radius:10px;background:#eef8f1;border:1px solid #bfe5cb;font-size:14px">For more information, and to hear first about events for students on campus, <a href="${WA_GROUP}" style="color:#1F8A4C;font-weight:700">join our WhatsApp group</a>.</p>
  <p style="margin:0 0 14px;padding:12px 14px;border-radius:10px;background:#fff4f5;color:#8a0019;font-size:14px"><strong>${SCAM}</strong></p>
  <p style="margin:0;font-weight:700;color:#121212">The Hope Nation Church</p>
</td></tr>
<tr><td style="padding:16px 28px;background:#fafafa;border-top:1px solid #e6e6e6;font-size:13px;color:#7a7a7a;text-align:center">Questions? Contact <a href="mailto:info@thehopenation.church" style="color:#D40027">info@thehopenation.church</a></td></tr>
<tr><td style="padding:24px 28px;background:#0f0f0f;border-top:3px solid #D40027;text-align:center;font-size:13px;line-height:1.7;color:#c6c6c6">
  <p style="margin:0 0 14px">${SOCIALS.map(([label, url]) => `<a href="${url}" style="color:#ffffff;font-weight:700;text-decoration:none">${label}</a>`).join('<span style="color:#555555">&nbsp;&nbsp;·&nbsp;&nbsp;</span>')}</p>
  <p style="margin:0 0 10px">${ADDRESS.map(esc).join('<br>')}</p>
  <p style="margin:0">${PHONES.map(([label, tel]) => `<a href="tel:${tel}" style="color:#c6c6c6;text-decoration:none">${label}</a>`).join('&nbsp;&nbsp;·&nbsp;&nbsp;')}<br><a href="mailto:info@thehopenation.church" style="color:#c6c6c6;text-decoration:none">info@thehopenation.church</a></p>
</td></tr>
</table></td></tr></table></body></html>`;

  return { subject, html, text };
}

/* true when sent; false when email isn't set up or the provider refused (the application is saved either way). */
export async function sendConfirmation(to: string, ref: string, a: Answers, fileCount: number): Promise<boolean> {
  const cfg = emailConfig();
  if (!emailEnabled() || !to) return false;
  const { subject, html, text } = confirmationEmail(ref, a, fileCount);
  const body = new URLSearchParams({ from: cfg.from, to, subject, html, text, 'h:Reply-To': cfg.replyTo });
  try {
    const res = await fetch(`${cfg.mailgunBase}/v3/${encodeURIComponent(cfg.mailgunDomain)}/messages`, {
      method: 'POST',
      headers: { Authorization: `Basic ${Buffer.from(`api:${cfg.mailgunKey}`).toString('base64')}` },
      body,
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) console.error('Confirmation email failed:', res.status, (await res.text()).slice(0, 300));
    return res.ok;
  } catch (e) {
    console.error('Confirmation email failed:', e);
    return false;
  }
}
