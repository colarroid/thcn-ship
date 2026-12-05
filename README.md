# The Hope Nation Church Scholarship 2026/2027

The scholarship page, the application form and the admin dashboard, as one Next.js app for its own subdomain (for example `scholarship.thehopenation.church`).

| Address | What it is |
| --- | --- |
| `/` | The scholarship page. Header and footer links go to the main website. |
| `/apply` | The application form. |
| `/administrator` | The admin dashboard (sign-in needed): overview, applicants, details, documents, Excel export. |

## How it works

- **Applications** are saved in Supabase (`supabase/migrations/0001_scholarship.sql`). Every check the form does is done again on the server, from the same field list (`site/vendor/form-fields.js`).
- **Documents** go straight from the applicant's browser to Cloudinary, signed by this server, as private (`authenticated`) files. Nobody can open them with a link. Admins open and download them through `/administrator/files/…`, which checks the sign-in. On submit, the server checks each file really is there, is the right type and under the limit.
- **Limits:** 10 MB per document, 5 MB for the passport photograph. They are set in `site/vendor/form-fields.js` (`DOC_10MB`, and `maxMB` on the photo).
- **Duplicates:** one application per email, phone number, matric number and JAMB number.
- **Statuses:** New → In review → Next phase → Awarded (with the category), or Declined. Every change and note is kept in the applicant's activity list.
- **Confirmation email:** sent with Mailgun if `MAILGUN_API_KEY` and `MAILGUN_DOMAIN` are set.

## Set up

1. **Supabase.** Create a project and run `supabase/migrations/0001_scholarship.sql` in the SQL editor. Copy the project URL and the `service_role` key (Settings → API). The tables have row-level security on and no policies, so only this server can read them.
2. **Cloudinary.** Create an account and copy the `CLOUDINARY_URL` from the dashboard (or the cloud name, API key and API secret). Nothing else to set up: uploads are signed per file, and PDFs are read through Cloudinary's private download link, so the account's "PDF and ZIP delivery" setting can stay off.
3. **Mailgun** (optional). Add and verify the sending domain, then create a sending API key. Set `MAILGUN_REGION=eu` if the domain is in Mailgun's EU region.
4. **Environment variables.** Copy `.env.example` to `.env.local` and fill it in. Set the same values in Vercel.
5. **The first admin.**
   ```
   npm run admin:create -- you@thehopenation.church "Your Name"
   ```
   It asks for a password (10 characters or more). Run it again with the same email to reset a password. It writes to Supabase when `.env.local` has the keys.

## Deploy (Vercel)

1. Import the repository in Vercel (framework: Next.js; the defaults are right).
2. Add the environment variables from `.env.example`. **`SESSION_SECRET` is required**: without it (32+ random characters) admins can't sign in. Make one with `node -e "console.log(require('crypto').randomBytes(36).toString('base64url'))"`.
3. Settings → Domains: add the subdomain, then add the CNAME record it shows at the DNS provider for `thehopenation.church`.
4. Before applications open, make sure `APPLICATIONS_FORCE_STATE` is empty so the page follows the dates.

**Fonts:** the page uses the main site's Schabo and Reckless Neue fonts from `https://thehopenation.church/...`. Browsers only load fonts from another domain if that site allows it, so the main website needs this header on its font files:

```
Access-Control-Allow-Origin: https://scholarship.thehopenation.church
```

Without it, the page falls back to Anton and Fraunces, which look close.

## Work on it locally

```
npm install
npm run dev
```

Open http://localhost:3000. With no Supabase or Cloudinary keys, the app runs in **local test mode**: applications go in `.data/db.json` and documents in `.data/uploads/`. Create a test admin with `npm run admin:create`. Local test mode never runs on Vercel.

Set `APPLICATIONS_FORCE_STATE=open` in `.env.local` to try the form before the opening date.

The public pages are built from `site/` into `public/site/` by `scripts/build-site.mjs`, which runs before `dev` and `build`. Edit the files in `site/`, not `public/site/`.

Other commands: `npm run typecheck`, `npm run lint`, `npm run build`.
