import 'server-only';

/* All settings come from environment variables (see .env.example).
   Without the Supabase / Cloudinary keys the app runs in LOCAL TEST MODE: applications
   are saved to .data/db.json and documents to .data/uploads on this computer. */

const env = (name: string) => (process.env[name] || '').trim();

export type WindowState = 'upcoming' | 'open' | 'closed';

/* Mon 7 Dec 2026 00:00 WAT and Mon 21 Dec 2026 23:59:59 WAT (WAT = UTC+1) */
const DEFAULT_OPENS = '2026-12-07T00:00:00+01:00';
const DEFAULT_CLOSES = '2026-12-21T23:59:59+01:00';
/* Applications started before the deadline may still arrive a little after it. */
const GRACE_MS = 30 * 60 * 1000;

function parseDate(value: string, fallback: string) {
  const t = Date.parse(value || fallback);
  return Number.isFinite(t) ? t : Date.parse(fallback);
}

/* Set to true to open the form before the opening date (used briefly on 4 Dec 2026, now off).
   It switches itself off on the opening date, when the normal dates take over.
   APPLICATIONS_FORCE_STATE, if set, still wins. */
const OPEN_EARLY = false;

export function applicationWindow() {
  const forced = env('APPLICATIONS_FORCE_STATE');
  const opensAt = parseDate(env('APPLICATIONS_OPEN_AT'), DEFAULT_OPENS);
  const early = OPEN_EARLY && Date.now() < opensAt ? 'open' : '';
  return {
    opensAt,
    closesAt: parseDate(env('APPLICATIONS_CLOSE_AT'), DEFAULT_CLOSES),
    forceState: ((['upcoming', 'open', 'closed'].includes(forced) ? forced : '') || early) as WindowState | '',
  };
}

export function windowState(now = Date.now(), withGrace = false): WindowState {
  const w = applicationWindow();
  if (w.forceState) return w.forceState;
  if (now < w.opensAt) return 'upcoming';
  return now <= w.closesAt + (withGrace ? GRACE_MS : 0) ? 'open' : 'closed';
}

export const supabaseConfig = () => ({
  url: env('SUPABASE_URL'),
  serviceKey: env('SUPABASE_SERVICE_ROLE_KEY'),
});
export const hasSupabase = () => !!(supabaseConfig().url && supabaseConfig().serviceKey);

export const cloudinaryConfig = () => {
  /* Either CLOUDINARY_URL=cloudinary://key:secret@cloud, or the three separate values. */
  const url = env('CLOUDINARY_URL');
  const m = url.match(/^cloudinary:\/\/([^:]+):([^@]+)@(.+)$/);
  return {
    cloudName: m ? m[3] : env('CLOUDINARY_CLOUD_NAME'),
    apiKey: m ? m[1] : env('CLOUDINARY_API_KEY'),
    apiSecret: m ? m[2] : env('CLOUDINARY_API_SECRET'),
    folder: env('CLOUDINARY_FOLDER') || 'thnc-scholarship/2026-2027',
  };
};
export const hasCloudinary = () => {
  const c = cloudinaryConfig();
  return !!(c.cloudName && c.apiKey && c.apiSecret);
};

/* Local test mode is never allowed on a real deployment: there, missing keys are an error. */
export function assertStorageConfigured() {
  if (process.env.VERCEL && (!hasSupabase() || !hasCloudinary())) {
    throw new Error('Supabase and Cloudinary must be configured on the server (see README).');
  }
}

export function sessionSecret() {
  const s = env('SESSION_SECRET');
  if (s.length >= 32) return s;
  if (process.env.NODE_ENV === 'production') throw new Error('SESSION_SECRET must be set (32+ characters).');
  return 'local-test-mode-session-secret-change-me-0000';
}

/* Mailgun: the API key, the sending domain as added in Mailgun, and its region (us, or eu for EU-hosted domains). */
export const emailConfig = () => ({
  mailgunKey: env('MAILGUN_API_KEY'),
  mailgunDomain: env('MAILGUN_DOMAIN'),
  mailgunBase: env('MAILGUN_REGION').toLowerCase() === 'eu' ? 'https://api.eu.mailgun.net' : 'https://api.mailgun.net',
  from: env('EMAIL_FROM') || 'The Hope Nation Church <scholarship@thehopenation.church>',
  replyTo: env('EMAIL_REPLY_TO') || 'info@thehopenation.church',
});

export const emailEnabled = () => {
  const c = emailConfig();
  return !!(c.mailgunKey && c.mailgunDomain);
};

export const siteUrl = () => env('SITE_URL').replace(/\/$/, '');

export const TIME_ZONE = 'Africa/Lagos';
