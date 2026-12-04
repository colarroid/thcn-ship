import 'server-only';

/* Small helpers for the public JSON endpoints. Messages are written for applicants. */
export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
export const fail = (status: number, message: string, extra: Record<string, unknown> = {}) => json({ message, ...extra }, status);

export async function readJson(req: Request, maxBytes = 200_000): Promise<Record<string, unknown> | null> {
  const len = Number(req.headers.get('content-length') || 0);
  if (len > maxBytes) return null;
  try {
    const text = await req.text();
    if (text.length > maxBytes) return null;
    const v = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

export const TOO_MANY = 'Too many attempts from your connection. Please wait a few minutes and try again.';
export const SERVER_ERROR = 'Something went wrong on our side. Please try again in a few minutes. If it keeps happening, contact info@thehopenation.church.';
