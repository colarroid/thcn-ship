import { fail, json, TOO_MANY } from '@/lib/api';
import { windowState } from '@/lib/config';
import { newUploadSession } from '@/lib/files';
import { allow, clientIp } from '@/lib/ratelimit';

/* Starts uploading an application's documents: a signed, random folder for this attempt. */
export async function POST() {
  if (windowState(Date.now(), true) !== 'open') return fail(403, 'Applications are not open.');
  if (!allow(`session:${await clientIp()}`, 20, 10 * 60_000)) return fail(429, TOO_MANY);
  return json({ uploadId: newUploadSession() });
}
