/* Builds public/assets/email-header.png: the white logo and "SCHOLARSHIP 2026/2027" on the black header colour,
   as one image. Email apps in dark mode recolour backgrounds and text but not images, so the white logo
   stays visible wherever the email is read. Drawn at 2x for sharp phone screens (shown at 560 x 130).
   Run: node scripts/make-email-header.mjs */
import sharp from 'sharp';

const S = 2, W = 560 * S, H = 130 * S, PAD = 28 * S;
const logo = await sharp('public/assets/HH-logo-white.png').resize(132 * S, 60 * S).toBuffer();
const label = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <text x="${PAD}" y="${108 * S}" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="${11 * S}"
    letter-spacing="${1.5 * S}" fill="#c6c6c6">SCHOLARSHIP 2026/2027</text>
</svg>`);

await sharp({ create: { width: W, height: H, channels: 3, background: '#0f0f0f' } })
  .composite([{ input: logo, left: PAD, top: 22 * S }, { input: label, left: 0, top: 0 }])
  .png({ compressionLevel: 9, palette: true })
  .toFile('public/assets/email-header.png');
console.log('public/assets/email-header.png');
