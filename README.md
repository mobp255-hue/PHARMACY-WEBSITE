# Mudamburi Pharmacy

A premium React + Cloudflare Workers website for Mudamburi Pharmacy.

## Architecture

- React + Vite frontend served from Cloudflare Workers Static Assets.
- Cloudflare D1 for customer profiles, content, and live-chat history.
- Cloudflare R2 for admin-uploaded photos, videos, and audio.
- Durable Objects for real-time pharmacist/customer chat.
- Cloudflare Workers AI for the pharmacy information assistant.
- Google OpenID Connect using the `openid profile` scopes only. The application does not request or store Google email addresses.

See the deployment guide below after the initial project files are added.
