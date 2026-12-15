# Mudamburi Pharmacy — Cloudflare Edition

A premium, responsive React website for Mudamburi Pharmacy, designed to run on Cloudflare's application platform.

## Technology

- **React + Vite** for the website and premium responsive user experience.
- **Cloudflare Workers** for the website API and application runtime.
- **Cloudflare D1** for customer profiles, news, announcements, opening hours and chat transcripts.
- **ImageKit** for uploaded photographs, videos and audio, with server-generated upload signatures and Cloudflare Worker authorization.
- **Cloudflare Durable Objects** for real-time pharmacist/customer chat.
- **Cloudflare Workers AI** for the medicine information assistant.
- **Google OpenID Connect** with the `openid profile` scopes only. Google email is not requested or stored.

There is no Supabase dependency. The current Cloudflare Vite plugin uses `cloudflare.config.ts` and the Cloudflare CLI (`cf`); `wrangler.jsonc` is intentionally not used.

## Website features

- Premium forest-green, cream and gold visual design.
- Animated 3D medicine-inspired hero, scroll-reveal effects, responsive mobile navigation and reduced-motion support.
- Public pharmacy news and announcements, including administrator-uploaded photos, videos and audio.
- Public opening-hours section. The schedule is explicitly marked unconfirmed until the administrator publishes all seven days.
- Google sign-in and sign-up.
- Customer profile asks for **name and age only**. The app does not request or store a Google email address, phone number or date of birth.
- Private customer-to-pharmacy live chat with Durable Object WebSocket delivery and D1-persisted conversation history.
- A pharmacy information AI assistant for general medicine and pharmaceutical questions.
- One administrator account, enforced by a singleton D1 table. Only that account can publish, upload media, edit opening hours and reply to customer chats.

## Local development

Requirements: Node.js **22.18 or later**, npm and a Cloudflare account.

```bash
npm install
cp .dev.vars.example .dev.vars
```

Fill in the Google OAuth, local session and `IMAGEKIT_PRIVATE_KEY` values in `.dev.vars`. The ImageKit URL endpoint and public key are configured in `cloudflare.config.ts`. Do not commit `.dev.vars`.

Start the React + Worker development server:

```bash
npm run dev
```

The Workers AI binding uses Cloudflare's remote inference service during development. AI usage may be billable under your Cloudflare plan.

## First Cloudflare deployment

1. Sign in to Cloudflare from the project directory:

```bash
npx cf auth login
```

2. Deploy the Worker and React static assets:

```bash
npm run deploy
```

The D1 database is declared in `cloudflare.config.ts`. Media uploads are stored in ImageKit; no Cloudflare R2 bucket or R2 billing is required. The ImageKit private key is supplied as a Worker secret. The Durable Object namespace for `ChatRoom` is declared with SQLite storage.

3. Find the new D1 database UUID:

```bash
npx cf d1 list --name mudamburi-pharmacy
```

4. Apply the schema and initial tables to that D1 database. Replace `<D1_DATABASE_UUID>` with the UUID from the previous command:

```bash
npx cf d1 migrations apply <D1_DATABASE_UUID> --dir ./migrations
```

Do this before testing sign-in, the admin console, opening hours, news or live chat. Future SQL changes should be added as new numbered files in `migrations/` and applied to the same database.

## Configure application secrets

