import { currentAdmin } from '@/lib/auth';
import { openStoredFile } from '@/lib/files';
import { findField } from '@/lib/form/rules';
import { store } from '@/lib/store';

/* An applicant's document, for signed-in admins only. ?download=1 saves it instead of opening it.
   The file comes through this server, so Cloudinary's address for it never reaches the browser. */
export async function GET(req: Request, { params }: { params: Promise<{ ref: string; field: string }> }) {
  if (!(await currentAdmin())) return new Response('Sign in to view documents.', { status: 401 });
  const { ref, field } = await params;
  if (!/^THNC-\d{4,}$/.test(ref) || !/^file_[a-z_]+$/.test(field)) return new Response('Not found.', { status: 404 });

  const found = await store().getApplication(ref);
  const file = found?.app.files[field];
  if (!file) return new Response('Not found.', { status: 404 });

  try {
    const { body, type, length } = await openStoredFile(file);
    const download = new URL(req.url).searchParams.get('download') === '1';
    const label = (findField(field)?.label || field).replace(/\s*\(.*?\)\s*/g, ' ').replace(/[^\w .,&-]+/g, '').trim().slice(0, 60);
    const person = (found!.app.fullName || '').replace(/[^\w .-]+/g, '').trim().slice(0, 40);
    const filename = `${ref} ${person} - ${label}.${file.format}`.replace(/\s+/g, ' ');
    const headers = new Headers({
      'Content-Type': type,
      'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${filename.replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    if (length) headers.set('Content-Length', String(length));
    return new Response(body, { headers });
  } catch (e) {
    console.error('Opening a document failed:', e);
    return new Response('This document couldn’t be loaded. Please try again.', { status: 502 });
  }
}
