import { applicationWindow } from '@/lib/config';

/* The public pages load this before their own scripts, so the page, the form and the server
   share one application window (APPLICATIONS_OPEN_AT / _CLOSE_AT / _FORCE_STATE). */
export const dynamic = 'force-dynamic';

export function GET() {
  const w = applicationWindow();
  const body = `window.THNC_CONFIG=${JSON.stringify({ opensAt: w.opensAt, closesAt: w.closesAt, forceState: w.forceState })};`;
  return new Response(body, {
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'public, max-age=60, s-maxage=60',
    },
  });
}