Before the first deployment, add these four values as **GitHub Actions repository secrets** at [Settings → Secrets and variables → Actions](https://github.com/mobp255-hue/PHARMACY-WEBSITE/settings/secrets/actions):

- `GOOGLE_CLIENT_ID` — OAuth 2.0 Client ID for the Google Web application.
- `GOOGLE_CLIENT_SECRET` — matching Google OAuth client secret.
- `SESSION_SECRET` — a long random value, for example generated with `openssl rand -base64 48`.
- `ADMIN_SETUP_TOKEN` — a separate long, private value that you will enter once when claiming the sole administrator account. Keep a copy in a password manager.
- `IMAGEKIT_PRIVATE_KEY` — the private API key from ImageKit Developer options → API keys. Never place it in frontend code or commit it to GitHub.

The deployment workflow checks that all five application secrets exist, writes them to a temporary, permission-restricted JSON file during the GitHub Actions run, and passes that file to `cf deploy --secrets-file`. The temporary file is removed automatically after deployment. Secret values are not committed to Git or printed in the workflow logs.

Keep the Cloudflare deployment credentials (`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`) in the same GitHub Actions secrets page. Do not put any of these values in source code, `.dev.vars.example`, or public website settings.

## Google sign-in

Create a Google OAuth 2.0 **Web application** client. Add the following authorised redirect URI for the deployed host:

```
https://YOUR-WORKER-DOMAIN/api/auth/google/callback
```

After the custom domain is attached, also add:

```
https://mudamburipharmacy.co.zw/api/auth/google/callback
```

The app requests `openid profile` only. It does not request the `email` or `phone` scope. It stores the stable Google subject identifier internally for sign-in, together with the user's profile name and age.

## Claim the single administrator account

1. Deploy the website, apply the D1 migration and configure the Worker secrets.
2. Sign in with the Google account that should own the pharmacy website.
3. Complete the name and age profile.
4. Open **Staff access** in the footer (or visit `/?adminSetup=1`).
5. Enter the `ADMIN_SETUP_TOKEN` you configured in Cloudflare.

The first valid claim becomes the sole administrator. The database enforces one administrator row, so another customer cannot claim a second admin account. Keep the setup token private; after the account is claimed, rotate it to a new random value.

## Automatic GitHub deployment

The repository includes a GitHub Actions workflow that runs the TypeScript check and production build on pushes to `main`. To enable automatic deployment, add these GitHub repository Actions secrets:

- `CLOUDFLARE_API_TOKEN` — a current Cloudflare **User API Token** (typically begins `cfut_`) or **Account API Token** (begins `cfat_`). The global API key is not supported by the Cloudflare `cf` CLI. The token must be active and scoped to the same account. Grant Account Settings:Read, Workers Scripts:Admin (or the required Worker deployment permissions), D1:Edit, Workers AI:Edit as needed for the bindings. If attaching domain routes, also grant Workers Routes:Edit for the relevant zone. Exact permission labels can vary between user-token and account-token screens.
- `CLOUDFLARE_ACCOUNT_ID` — the ID of the same Cloudflare account selected in the token's scope.

The workflow verifies the token type and active status, then checks access to the configured account before running `cf deploy`. It does not print the token. **Do not apply Client IP Address Filtering to the deployment token unless you can reliably allow GitHub's hosted runner egress addresses**; those addresses are not fixed, and Cloudflare will reject deployment requests when the runner IP is outside the token's allow-list. The token verification endpoint does not apply IP filtering, so a token can verify as active while other API requests are blocked. When either deployment secret is absent, CI still checks and builds the site but skips deployment. GitHub Actions secrets are the secure deployment handoff: the workflow writes them to a temporary, permission-restricted file and Cloudflare installs them as Worker secrets. Never put secret values in source files or frontend code.

## Custom domain

Add `mudamburipharmacy.co.zw` to your Cloudflare account as a zone. Once the zone is active, attach it to the `mudamburi-pharmacy` Worker using the Worker Custom Domains settings. If the domain is currently registered through another registrar, update its nameservers to the values Cloudflare provides. The custom domain must be active before using it as the Google OAuth redirect URI.

## Privacy and clinical safety

- Account profile data is limited to **name and age**. Google email is not requested or stored.
- Live-chat messages are stored in D1 so customers and the administrator can continue their conversations. The interface tells customers not to send national ID numbers, payment details or unrelated sensitive information.
- Do not publish patient information, prescriptions or personal health records in public announcements.
- The AI assistant provides general educational medicine information. It does not diagnose, prescribe, calculate personalised prescription doses or replace a pharmacist or clinician. Suspected overdose, severe allergic reaction, breathing difficulty or another emergency requires urgent medical care.
- Before public launch, the pharmacy owner must verify the actual opening hours, the administrator's professional qualifications for clinical consultations, the Google OAuth configuration, the site's privacy notice and applicable Zimbabwean privacy/data-protection obligations.

## Useful commands

```bash
npm run typecheck
npm run build
npm run dev
npm run deploy
npx cf d1 list --name mudamburi-pharmacy
```
