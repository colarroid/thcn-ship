import type { Metadata } from 'next';
import { Inter, Manrope } from 'next/font/google';
import localFont from 'next/font/local';
import './globals.css';

/* Used by the admin dashboard only: the public pages are static files with their own styles.
   Schabo is the church's display face, the same files the public pages use (public/fonts). */
const inter = Inter({ subsets: ['latin'], variable: '--f-body' });
const manrope = Manrope({ subsets: ['latin'], variable: '--f-ui' });
const schabo = localFont({
  src: [{ path: '../../public/fonts/Schabo.woff2', weight: '400' }],
  variable: '--f-display',
  fallback: ['Impact', 'sans-serif'],
});

export const metadata: Metadata = {
  title: { default: 'Scholarship admin – The Hope Nation Church', template: '%s – Scholarship admin' },
  robots: { index: false, follow: false },
  icons: { icon: { url: '/assets/favicon.png', type: 'image/png' }, apple: '/assets/favicon.png' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${manrope.variable} ${schabo.variable}`}>
      <body>{children}</body>
    </html>
  );
}
