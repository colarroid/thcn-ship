import { fail, json, readJson, SERVER_ERROR, TOO_MANY } from '@/lib/api';
import { windowState } from '@/lib/config';
import { signUpload, UploadError } from '@/lib/files';
import { allow, clientIp } from '@/lib/ratelimit';

/* Permission to upload one document: checks its type and size first, then returns a Cloudinary
   signature for exactly this folder and field (or, in local test mode, a token for /api/uploads/local). */
export async function POST(req: Request) {
  if (windowState(Date.now(), true) !== 'open') return fail(403, 'Applications are not open.');
  if (!allow(`sign:${await clientIp()}`, 60, 10 * 60_000)) return fail(429, TOO_MANY);
  const body = await readJson(req, 5_000);
  if (!body) return fail(400, 'Bad request.');
  try {
    return json(signUpload(body.uploadId, String(body.field || ''), String(body.name || ''), Number(body.size), String(body.type || '')));
  } catch (e) {
    if (e instanceof UploadError) return fail(400, e.message);
    console.error('Upload signing failed:', e);
    return fail(500, SERVER_ERROR);
  }
}
