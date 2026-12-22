# trail-life-leaders-signup

Leaders-only Thursday meeting sign-up web app built with Cloudflare Pages, Pages Functions, D1, and Cloudflare Access (one-time PIN).

Leaders sign in with their email via Cloudflare Access and can claim or release their own teaching/support slots. Optionally, claims can call a webhook so an external automation can update your troop calendar or planning sheet.

## Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Create a Cloudflare D1 database:**
   ```bash
   npx wrangler d1 create troop-leaders
   ```
3. **Configure Wrangler:**
   Copy `wrangler.example.toml` to `wrangler.toml` (gitignored) and fill in your D1 `database_id`, `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, and optional `ROUTINE_WEBHOOK_URL`.
   Copy `.env.example` to `.env` for local scripts if needed.
4. **Apply schema & migrations:**
   ```bash
   npx wrangler d1 execute troop-leaders --remote --file=schema.sql
   npx wrangler d1 execute troop-leaders --remote --file=migrations/002-connect-links.sql
   npx wrangler d1 execute troop-leaders --remote --file=migrations/003-events.sql
   npx wrangler d1 execute troop-leaders --remote --file=migrations/004-htt-nights.sql
   npx wrangler d1 execute troop-leaders --remote --file=migrations/005-no-meeting-title.sql
   ```
5. **Protect the Pages app with Cloudflare Access:**
   Create a Cloudflare Access application for your `*.pages.dev` (or custom) domain, restrict it to your troop leaders' email addresses, and copy the Application Audience (`AUD`) tag into `ACCESS_AUD`.
   `functions/_middleware.js` fails closed (HTTP 403) until `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` are set.
6. **Optional webhook secret:**
   ```bash
   npx wrangler pages secret put ROUTINE_WEBHOOK_SECRET
   ```
7. **Deploy:**
   ```bash
   npx wrangler pages deploy public
   ```

## Notes
- No troop roster, leader emails, or copyrighted curriculum document IDs are included in this public variant.
- `lib/curriculum-docs.js` ships with an empty `DOCS` map; troops can optionally populate their own links locally.

## License
Licensed under the [MIT License](LICENSE).
