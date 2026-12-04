import { after } from 'next/server';
import { fail, json, readJson, SERVER_ERROR, TOO_MANY } from '@/lib/api';
import { windowState } from '@/lib/config';
import { sendConfirmation } from '@/lib/email';
import { UploadError, verifyUploads } from '@/lib/files';
import { checkApplication, identityKeys, visibleFields, type UploadedFile } from '@/lib/form/rules';
import { allow, clientIp } from '@/lib/ratelimit';
import { DuplicateApplicationError, store } from '@/lib/store';

/* Receives a finished application:
   1. the window is open (with a short grace period after the deadline)
   2. each document is where the browser says, in this attempt's folder, and is the right kind and size
   3. every answer passes the same rules as the form
   4. no application exists yet for this email, phone, matric number or JAMB number
   then saves it, and sends the confirmation email. */
export async function POST(req: Request) {
  const state = windowState(Date.now(), true);
  if (state === 'upcoming') {
    return fail(403, 'Applications for The Hope Nation Church Scholarship 2026/2027 aren’t open yet. Please come back when they open.', { code: 'upcoming' });
  }
  if (state !== 'open') {
    return fail(403, 'Applications for The Hope Nation Church Scholarship 2026/2027 are now closed.', { code: 'closed' });
  }
  if (!allow(`submit:${await clientIp()}`, 10, 10 * 60_000)) return fail(429, TOO_MANY);

  const body = await readJson(req, 300_000);
  if (!body || typeof body.answers !== 'object' || !body.answers) return fail(400, 'Bad request.');

  try {
    const files = await verifyUploads((body.files || {}) as Record<string, unknown>, (body.uploadSessions || {}) as Record<string, unknown>);
    const fileInfo: Record<string, UploadedFile> = {};
    for (const [k, f] of Object.entries(files)) fileInfo[k] = { name: f.name, bytes: f.bytes, format: f.format };

    const { errors, ineligible, answers } = checkApplication(body.answers as Record<string, unknown>, fileInfo);
    if (ineligible) return fail(400, 'Based on your answers, you are not eligible for this year’s scholarship.', { code: 'ineligible' });
    if (errors.length) {
      return fail(400, 'Some answers need your attention before you can submit.', { code: 'invalid', errors: errors.slice(0, 20) });
    }

    /* keep only the documents for questions the applicant actually saw */
    const seen = new Set(visibleFields(answers).map((f) => f.id));
    const visibleFiles = Object.fromEntries(Object.entries(files).filter(([k]) => seen.has(k)));

    const keys = identityKeys(answers);
    const s = store();
    if (await s.isDuplicate(keys)) {
      return fail(409, 'It looks like you’ve already applied.', { code: 'duplicate' });
    }
    const { id, ref } = await s.createApplication({ answers, files: visibleFiles, keys });

    const email = String(answers.email || '');
    const willEmail = !!process.env.RESEND_API_KEY;
    if (willEmail) {
      /* sent after the response, so a slow email service doesn't hold up the applicant */
      after(async () => {
        if (await sendConfirmation(email, ref, answers, Object.keys(visibleFiles).length)) await s.markEmailSent(id);
      });
    }
    return json({ ref, emailSent: willEmail }, 201);
  } catch (e) {
    if (e instanceof UploadError) return fail(400, e.message, { code: 'upload' });
    if (e instanceof DuplicateApplicationError) return fail(409, 'It looks like you’ve already applied.', { code: 'duplicate' });
    console.error('Application failed:', e);
    return fail(500, SERVER_ERROR);
  }
}
