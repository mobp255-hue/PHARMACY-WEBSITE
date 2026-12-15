# Mudamburi Pharmacy — Cloudflare Edition

A premium, responsive React website for Mudamburi Pharmacy, built to run entirely on Cloudflare.

## Stack

- **React + Vite** for the customer-facing experience.
- **Cloudflare Workers** for the API and site delivery.
- **D1** for minimal customer profiles, news, announcements, opening hours and chat transcripts.
- **R2** for administrator-uploaded images, videos and audio.
- **Durable Objects** for real-time pharmacist/customer chat.
- **Workers AI** for a medicine-information assistant.
- **Google OpenID Connect** with `openid profile` only. The site does not request or store Google email addresses.

There is no Supabase dependency.

## What is implemented

- Premium responsive landing page with a 3D medicine-inspired hero, scroll reveal effects, reduced-motion support and mobile layout.
- Public opening-hours panel. Hours remain labelled unconfirmed until the administrator publishes a schedule.
- Public news and announcement feed with image, video and audio playback.
- Google sign-in/sign-up. The application stores the Google subject identifier, profile name and age; it does not request email, phone number or date of birth.
- Personalised customer-to-pharmacy live chat with D1-persisted messages and Durable Object WebSocket delivery.
- Pharmacy AI information assistant running through the Cloudflare Workers AI binding.
- Single-administrator bootstrap. D1's singleton administrator table prevents a second admin account.
- Admin dashboard for editing opening hours, publishing news/announcements, uploading media and replying to customer chats.

## Local development

Prerequisites: Node.js 22+, npm and a Cloudflare account.

```bash
npm install
cp .dev.vars.example .dev.vars
npm run dev
```

Fill the values in `.dev.vars` before testing OAuth, the AI assistant or admin setup. Keep that file private; it is ignored by Git.

## One-time Cloudflare setup

Run the following from the repository root after signing in:

```bash
npx wrangler login
npx wrangler d1 create mudamburi-pharmacy
npx wrangler r2 bucket create mudamburi-pharmacy-media
```

Copy the D1 database ID returned by Wrangler into `wrangler.jsonc`, replacing `REPLACE_WITH_D1_DATABASE_ID`.

Apply the D1 schema:

```bash
npx wrangler d1 migrations apply mudamburi-pharmacy --remote
```

Add the application secrets (Wrangler prompts for each value):

```bash
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put SESSION_SECRET
npx wrangler secret put ADMIN_SETUP_TOKEN
```

Use a long random value for `SESSION_SECRET` and a different, one-time random value for `ADMIN_SETUP_TOKEN`. Never place secrets in `wrangler.jsonc`, frontend code, or Git.

### Google sign-in configuration

Create a Google OAuth 2.0 **Web application** client. Add these authorised redirect URIs:

- `https://YOUR-WORKER-DOMAIN/api/auth/google/callback`
- `https://mudamburipharmacy.co.zw/api/auth/google/callback` (when the custom domain is attached)

The application requests only `openid profile`. The email scope is intentionally omitted. The callback verifies the ID token signature, issuer, audience and nonce before creating a user record.

### Claim the one administrator account

1. Deploy the site and sign in using the Google account that should own the pharmacy website.
2. Complete the name and age profile.
3. Open **Staff access** in the footer (or visit `/?adminSetup=1`).
4. Enter the one-time `ADMIN_SETUP_TOKEN` configured in Cloudflare.
5. After the account is claimed, remove the `ADMIN_SETUP_TOKEN` secret from the Worker settings. The administrator identity remains locked in D1.

Only the first successful claim is accepted. The admin identity cannot be changed through the public website. A deliberate owner-operated D1 recovery procedure is required to transfer it.

## Deploy to Cloudflare

Build and deploy manually:

```bash
npm run build
npx wrangler deploy
```

The repository includes a GitHub Actions workflow that builds and deploys on pushes to `main`. Add these **GitHub repository Actions secrets** before enabling automatic deployment:

- `CLOUDFLARE_API_TOKEN` — token with Workers Scripts, D1 and R2 permissions needed for deployment.
- `CLOUDFLARE_ACCOUNT_ID` — your Cloudflare account ID.

Create the D1 database, R2 bucket, OAuth client and Worker secrets once before the first production deployment. The workflow deploys the Worker and static React assets; it does not create a Cloudflare account or OAuth credentials.

## Custom domain

Add `mudamburipharmacy.co.zw` as a zone in Cloudflare, then follow Cloudflare's nameserver instructions at the domain registrar. After the zone is active, add the custom domain to the `mudamburi-pharmacy` Worker. Keep DNS, Worker hosting, D1, R2 and AI on Cloudflare.

## Privacy and clinical safety

- Account profile fields are limited to **name and age**. Google email is not requested or stored.
- Live-chat messages are stored in D1 so a customer and the administrator can continue a conversation. Customers should not send national ID numbers, payment details or unrelated sensitive identifiers.
- Do not put patient records, prescriptions, passwords or secrets into public announcements.
- The AI assistant provides general educational medicine information. It does not diagnose, prescribe or replace a pharmacist or clinician. Possible overdose, severe allergic reaction, breathing difficulty or another emergency must be handled through urgent medical care, not this website.
- Before public launch, the pharmacy owner must verify the real opening hours, Google OAuth consent configuration, privacy notice, applicable Zimbabwean data-protection obligations and that the person responding to clinical consultations is appropriately qualified.

## Useful commands

```bash
npm run typecheck
npm run build
npx wrangler d1 migrations list mudamburi-pharmacy --remote
npx wrangler deploy
```
