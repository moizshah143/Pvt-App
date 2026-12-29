PVT APP — MOBILE-FIRST SOCIAL PWA

OVERVIEW
Pvt App is a mobile-first Progressive Web App built with HTML, CSS, and JavaScript. It uses Supabase for authentication, private chat, profiles, friends, realtime presence, storage, and backend functions.

SOURCE MAP
- index.html — welcome screen, app shell, navigation, and screen markup
- css/style.css — Midnight Aurora visual system, responsive layouts, and motion
- js/app.js — welcome/auth gate, tab navigation, history, image hints, and PWA install
- js/chat.js — authentication, private rooms, direct/group chat, message tools, and privacy controls
- js/social.js — profiles, friend discovery, follows, privacy, and online indicators
- js/feed.js — posts, stories, reels, reactions, and saved content
- js/call.js — audio/video calling UI and WebRTC signalling
- js/push.js — browser push subscription and notification setup
- js/admin.js — moderation and account-support screens
- supabase/functions — push notification and authenticated TURN credential endpoints
- supabase/migrations — database changes tracked against the connected Supabase project

RUN LOCALLY
1. Open this folder in VS Code.
2. Run it through localhost using a local development server.
3. Use HTTPS for deployed PWA features such as service workers, push, and clipboard APIs.
4. Never open the app with file:// when testing authentication, storage, realtime, or PWA behavior.

SECURITY NOTES
- The browser uses only a Supabase publishable key. Never put a service-role key, database password, TURN secret, or VAPID private key in browser code.
- Keep provider secrets in Supabase Edge Function secrets.
- Database row access is enforced with RLS; source-level checks do not replace account-to-account tests.
- Social media is stored in a private Storage bucket and delivered with signed URLs after the social migration is applied.

CURRENT RELEASE STATUS
- Main branch is behind the social-upgrade branch. Work in progress is kept on a separate audit/fix branch until reviewed.
- The social feed / stories / reels, private-room owner-limit, and push-notification idempotency migrations are repository changes only; they have not been applied to the live database.
- Push and TURN provider secrets still require account-owner configuration.
- No physical iOS/Android device test, two-account end-to-end test, or production load test has been completed.
- Do not describe the app as fully tested or production-ready until the release checklist in FINAL-SERVICE-SETUP.md is completed.
