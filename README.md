# Pvt App

Pvt App is a mobile-first private messaging web application. Its source code is in [`Shifa_Dream_World_Mobile/`](./Shifa_Dream_World_Mobile/).

## Project layout

- `Shifa_Dream_World_Mobile/index.html` — application entry point
- `Shifa_Dream_World_Mobile/css/` — application styles
- `Shifa_Dream_World_Mobile/js/` — client-side application modules
- `Shifa_Dream_World_Mobile/manifest.webmanifest` — PWA metadata and install icons
- `Shifa_Dream_World_Mobile/service-worker.js` — app-shell caching and notification handling
- `Shifa_Dream_World_Mobile/supabase/migrations/` — database migrations
- `Shifa_Dream_World_Mobile/supabase/functions/` — Supabase Edge Functions

## Run locally

1. Clone or download this repository.
2. Open `Shifa_Dream_World_Mobile/` in a code editor.
3. Serve that folder using a local development server, such as VS Code Live Server.
4. Configure the required Supabase project settings and Edge Function secrets using the setup notes in [FINAL-SERVICE-SETUP.md](./Shifa_Dream_World_Mobile/FINAL-SERVICE-SETUP.md).

Do not open the app with `file://` when testing PWA features. Service workers require HTTPS or localhost.

## Install as a PWA

The project includes a web app manifest, PNG app icons, Apple touch icon metadata, and a service worker.

### Android

1. Open the deployed HTTPS app in Chrome.
2. Use Chrome's **Install app** or **Add to Home screen** option when it is offered.
3. Follow the browser's confirmation steps.

### iPhone and iPad

1. Open the deployed HTTPS app in Safari.
2. Tap **Share**.
3. Choose **Add to Home Screen**, then confirm.

PWA installation adds a home-screen web app; it is not the same as an Android APK or a native App Store release.

## Important release status

- Android APK / Play Store package: not yet built or released.
- Native iOS App Store package: not built or released.
- PWA installation depends on browser and device support.
- Real-device QA is still required for messaging, media, calls, notifications, offline behavior and installation.

## Security and privacy

- Never commit Supabase service-role keys, TURN credentials, VAPID private keys, signing keys or other secrets.
- Store provider credentials in the relevant provider's secure secret manager. Never paste secrets into chat or public issues.
- Review authentication, authorization and Row Level Security policies before production use.
- Test with separate accounts and devices before inviting other users.
- Do not assume that PWA caching makes private messages or user data available offline or encrypted.

## Contributing

Review the existing code and service setup before changing database policies, authentication, or calling infrastructure. Keep credentials and user data out of commits and test changes before release.
