import type { Metadata } from 'next';
import { Anton, Inter, Manrope } from 'next/font/google';
import './globals.css';

/* Used by the admin dashboard only: the public pages are static files with their own styles.
   Anton stands in for the site's Schabo display face. */
const inter = Inter({ subsets: ['latin'], variable: '--f-body' });
const manrope = Manrope({ subsets: ['latin'], variable: '--f-ui' });
const anton = Anton({ subsets: ['latin'], weight: '400', variable: '--f-display' });

export const metadata: Metadata = {
  title: { default: 'Scholarship admin – The Hope Nation Church', template: '%s – Scholarship admin' },
  robots: { index: false, follow: false },
  icons: { icon: { url: '/assets/favicon.png', type: 'image/png' }, apple: '/assets/favicon.png' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${manrope.variable} ${anton.variable}`}>
      <body>{children}</body>
    </html>
  );
}
