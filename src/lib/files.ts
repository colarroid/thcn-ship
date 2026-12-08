import 'server-only';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join, normalize, sep } from 'node:path';
import { v2 as cloudinary } from 'cloudinary';
import { cloudinaryConfig, sessionSecret, hasCloudinary } from '@/lib/config';
import { FILE_TYPES, findField } from '@/lib/form/rules';
import type { StoredFile } from '@/lib/store';
import { DATA_DIR } from '@/lib/store/local';

/* How documents are stored.
   Production: Cloudinary, uploaded straight from the applicant's browser with a signature from
   this server, as "authenticated" assets: they can't be opened by a public link. Admins open them
   through /administrator/files/…, which checks the admin is signed in and streams the file.
   Local test mode: .data/uploads on this computer. */

const UPLOAD_DIR = join(DATA_DIR, 'uploads');
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export class UploadError extends Error {}

/* ---------- upload sessions: a random folder per application attempt, signed by the server ---------- */
const hmac = (text: string) => createHmac('sha256', sessionSecret()).update(text).digest('base64url');
function safeEqual(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function newUploadSession() {
  const ts = Date.now().toString(36);
  const rand = randomBytes(12).toString('hex');
  return `${ts}.${rand}.${hmac(`upload:${ts}.${rand}`)}`;
}
/* The folder name for a valid session, or null. */
export function uploadSessionFolder(token: unknown): string | null {
  if (typeof token !== 'string') return null;
  const [ts, rand, sig] = token.split('.');
  if (!ts || !rand || !sig || !/^[a-f0-9]{24}$/.test(rand)) return null;
  if (!safeEqual(sig, hmac(`upload:${ts}.${rand}`))) return null;
  const age = Date.now() - parseInt(ts, 36);
  if (!(age >= 0 && age < SESSION_TTL_MS)) return null;
  return rand;
}

/* ---------- the rules for each upload field ---------- */
function fileRule(fieldId: string) {
  const f = findField(fieldId);
  if (!f || f.type !== 'file' || !f.validation?.accept) throw new UploadError('Unknown document.');
  return { accept: f.validation.accept, maxBytes: (f.validation.maxMB || 10) * 1024 * 1024, maxMB: f.validation.maxMB || 10 };
}
/* jpg | png | pdf from the file name and type, if the field accepts it. */
function formatFor(fieldId: string, name: string, mime: string) {
  const { accept } = fileRule(fieldId);
  const ext = (name.split('.').pop() || '').toLowerCase();
  for (const t of accept) {
    const def = FILE_TYPES[t];
    if (def.exts.includes(ext) && (!mime || def.mimes.includes(mime))) return t;
  }
  throw new UploadError(`That file type isn’t accepted. Please upload a ${accept.map((a) => FILE_TYPES[a].label).join(', ')} file.`);
}
function checkSize(fieldId: string, bytes: number) {
  const { maxBytes, maxMB } = fileRule(fieldId);
  if (!(bytes > 0)) throw new UploadError('That file is empty. Please choose another one.');
  if (bytes > maxBytes) throw new UploadError(`That file is over the ${maxMB}MB limit. Please choose a smaller file.`);
}
/* The first bytes of each format, so a renamed file can't pass as a document. */
function looksLike(format: string, head: Buffer) {
  if (format === 'pdf') return head.subarray(0, 5).toString('latin1') === '%PDF-';
  if (format === 'png') return head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (format === 'jpg') return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  return false;
}
const MIME: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf' };

/* ---------- Cloudinary ---------- */
function cld() {
  const c = cloudinaryConfig();
  cloudinary.config({ cloud_name: c.cloudName, api_key: c.apiKey, api_secret: c.apiSecret, secure: true });
  return { c, cloudinary };
}
/* PDFs are stored as raw files (Cloudinary restricts PDF delivery for image assets). */
const resourceTypeFor = (format: string) => (format === 'pdf' ? 'raw' : 'image');
const publicIdFor = (folder: string, session: string, fieldId: string, format: string) =>
  `${folder}/${session}/${fieldId}${format === 'pdf' ? '.pdf' : ''}`;

function deliveryUrl(file: StoredFile) {
  const { cloudinary: c } = cld();
  /* PDFs (raw files) go through Cloudinary's private download link: accounts block PDF delivery on the
     normal address by default, and this link is signed, made on the server and expires in 5 minutes. */
  if (file.resourceType === 'raw') {
    return c.utils.private_download_url(file.publicId as string, '', {
      resource_type: 'raw',
      type: 'authenticated',
      expires_at: Math.floor(Date.now() / 1000) + 300,
    });
  }
  return c.url(file.publicId as string, {
    resource_type: file.resourceType,
    type: 'authenticated',
    sign_url: true,
    secure: true,
    ...(file.resourceType === 'image' ? { format: file.format } : {}),
  });
}

/* ---------- signing an upload ---------- */
export type SignedUpload =
  | { mode: 'cloudinary'; uploadUrl: string; apiKey: string; params: Record<string, string | number>; signature: string }
  | { mode: 'local'; token: string };

export function signUpload(sessionToken: unknown, fieldId: string, name: string, size: number, mime: string): SignedUpload {
  const session = uploadSessionFolder(sessionToken);
  if (!session) throw new UploadError('Your upload session has expired. Please reload the page and try again.');
  const format = formatFor(fieldId, String(name || ''), String(mime || ''));
  checkSize(fieldId, Number(size));

  if (!hasCloudinary()) return { mode: 'local', token: hmac(`local:${session}:${fieldId}`) };

  const { c, cloudinary: api } = cld();
  const resourceType = resourceTypeFor(format);
  const params: Record<string, string | number> = {
    timestamp: Math.floor(Date.now() / 1000),
    public_id: publicIdFor(c.folder, session, fieldId, format),
    type: 'authenticated',
    overwrite: 'true',
    tags: 'thnc-scholarship',
  };
  if (resourceType === 'image') params.allowed_formats = format === 'png' ? 'png' : 'jpg,jpeg';
  return {
    mode: 'cloudinary',
    uploadUrl: `https://api.cloudinary.com/v1_1/${c.cloudName}/${resourceType}/upload`,
    apiKey: c.apiKey,
    params,
    signature: api.utils.api_sign_request(params, c.apiSecret),
  };
}

/* ---------- local test mode: receiving a file ---------- */
export async function saveLocalUpload(sessionToken: unknown, fieldId: string, token: unknown, file: File): Promise<StoredFile> {
  if (hasCloudinary()) throw new UploadError('Uploads go to Cloudinary.');
  const session = uploadSessionFolder(sessionToken);
  if (!session || typeof token !== 'string' || !safeEqual(token, hmac(`local:${session}:${fieldId}`))) throw new UploadError('This upload wasn’t authorised.');
  const format = formatFor(fieldId, file.name, file.type);
  checkSize(fieldId, file.size);
  const buf = Buffer.from(await file.arrayBuffer());
  if (!looksLike(format, buf)) throw new UploadError('That file doesn’t look like a real ' + FILE_TYPES[format].label + ' file. Please choose another one.');
  const rel = `${session}/${fieldId}.${format}`;
  await mkdir(join(UPLOAD_DIR, session), { recursive: true });
  await writeFile(join(UPLOAD_DIR, rel), buf);
  return { provider: 'local', name: file.name.slice(0, 200), bytes: buf.length, format, mime: MIME[format], path: rel };
}

/* ---------- at submission: confirm each file really is where the browser says, and is allowed ---------- */
export async function verifyUploads(
  files: Record<string, unknown>,
  sessions: Record<string, unknown>,
): Promise<Record<string, StoredFile>> {
  const out: Record<string, StoredFile> = {};
  for (const [fieldId, raw] of Object.entries(files || {})) {
    const meta = (raw || {}) as Record<string, unknown>;
    const session = uploadSessionFolder(sessions?.[fieldId]);
    if (!session) throw new UploadError('Your upload session has expired. Please reload the page and upload your documents again.');
    fileRule(fieldId);
    const name = String(meta.name || 'document').slice(0, 200);

    if (hasCloudinary()) {
      const { c } = cld();
      const publicId = String(meta.publicId || '');
      /* PDFs are raw files, which Cloudinary returns without a format: the name's ending says it */
      let format = String(meta.format || '').toLowerCase();
      if (format === 'jpeg') format = 'jpg';
      if (!format && /\.pdf$/i.test(publicId)) format = 'pdf';
      if (!['jpg', 'png', 'pdf'].includes(format)) throw new UploadError('A document couldn’t be checked. Please upload it again.');
      const expected = publicIdFor(c.folder, session, fieldId, format);
      /* Cloudinary keeps the case of the applicant's file ending: ID.PDF is stored as file_id.PDF */
      const sameFile = publicId === expected
        || (format === 'pdf' && publicId.slice(0, -4) === expected.slice(0, -4) && publicId.slice(-4).toLowerCase() === '.pdf');
      if (!sameFile) throw new UploadError('A document couldn’t be checked. Please upload it again.');
      const file: StoredFile = { provider: 'cloudinary', name, bytes: 0, format, mime: MIME[format], publicId, resourceType: resourceTypeFor(format) };
      /* Read the first bytes back from Cloudinary: proves the file exists and is the right kind. */
      const res = await fetch(deliveryUrl(file), { headers: { Range: 'bytes=0-15' }, cache: 'no-store' });
      if (!res.ok) throw new UploadError(`We couldn’t find your “${name}”. Please upload it again.`);
      const head = Buffer.from(await res.arrayBuffer());
      const total = Number((res.headers.get('content-range') || '').split('/')[1] || res.headers.get('content-length') || 0);
      if (!looksLike(format, head)) throw new UploadError(`“${name}” doesn’t look like a real ${FILE_TYPES[format].label} file. Please choose another one.`);
      checkSize(fieldId, total || Number(meta.bytes) || 1);
      file.bytes = total || Number(meta.bytes) || 0;
      out[fieldId] = file;
    } else {
      const rel = String(meta.path || '');
      const format = String(meta.format || '');
      if (rel !== `${session}/${fieldId}.${format}`) throw new UploadError('A document couldn’t be checked. Please upload it again.');
      const st = await stat(join(UPLOAD_DIR, rel)).catch(() => null);
      if (!st) throw new UploadError(`We couldn’t find your “${name}”. Please upload it again.`);
      out[fieldId] = { provider: 'local', name, bytes: st.size, format, mime: MIME[format], path: rel };
    }
  }
  return out;
}

/* ---------- opening a document (admin only: callers must check the session first) ---------- */
export async function openStoredFile(file: StoredFile): Promise<{ body: BodyInit; type: string; length?: number }> {
  if (file.provider === 'local') {
    const full = normalize(join(UPLOAD_DIR, file.path || ''));
    if (!full.startsWith(normalize(UPLOAD_DIR) + sep)) throw new Error('Bad path.');
    const buf = await readFile(full);
    return { body: new Uint8Array(buf), type: file.mime, length: buf.length };
  }
  const res = await fetch(deliveryUrl(file), { cache: 'no-store' });
  if (!res.ok || !res.body) throw new Error(`Cloudinary returned ${res.status}.`);
  return { body: res.body, type: file.mime, length: Number(res.headers.get('content-length')) || undefined };
}
