# Pvt App — Mobile Messaging Build

This folder contains the current Pvt App web application. The older “Shifa Dream World” local diary documentation has been retired because it does not describe the current application.

For the current project overview, setup steps, PWA installation instructions and release status, read the repository's [root README](../README.md).

## Source files

- `index.html` — application entry point
- `css/` — styles and responsive layouts
- `js/` — application, chat, calling, social and notification modules
- `manifest.webmanifest` — installable PWA metadata
- `service-worker.js` — app-shell cache and notification event handling
- `supabase/` — database migrations and Edge Functions

## Development

Serve this folder through HTTPS or localhost when testing service-worker and PWA functionality. Configure Supabase and provider secrets using the setup documentation. Do not commit private keys or credentials.

## Testing status

Static source checks are not a substitute for real-device testing. Verify sign-in, messaging, media uploads, voice notes, calls, notifications, installation and offline behavior on supported Android and iOS devices before a public release.
