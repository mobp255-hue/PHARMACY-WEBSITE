# Mudamburi Pharmacy — Cloudflare Edition

A premium, responsive React website for Mudamburi Pharmacy, designed to run on Cloudflare's application platform.

## Technology

- **React + Vite** for the website and premium responsive user experience.
- **Cloudflare Workers** for the website API and application runtime.
- **Cloudflare D1** for customer profiles, news, announcements, opening hours and chat transcripts.
- **ImageKit** for uploaded photographs, videos and audio, with Worker-mediated uploads and short-lived signed playback links for private voice recordings.
- **Cloudflare Durable Objects** for real-time pharmacist/customer chat.
- **Cloudflare Workers AI** for the medicine information assistant.
- **Google OpenID Connect** requests `openid profile email`; the verified email is checked transiently to recognize the designated administrator and is not stored in the customer profile table.

There is no Supabase dependency. The current Cloudflare Vite plugin uses `cloudflare.config.ts` and the Cloudflare CLI (`cf`); `wrangler.jsonc` is intentionally not used.

## Website features

- Premium forest-green, cream and gold visual design.
- Animated 3D medicine-inspired hero, scroll-reveal effects, responsive mobile navigation and reduced-motion support.
- Public pharmacy news and announcements, including administrator-uploaded photos, videos and audio.
- Public opening-hours section. The schedule is explicitly marked unconfirmed until the administrator publishes all seven days.
- Google sign-in and sign-up.
- Customer profile asks for **name and age only**. Google email is requested during sign-in only so the Worker can recognize the designated administrator; it is not stored in the customer profile table.
- Private customer-to-pharmacy live chat with Durable Object WebSocket delivery and D1-persisted conversation history.
- A pharmacy information AI assistant for general medicine and pharmaceutical questions, with a per-IP rate limit and bounded request size.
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
- `IMAGEKIT_PRIVATE_KEY` — the private API key from ImageKit Developer options → API keys. Never place it in frontend code or commit it to GitHub.

The deployment workflow checks that all four application secrets exist, writes them to a temporary, permission-restricted JSON file during the GitHub Actions run, and passes that file to `cf deploy --secrets-file`. The temporary file is removed automatically after deployment. Secret values are not committed to Git or printed in the workflow logs.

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

The app requests `openid profile email`. The Worker checks the verified email transiently to identify `mudamburipharm23@gmail.com` as the administrator. The customer profile table stores the stable Google subject identifier, profile name and age; it does not store the email address.

## Administrator access

The verified Google account `mudamburipharm23@gmail.com` is recognized by the Worker as the designated administrator after Google sign-in. The administrator record is held in the singleton `admin_account` table, so only one account can be designated at a time. No setup-token page or `ADMIN_SETUP_TOKEN` secret is used by the current application. Keep access to the designated Google account secure.

## Automatic GitHub deployment

The repository includes a GitHub Actions workflow that runs the TypeScript check and production build on pushes to `main`. To enable automatic deployment, add these GitHub repository Actions secrets:

- `CLOUDFLARE_API_TOKEN` — a current Cloudflare **User API Token** (typically begins `cfut_`) or **Account API Token** (begins `cfat_`). The global API key is not supported by the Cloudflare `cf` CLI. The token must be active and scoped to the same account. Grant Account Settings:Read, Workers Scripts:Admin (or the required Worker deployment permissions), D1:Edit, Workers AI:Edit as needed for the bindings. If attaching domain routes, also grant Workers Routes:Edit for the relevant zone. Exact permission labels can vary between user-token and account-token screens.
- `CLOUDFLARE_ACCOUNT_ID` — the ID of the same Cloudflare account selected in the token's scope.

The workflow verifies the token type and active status, then checks access to the configured account before running `cf deploy`. It does not print the token. **Do not apply Client IP Address Filtering to the deployment token unless you can reliably allow GitHub's hosted runner egress addresses**; those addresses are not fixed, and Cloudflare will reject deployment requests when the runner IP is outside the token's allow-list. The token verification endpoint does not apply IP filtering, so a token can verify as active while other API requests are blocked. When either deployment secret is absent, CI still checks and builds the site but skips deployment. GitHub Actions secrets are the secure deployment handoff: the workflow writes them to a temporary, permission-restricted file and Cloudflare installs them as Worker secrets. Never put secret values in source files or frontend code.

## Cloudflare Workers Builds configuration

This repository's production Worker is **`mudamburi-pharmacy`**. It uses Cloudflare Vite plugin v2, `cloudflare.config.ts` and the `cf` CLI.

In Cloudflare, open **Workers & Pages → mudamburi-pharmacy → Settings → Build** and confirm:

| Setting | Value |
|---|---|
| Production branch | `main` |
| Enable Preview Builds | On |
| Build command | `npm run build` |
| Deploy command | `npm run deploy` |
| Preview command | `npx cf previews deploy` |

The Deploy command uses `scripts/deploy.mjs` to pass runtime secrets securely and reuse the already-created Vite Build Output. The Preview command is separate: non-`main` branches should run Previews, not the production Deploy command.

Configure any required Preview-only variables, secrets and bindings in Cloudflare's Preview settings. Do not expose production credentials or the production D1 database to untrusted Preview builds.

Do not use the default `npx wrangler preview` command for this project, and do not add a `wrangler.jsonc` just to configure Previews. Vite plugin v2 reads `cloudflare.config.ts`; Wrangler configuration files are not used by this project. The Build, Deploy, Preview and branch-control settings are stored in Cloudflare Workers Builds, not in this repository.

The repository configuration deliberately keeps the canonical Worker name as `mudamburi-pharmacy`. A second Worker named `pharmacy-website` that is connected to the same repository is a separate Cloudflare project; it cannot use this repository's canonical Worker configuration without a name/configuration conflict. Do not rename the production Worker or force-upload this configuration to that second Worker. If `pharmacy-website` is no longer serving a separate application, disconnect its Git integration rather than deleting the Worker or changing the production project's name.

## Custom domain

Add `mudamburipharmacy.co.zw` to your Cloudflare account as a zone. Once the zone is active, attach it to the `mudamburi-pharmacy` Worker using the Worker Custom Domains settings. If the domain is currently registered through another registrar, update its nameservers to the values Cloudflare provides. The custom domain must be active before using it as the Google OAuth redirect URI.

## Privacy and clinical safety

- The customer profile stores **name and age**, along with an internal Google subject identifier. Google email is requested to identify the designated administrator but is not stored in the customer profile table.
- Human chat messages are stored in D1. Voice recordings are stored as private ImageKit files. The website does not currently apply an automatic deletion schedule to chat history or voice recordings; customers can contact the pharmacy to request access, correction or deletion.
- Assistant questions are sent to Cloudflare Workers AI. The website does not save assistant conversations as part of a customer account; the open browser panel holds the temporary conversation. A hashed visitor network identifier is used briefly by a Durable Object to enforce a 12-requests-per-minute limit and then expires.
- Do not publish patient information, prescriptions or personal health records in public announcements.
- The AI assistant provides general educational medicine information. It does not diagnose, prescribe, calculate personalised prescription doses or replace a pharmacist or clinician. Suspected overdose, severe allergic reaction, breathing difficulty or another emergency requires urgent medical care.
- Before public launch, the pharmacy owner must verify the actual opening hours, the administrator's professional qualifications for clinical consultations, the Google OAuth configuration, the privacy notice and applicable Zimbabwean privacy/data-protection obligations.

## Useful commands

```bash
npm run typecheck
npm run build
npm run dev
npm run deploy
npx cf d1 list --name mudamburi-pharmacy
```
