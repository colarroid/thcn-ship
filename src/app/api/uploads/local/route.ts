import { fail, json, SERVER_ERROR } from '@/lib/api';
import { hasCloudinary, windowState } from '@/lib/config';
import { saveLocalUpload, UploadError } from '@/lib/files';

/* LOCAL TEST MODE ONLY: receives a document when Cloudinary isn't configured.
   With Cloudinary set up, documents never pass through this server. */
export async function POST(req: Request) {
  if (hasCloudinary() || process.env.VERCEL) return fail(404, 'Not found.');
  if (windowState(Date.now(), true) !== 'open') return fail(403, 'Applications are not open.');
  try {
    const form = await req.formData();
    const file = form.get('file');
    if (!(file instanceof File)) return fail(400, 'No file received.');
    const stored = await saveLocalUpload(form.get('uploadId'), String(form.get('field') || ''), form.get('token'), file);
    return json({ file: stored });
  } catch (e) {
    if (e instanceof UploadError) return fail(400, e.message);
    console.error('Local upload failed:', e);
    return fail(500, SERVER_ERROR);
  }
}
