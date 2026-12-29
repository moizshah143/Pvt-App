# Pvt App — Repository Audit & Repair Notes

Audit date: 2026-12-30  
Working branch: `fix/full-repo-audit`  
Base: `feature/instagram-social-upgrade`  
Production deployment/database: unchanged

## Confirmed repository state

- GitHub default branch is `main`; the social-upgrade branch is 40 commits ahead of `main`.
- The social-upgrade branch contains the five-tab app, social profile/follow code, feed/stories/reels frontend, Edge Function sources, and the new social schema migration.
- The live Supabase project is active. Its migration ledger contains 62 applied migrations.
- The live database does not currently contain the social tables (`social_posts`, `social_stories`, `social_follows`, etc.) or the private `social-media` Storage bucket. The social UI therefore depends on the pending migration.
- The live project has the `social-avatars` bucket, but not `social-media`.
- The live database's existing private-room creation RPC did not enforce the app's documented two-room owner limit. The old UI functions also had no connected HTML controls.

## Repairs prepared on this branch

- Restored the private-room create/join controls and invite-code card in the chat screen.
- Connected the existing private-room create/join functions to real UI actions.
- Made private-room rows display as private rooms rather than generic friends.
- Bumped the service-worker cache from v68 to v69 so updated HTML, CSS, and JavaScript are not hidden behind stale cache-first assets.
- Added a database migration that enforces a maximum of two owned private rooms per account, with a profile-row lock to serialize concurrent creates.
- Repaired the two malformed dollar-quoted SQL function bodies in the social migration.
- Made social migration policy creation repeat-safe by dropping its named policies before recreating them.
- Tightened social media path ownership checks for post/story uploads and updates.
- Changed saved-post authorization to require that the saved post itself is visible to the current user.
- Added server-side push-event idempotency so a signed-in caller cannot repeatedly replay one message/request ID to spam the recipient with duplicate push notifications.
- Kept the social Storage bucket private and granted access only through the intended RLS policies and signed URLs.

## Migration ledger reconciliation

The repository previously had duplicate migration version prefixes and several migration filenames whose version numbers did not match the connected database's applied ledger. This can make a future `supabase db push` attempt to re-run changes that are already present.

- 23 migration filenames were renamed to their actual applied version IDs; 10 other tracked applied migrations already matched the live ledger.
- Seven older bundled scripts with schema/function/policy objects already present in the live database were moved to `supabase/legacy-migrations/` so the CLI does not accidentally replay older definitions.
- The active migration folder now has 36 SQL files: 33 versions already present in the live ledger and 3 pending migrations. There are no duplicate migration version prefixes.
- The live ledger has 62 entries, so 29 historical migrations are not present in this repository. The repository is not a complete fresh-database bootstrap.
- The social feed, private-room limit, and push-notification idempotency migrations remain new, pending migrations.
- The repository does not contain all 62 historical migrations needed to reproduce the live database from an empty Supabase project. A fresh-project bootstrap is still a separate task; do not run `db reset` or assume this folder alone can recreate production.

## Static checks completed

- JavaScript syntax: all eight app JavaScript files parsed successfully during the audit.
- CSS brace balance: passed.
- Duplicate HTML IDs: none found in the scanned index.
- Local script/image/icon references: checked against the repository tree.
- The new SQL migration was statically checked for balanced dollar-quoted function bodies after repair.
- These are static/source checks only. They do not prove runtime behavior or RLS correctness.

## Remaining release blockers / not tested

- Apply pending migrations only after explicit production-rollout approval and a reviewed backup/rollback plan.
- Test feed, stories, reels, follows, comments, likes, saves, and private Storage access with at least two accounts.
- Test private-room create/join, full-room rejection, and the two-room owner cap against the backend.
- Review all callable SECURITY DEFINER functions and the Supabase advisor warnings.
- Enable leaked-password protection in Supabase Auth if available for the project.
- Configure VAPID and Cloudflare TURN secrets in Supabase; do not commit them.
- Complete iOS Safari, Android Chrome, push, calls, offline/PWA, accessibility, and performance checks.
- No browser automation, real-device, two-account E2E, or production load test was performed in this audit.

## Release rule

Do not merge into `main`, apply database migrations, or deploy to the production Vercel alias until the user explicitly approves that rollout.
