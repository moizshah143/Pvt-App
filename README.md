# Pvt App

A mobile-first private messaging web app project. The application source lives in [`Shifa_Dream_World_Mobile/`](./Shifa_Dream_World_Mobile/).

## Project structure

- `index.html` — app entry point
- `css/` — app styles
- `js/app.js` — core app logic
- `js/chat.js` — chat module
- `js/call.js` — calling module
- `js/push.js` — push-notification module
- `js/social.js` — social/story-related module
- `js/admin.js` — admin-related module
- `supabase/migrations/` — database migrations
- `supabase/functions/` — server-side Edge Functions
- `manifest.webmanifest` and `service-worker.js` — installable PWA support

## Service setup

See [FINAL-SERVICE-SETUP.md](./Shifa_Dream_World_Mobile/FINAL-SERVICE-SETUP.md) for provider-side configuration notes. Review the migrations and Supabase policies before enabling production features.

## Security

- Keep service-role keys, TURN credentials, VAPID private keys and other secrets in provider-managed secret storage only.
- Never commit private credentials or paste them into chat.
- Confirm authentication, authorization and row-level security policies before production use.
- Test chat, calls and push notifications with separate test accounts and real mobile devices before release.

## Development notes

The legacy [README.txt](./Shifa_Dream_World_Mobile/README.txt) describes an earlier local-only build and should not be treated as the current feature checklist.

---

Developed by Muhammad Moiz.