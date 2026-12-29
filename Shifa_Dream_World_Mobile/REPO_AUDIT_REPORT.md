# Pvt App — Repository & Backend Audit

Audit date: 2026-12-30  
Working branch: `fix/full-repo-audit`  
Base branch: `feature/instagram-social-upgrade`  
Production Supabase database: updated with the migrations listed below  
Production Vercel deployment: unchanged

## Repository and branch status

- The default branch is `main`; this repair branch contains the social-upgrade work plus the audit fixes.
- The production frontend has not been merged to `main` or deployed to the Vercel production alias.
- The repository contains the mobile PWA, chat, profile/social modules, feed/stories/reels module, push and TURN Edge Function sources, and database migrations.
- The live database already had 62 migrations before this rollout. Nineteen new migrations have since been applied; the live ledger now contains 81 entries.

## Backend rollout completed

The following four migrations were successfully applied to the live Supabase project:

1. `social_feed_stories_reels`
2. `private_room_owner_limit`
3. `push_notification_idempotency`
4. `social_foreign_key_indexes`

Verified after application:

- All 9 social tables exist.
- 24 social-table RLS policies exist.
- The `social-media` Storage bucket exists and is private.
- Three Storage RLS policies protect owner uploads, permitted reads, and owner deletes.
- Six public social foreign-key indexes and one private push-event index exist.
- The private push-event RPC cannot be executed by `anon` or `authenticated`; it is executable by `service_role` only.
- The private-room RPC checks authentication and serializes creation by locking the owner profile row before enforcing the two-room cap.
- No user content or existing chat data was deleted by these migrations.

## Edge Functions

- `push-notify` is deployed and ACTIVE at version 4 with JWT verification enabled. Version 4 includes the event replay guard and calls the service-role-only database RPC.
- `turn-credentials` is already ACTIVE at version 1 with JWT verification enabled.
- Provider secrets are not readable through the connected project tools and were not exposed or committed.

### Required provider configuration

Push notifications still need valid Supabase Edge Function secrets:

- `VAPID_PUBLIC_KEY`
- `VAPID_PRIVATE_KEY`
- `VAPID_SUBJECT`

Previous production logs for push-notify version 3 showed a 503 response to the public-key request, and the function returns 503 when VAPID keys are absent. Version 4 is deployed, but a successful authenticated push test has not been run.

Cloudflare TURN credentials must also be present as:

- `TURN_KEY_ID`
- `TURN_KEY_API_TOKEN`

The TURN function is active, but its provider credentials could not be verified from the connected tools. Do not put these secrets in browser code or GitHub.

## Migration history reconciliation

- 23 migration filenames were aligned to the applied database version IDs; 10 other tracked applied migrations already matched.
- Seven superseded scripts were moved to `supabase/legacy-migrations/` to prevent accidental replay of old definitions.
- The active migration folder now has 52 SQL files: 33 historical files, 4 social rollout migrations, and 15 additional social feature/security migrations. All 52 tracked versions match the live applied ledger.
- The live ledger has 81 entries, so 29 historical migrations are not present in this repository. This repository alone is not a complete fresh-database bootstrap.
- Do not run `db reset` or assume this folder alone can recreate production.

## Static checks

The latest successful GitHub Actions audit checked:

- 9 JavaScript files with Node syntax validation.
- 274 HTML IDs with no duplicates.
- 14 local asset references.
- CSS brace balance and manifest JSON.
- 52 SQL migration files for duplicate version prefixes and unbalanced dollar quotes.
- Browser-side source for common server-secret patterns.

These are static checks. The latest run passed after the authentication UI, profile trigger, and call cleanup changes. They do not prove real-device behavior, account-to-account flows, or production load capacity.

The chat/call backend was also checked: chat message, room and room-member RLS policies restrict reads and writes to authenticated room members; private Realtime broadcast policies restrict call/chat signalling to room members. Four chat-related tables are in the Realtime publication. The Supabase project is `ACTIVE_HEALTHY`.

## Security review and remaining warnings

- No critical issue was returned by the latest Supabase issue scan.
- The 40 authenticated-callable SECURITY DEFINER warnings remain visible. The reviewed functions use a pinned empty search_path, require an authenticated user, and are not executable by `anon`. Admin RPCs additionally check membership in `private.app_admins`. These warnings were not blindly silenced because the app relies on authenticated RPC operations; each function still needs ongoing authorization review.
- Private tables `private.app_admins`, `private.internal_rpc_rate_limits`, and `private.push_notification_events` have RLS enabled with no client policies. Client roles have no direct access; this is intentional for these internal tables.
- Supabase Auth leaked-password protection remains disabled and must be enabled in the project Auth settings.
- Auth logs show repeated signup attempts for an existing identity and successful password sign-in events; this points to using Sign in rather than repeatedly creating another account. The UI now handles Supabase's obfuscated repeat-signup response without falsely claiming an email was sent.
- Authenticated end-to-end signup/login/reset/resend and two-account chat/call tests have not been run because no test inbox/account credentials were supplied. Do not treat static CI as a live auth test.
- Performance advisor warnings for unused indexes are not grounds for deleting indexes without workload evidence.

## Additional implementation completed on the repair branch

- Dedicated private-profile follow requests with a separate inbox, accept/decline workflow, anti-spam rate limiting and block checks.
- Privacy-aware public profile previews, shareable `?profile=username` deep links, and counters that respect profile privacy.
- Nested post-comment replies with same-post foreign-key enforcement and an index.
- Clickable hashtag filters and @mention profile navigation in captions.
- In-app activity notifications for follows, follow requests, friend requests, DM requests, likes, comments/replies and story reactions.
- Direct-message request inbox with rate-limited sending, accept/decline, secure direct-room creation and initial-message handling that avoids inserting plaintext into an E2EE-enabled room.
- Simplified sign-in and account creation forms with name/email/password validation, password confirmation, clear auth feedback, email-confirmation resend, password recovery, and friendly credential errors.
- Signup display names are now passed as Auth metadata and saved to the profile by the `auth.users` trigger.
- Auth session initialization is idempotent; logout clears stale chat state and closes direct/group call media and signalling channels.
- DM push notification support added to the repair-branch Edge Function source and push event idempotency schema. The live Edge Function remains version 4 until release-time deployment.

## Features and QA still outstanding

- Story highlights/archive and richer story navigation/viewer controls.
- Post tagging and discovery ranking; comment moderation is not yet implemented.
- The DM push Edge Function changes have not been deployed. VAPID secrets still need configuration and authenticated push delivery testing.
- Authenticated two-account tests for feed, stories, reels, private follow requests, DM requests, comments/replies, likes, saves, private media, and private-room limits.
- A successful Cloudflare TURN credential test.
- iOS Safari, Android Chrome, offline/PWA, accessibility, and performance testing.
- A real production load test. No 100/10,000-user capacity guarantee is made.

## Release rule

The database rollout is complete, but the frontend is not yet in the production Vercel deployment. Keep `main` and the production alias unchanged until the preview build and multi-account QA pass, and the user explicitly requests production deployment.
