# Pvt App — Repository & Live Backend Audit

Audit date: 2026-12-30  
Reviewed branch: `fix/full-repo-audit`  
Default branch: `main`  
Production Supabase project: `xarulqxfxyytusctiski` (`ACTIVE_HEALTHY`)  
Production Vercel deployment: not changed by this audit.

## Executive summary

The live Supabase project is healthy, and the database contains 86 applied migrations. The reviewed repair branch contains 57 active migration files, and all 57 filename version prefixes now match entries in the 86-entry live migration ledger exactly. The three previously mismatched filenames were aligned to their already-applied ledger versions without changing SQL contents or the production database. The branch is not a complete fresh-database bootstrap: 29 applied ledger versions do not have matching files in its active migration folder.

The default `main` branch still contains a duplicate migration timestamp. The `fix/full-repo-audit` branch resolves that duplicate by moving superseded scripts to `supabase/legacy-migrations/` and aligning the active migration filenames. Do not replay or reset migration history. The three version-prefix corrections on this branch were completed only after matching each migration name to the live ledger, verifying the resulting schema objects, and confirming the SQL contents were unchanged. The remaining 29 historical migration files still need a reproducible source/history recovery plan.

## Branch and release status

- `main` remains the default branch.
- `fix/full-repo-audit` is 204 commits ahead and 2 commits behind `main` at the time of the latest comparison.
- The repair branch contains a social feed/reels implementation (`js/feed.js` and `social_feed_stories_reels`). This conflicts with the current product scope, which excludes posts, reels, post likes/comments, and the feed.
- Do not merge this branch into `main` or deploy it as-is. First remove or isolate the excluded feed functionality, then review the full diff and re-run QA.
- No production deployment, production data deletion, or migration was performed during this audit.

## Migration reconciliation

Live Supabase migration ledger:
- 86 applied versions.
- 57 active SQL migration files on `fix/full-repo-audit`.
- All 57 active migration file version prefixes now match the live ledger exactly; no extra active migration versions remain.
- Three previously mismatched filenames were corrected to the applied ledger versions, with SQL contents verified byte-for-byte unchanged:
  - `20261230105029_private_story_replies.sql`
  - `20261230114839_allow_longer_usernames_up_to_64_chars.sql`
  - `20261230114909_support_search_for_long_usernames.sql`
- Read-only schema checks confirmed `public.social_story_replies`, `private.can_view_social_story(uuid)`, the 3–64 character username constraint, `public.get_social_profile_preview(text)`, and `public.search_social_profiles(text)` exist in production.
- 29 applied ledger versions still have no matching active migration file in this branch. These include the initial chat/social schema migrations and several foundational chat migrations. The missing-file count is a repository history/reproducibility gap, not evidence that those features are absent from production. A detailed 86-entry ledger-to-file matrix is recorded in `MIGRATION_RECONCILIATION.md`. GitHub commit-history and code-search checks did not find recoverable copies of the 29 missing SQL files in the repository's available branches.

The default `main` branch has two files with the same version prefix `20261229000200`. The repair branch fixes this collision and moves seven superseded scripts into `supabase/legacy-migrations/`. This improves ordering, but does not resolve the 32 missing historical migration files. The repository is therefore not a complete reproducible database bootstrap.

**Do not run `supabase db reset` from this repository.** The three version-mismatched migrations have been renamed to their already-applied live ledger versions without changing SQL; do not replay them. The remaining 29 missing historical migration files must be recovered or documented before this repository can be treated as a reproducible fresh-database bootstrap.

## Supabase security review

A live Supabase issue scan returned no critical-severity findings in the reviewed checks. It did report:

- Leaked password protection is disabled in Supabase Auth. Enable it in Auth password security settings after checking the project's current sign-in policy.
- 42 warnings for public `SECURITY DEFINER` functions callable by authenticated users.
- Three private internal tables have RLS enabled with no client policies; these are internal tables and should remain inaccessible to client roles.
- One duplicate index.
- Six unindexed foreign keys.
- Multiple unused-index warnings. Do not drop indexes based only on the unused-index advisory; verify production query workload first.

Additional read-only database inspection:
- Reviewed 52 public `SECURITY DEFINER` functions.
- None were executable by `anon`.
- All had an empty pinned `search_path`.
- Every function executable by `authenticated` contained an authentication-claim check in its definition.
- These checks reduce risk but do not replace a per-function authorization review. Verify each RPC's ownership, membership and role checks before release.

The Auth leaked-password setting was not changed because the connected project tools do not expose that Auth setting.

## Edge Functions and provider configuration

- `push-notify` is ACTIVE at version 4 with JWT verification enabled.
- `turn-credentials` is ACTIVE at version 1 with JWT verification enabled.
- Provider secrets are not readable through the connected tools and were not exposed.
- VAPID secrets and Cloudflare TURN credentials still require verification in the provider dashboard and authenticated end-to-end tests.
- Never place service-role keys, TURN credentials, VAPID private keys, or other server secrets in browser code or GitHub.

## QA limitations

This audit used repository inspection, Supabase migration-ledger reads, schema/RLS metadata, and read-only security checks. It did not perform:
- Authenticated two-account messaging tests.
- Real Android/iOS device tests.
- Successful push-notification delivery tests.
- TURN relay call tests across restrictive networks.
- Full browser accessibility/performance testing.
- Production load testing.

Do not describe the app as fully QA-approved based on static checks or this audit.

## Recommended next sequence

1. Keep production deployment unchanged.
2. Recover the 29 missing historical migration files from a trusted original backup/archive; if unavailable, reconstruct only after a complete production schema/RPC/policy/storage comparison and disposable development-database validation. The exact per-version status is in `MIGRATION_RECONCILIATION.md`.
3. Remove the excluded feed/reels/posts scope from the repair branch before considering a merge.
4. Review the 42 authenticated-callable `SECURITY DEFINER` RPC warnings individually; do not silence them blindly.
5. Enable leaked-password protection in Supabase Auth settings.
6. Verify VAPID and TURN provider secrets without exposing them.
7. Run two-account, real-device, push and call QA.
8. Only merge and deploy after the user explicitly requests release.
