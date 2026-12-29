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
- The live database already had 62 migrations before this rollout. Four new migrations were applied successfully; the live ledger now contains 80 entries.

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
- The active migration folder now has 51 SQL files: 33 historical files, 4 social rollout migrations, and 14 additional social feature/security migrations. All 51 tracked versions match the live applied ledger.
- The live ledger has 80 entries, so 29 historical migrations are not present in this repository. This repository alone is not a complete fresh-database bootstrap.
- Do not run `db reset` or assume this folder alone can recreate production.

## Static checks

The latest successful GitHub Actions audit checked:

- 9 JavaScript files with Node syntax validation.
- 274 HTML IDs with no duplicates.
- 14 local asset references.
- CSS brace balance and manifest JSON.
- 51 SQL migration files for duplicate version prefixes and unbalanced dollar quotes.
- Browser-side source for common server-secret patterns.

These are static checks. They do not prove real-device behavior, account-to-account flows, or production load capacity.

## Security review and remaining warnings

- No critical issue was returned by the latest Supabase issue scan.
- The 40 authenticated-callable SECURITY DEFINER warnings remain visible. The reviewed functions use a pinned empty search_path, require an authenticated user, and are not executable by `anon`. Admin RPCs additionally check membership in `private.app_admins`. These warnings were not blindly silenced because the app relies on authenticated RPC operations; each function still needs ongoing authorization review.
- Private tables `private.app_admins`, `private.internal_rpc_rate_limits`, and `private.push_notification_events` have RLS enabled with no client policies. Client roles have no direct access; this is intentional for these internal tables.
- Supabase Auth leaked-password protection remains disabled and must be enabled in the project Auth settings.
- Performance advisor warnings for unused indexes are not grounds for deleting indexes without workload evidence.

## Additional implementation completed on the repair branch

- Added dedicated private-profile follow requests with a separate inbox, accept/decline flow, anti-spam rate limit, block checks, and authenticated RPCs.
- Added privacy-aware public profile previews and shareable `?profile=username` links.
- Added nested post-comment replies with a same-post foreign key constraint and supporting index.
- Added clickable hashtag filters and @mention profile navigation in post captions.
- Added seven migration files matching the live Supabase migration ledger versions.

## Features and QA still outstanding

- Public profile deep links and full viewing of other users' profiles.
- A dedicated follow-request workflow for private profiles (the existing friend-request approval path remains in place).
- Full comment threads, nested replies, comment moderation, post tagging, hashtags, mentions, and discovery ranking.
- Story highlights/archive and richer story navigation/viewer controls.
- DM request inbox and expanded push/in-app social notification types remain outstanding.
- Authenticated two-account tests for feed, stories, reels, private follow requests, comments/replies, likes, saves, private media, and private-room limits.
- A successful VAPID push test and Cloudflare TURN credential test.
- iOS Safari, Android Chrome, offline/PWA, accessibility, and performance testing.
- A real production load test. No 100/10,000-user capacity guarantee is made.

## Release rule

The database rollout is complete, but the frontend is not yet in the production Vercel deployment. Keep `main` and the production alias unchanged until the preview build and multi-account QA pass, and the user explicitly requests production deployment.
