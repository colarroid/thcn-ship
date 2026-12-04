/* Builds the public pages from site/ (runs before `next dev` and `next build`):

     public/site/index.html          the scholarship page      → served at /
     public/site/apply.html          the application form      → served at /apply
     src/lib/form/fields.generated.json
                                     every form field, read from site/vendor/form-fields.js,
                                     so the server checks answers against the same rules as the form

   The pages use the site's own header and footer (site/header.html, site/footer.html), whose
   links go to thehopenation.church. Window dates and the test override come from
   /site-config.js (src/app/site-config.js/route.ts), not from these files. */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = join(ROOT, 'site');
const read = (name) => readFileSync(join(SITE, name), 'utf8');
const write = (path, text) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text, 'utf8'); };

const PAGE_URL = '/';
const APPLY_URL = '/apply';
const PHOTO = '/assets/community-photo.jpg';

const fill = (text) => text
  .replaceAll('{{PAGE_URL}}', PAGE_URL)
  .replaceAll('{{APPLY_URL}}', APPLY_URL)
  .replaceAll('{{PHOTO}}', PHOTO);

const HEADER_JS = `
(function () {
  var h = document.getElementById('thnc-header');
  var t = h.querySelector('.thnc-header__toggle');
  t.addEventListener('click', function () {
    var open = h.classList.toggle('is-open');
    t.setAttribute('aria-expanded', String(open));
  });
  [].forEach.call(h.querySelectorAll('.has-sub > a'), function (a) {
    a.addEventListener('click', function (e) {
      e.preventDefault();
      var li = a.parentNode, open = li.classList.toggle('is-open');
      a.setAttribute('aria-expanded', String(open));
    });
  });
})();
`;

function page({ title, description, styles, body, scripts }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="icon" href="/assets/favicon.png" type="image/png">
<link rel="apple-touch-icon" href="/assets/favicon.png">
<meta name="description" content="${description}">
<!-- Vercel Web Analytics (no cookies). Only reports on Vercel once Analytics is switched on for the project. -->
<script>window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };</script>
<script defer src="/_vercel/insights/script.js"></script>
<link rel="icon" href="/assets/HH-logo-white.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<!-- Inter and Manrope are the site's own Google fonts. Anton and Fraunces only stand in for Schabo and
     Reckless Neue when the main site's font files can't be loaded (see README: fonts). -->
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton&family=Fraunces:opsz,wght@9..144,600&family=Inter:wght@400;500;600;700&family=Manrope:wght@400;500;600;700;800&display=swap">
<style>
${read('chrome.css')}
</style>
<style>
${styles}
</style>
</head>
<body>
${read('header.html')}
<main id="main">
${body}
</main>
${read('footer.html')}
<script>${HEADER_JS}</script>
<script src="/site-config.js"></script>
<script>
${scripts}
</script>
</body>
</html>
`;
}

const css = read('scholarship.css');

write(join(ROOT, 'public/site/index.html'), page({
  title: 'The Hope Nation Church Scholarship 2026/2027 – The Hope Nation Church',
  description: 'A scholarship, discipleship and mentorship programme for University of Lagos students, from The Hope Nation Church. School fees, laptops, and internship &amp; mentorship.',
  styles: css,
  body: fill(read('content.html')),
  scripts: fill(read('scholarship.js')),
}));

write(join(ROOT, 'public/site/apply.html'), page({
  title: 'Apply – The Hope Nation Church Scholarship 2026/2027',
  description: 'Apply for The Hope Nation Church Scholarship 2026/2027. It takes about 15 minutes.',
  styles: css + '\n' + read('form.css'),
  body: fill(read('apply-content.html')),
  scripts: [read('form-bridge.js'), read('vendor/form-fields.js'), read('vendor/form.js')].map(fill).join('\n'),
}));

/* The field definitions, evaluated the way the browser does (they set window.HN_FORM). */
const sandbox = { window: {} };
vm.runInNewContext(read('vendor/form-fields.js'), sandbox);
const form = sandbox.window.HN_FORM;
if (!form || !Array.isArray(form.steps)) throw new Error('form-fields.js did not define window.HN_FORM.steps');
write(join(ROOT, 'src/lib/form/fields.generated.json'), JSON.stringify(form, null, 2) + '\n');

console.log(`site: built public/site/index.html, public/site/apply.html and fields.generated.json (${form.steps.length} steps)`);
