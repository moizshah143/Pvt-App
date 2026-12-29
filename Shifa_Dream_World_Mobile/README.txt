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
- Social media is stored in a private Storage bucket and delivered with signed URLs after authorization.
- The push-event claim RPC is restricted to service_role; the event table is not directly exposed to client roles.

CURRENT RELEASE STATUS
- Backend migrations have been applied to the connected production Supabase project.
- push-notify is deployed at version 4; turn-credentials is active at version 1.
- VAPID push secrets and Cloudflare TURN secrets still require verification/configuration in Supabase.
- Supabase Auth leaked-password protection remains disabled.
- Main branch and production Vercel deployment are unchanged; the repaired source remains on fix/full-repo-audit.
- Static GitHub Actions audit passes. No physical iOS/Android device test, two-account end-to-end test, or production load test has been completed.
- Do not describe the app as fully tested or production-ready until the release checklist in REPO_AUDIT_REPORT.md is completed.
