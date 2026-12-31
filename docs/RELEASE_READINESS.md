# Pvt App — Release readiness

This file records what is in the release branch and what must happen before the
production app can be called ready. A green static workflow is not a substitute
for live integration testing.

## Current release candidate

- App: `Shifa_Dream_World_Mobile/`
- Product identity: Pvt App
- Design direction: Midnight Tide / Liquid Glass
- Mobile-first PWA; Android and iOS browser installation supported where the
  platform allows it.
- Release branch: `feature/complete-whatsapp-style-liquid-glass`
- Pull request: #9 — still draft until the release gates below are complete.

## Included product areas

- Sign-in / account entry and profile surfaces.
- Private chats, friends, group conversations, message attachments and voice
  messages.
- Stories / Updates, call UI and call history.
- Push notification handling, presence/privacy controls and moderation flows.
- PWA manifest, service worker and responsive navigation.
- Security migrations for message mutation, call history and media cleanup.

Do not interpret this list as proof that every provider integration is active.
Email delivery, TURN credentials, push delivery, database migrations and
cross-device calling still require live configuration and tests.

## Required secrets and provider configuration

Never put secrets in frontend files, migrations, commits, issue comments or chat.

### Supabase Edge Function secrets

Configure the following in the Supabase project:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY` (for authenticated TURN credential validation)
- `SUPABASE_SERVICE_ROLE_KEY` (server-side cleanup worker only)
- `TURN_KEY_ID`
- `TURN_KEY_API_TOKEN`

The cleanup worker must remain server-side. Never expose the service-role key
to browser JavaScript.

### GitHub Actions secrets

Add repository Actions secrets:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

The `Pvt App media cleanup` workflow runs every ten minutes after it is merged
to the repository's default branch. It can also be started manually. It calls
only the `chat-media-cleanup` Edge Function and processes a bounded batch.

## Database and function release order

The five release migrations have now been applied to the live Supabase project
in order, and `chat-media-cleanup` is deployed as active Edge Function version 2
with JWT verification enabled. The database verification confirmed three
hardened Storage DELETE policies, three call-history RLS policies, and zero
queued cleanup jobs at the time of the check.

Remaining backend release steps:

1. Verify the required Edge Function runtime secrets are present without
   exposing their values. TURN credentials must also be configured for
   cross-network calling.
2. Merge the release branch only after the final review and QA gates below.
   The scheduled GitHub Actions workflow runs every ten minutes only after
   it is present on the default branch.
3. Configure and verify repository Actions secrets
   `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`; then run the cleanup
   workflow manually and confirm HTTP success.
4. Enable Supabase Auth leaked-password protection if the Supabase plan supports it (Supabase documents this feature for Pro and above). If unavailable on the current plan, keep the minimum password length at 8 or higher and document the limitation.
5. Complete two-device Android/iOS functional QA.
6. Deploy the frontend only after the checks and device tests pass.

The release workflow must not apply database migrations or deploy functions
automatically. Those are deliberate release actions.

## Live provider-log check — 2026-12-31

A read-only review of the previous 24 hours of Edge Function request logs found:

- `turn-credentials`: all 7 POST requests returned HTTP 503. The deployed function returns 503 when one or more of `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `TURN_KEY_ID` or `TURN_KEY_API_TOKEN` is missing. Cross-network calls are not release-ready until these runtime secrets are configured and an authenticated request returns valid TURN ICE servers.
- `push-notify`: all 19 POST requests returned HTTP 503. The deployed function returns 503 when `SUPABASE_SERVICE_ROLE_KEY` or the VAPID key pair is missing. Configure `SUPABASE_SERVICE_ROLE_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and a real `VAPID_SUBJECT` server-side, then verify a successful authenticated subscription and delivery flow.
- OPTIONS preflight requests returned HTTP 200; this confirms CORS preflight only, not that either provider integration works.

No secret values were read or exposed during this audit. The current tool connection does not expose a safe secret-presence checker or secret-write operation, so configuration must be completed in the Supabase Dashboard's Edge Function Secrets settings. Never place these values in frontend code or GitHub commits.

## Required live QA before release

- Create two separate test accounts and verify signup, login, logout and
  session recovery.
- Search users, send/accept friend requests, start direct chat and group chat.
- Send text, image, document and voice messages; verify access from the other
  account and denial for a non-member.
- Delete own media message and confirm media is removed only after the message
  is soft-deleted.
- Confirm a user cannot delete media that is still attached to an active
  message, including by calling Storage APIs directly.
- Test group moderator removal for text, image, voice and file messages; verify
  the cleanup queue is processed by the worker.
- Test expired media access and expired/unreferenced upload rollback.
- Verify call history for completed, declined, missed and failed calls.
- Test audio/video calls on separate networks and devices with TURN credentials.
- Test foreground/background push behavior and notification permission denied.
- Test online/last-seen privacy, block/report and group role hierarchy.
- Install and launch the PWA on Android and iOS; test refresh, offline fallback,
  safe-area layout, keyboard, camera and microphone permissions.
- Verify no console errors, failed network requests or broken local assets.

## Known release gates

- Static checks currently validate JavaScript syntax, Edge Function TypeScript,
  HTML IDs/local assets and CSS brace balance. They do not execute SQL migrations.
- Five release migrations are applied; live schema and policy checks passed.
- `chat-media-cleanup` is active at Edge Function version 2; the automated
  scheduled workflow is not yet enabled on the default branch.
- Repository Actions secrets and TURN runtime configuration still need
  confirmation.
- Auth leaked-password protection was observed disabled. Supabase documents this
  feature as available on Pro plans and above; enable it if the project plan
  supports it, otherwise retain strong password requirements and record the
  plan limitation.
- Two-device Android/iOS functional QA is still required.
- No production deployment is performed by this branch's validation workflows.

## Read-only production security audit — 2026-12-31

- The live Storage buckets for chat images, audio and documents are private, and
  current read policies scope access to room members and active messages.
- The live project still has legacy chat-media DELETE policies that allow an
  uploader to remove their own object without first soft-deleting its message.
  Migration `20261231160000_phase_5_47_guard_chat_media_deletes.sql` replaces
  those rules with a soft-delete/cleanup-queue check. This migration is a
  production blocker until applied and verified.
- Supabase reports 42 public-schema SECURITY DEFINER RPC warnings. Read-only
  ACL review found that none of these functions are executable by `anon`; the
  exposed functions reviewed pin an empty search_path, and the admin dashboard
  RPCs check membership in `private.app_admins`. Re-check authorization logic
  whenever a new privileged RPC is added; the advisor warning is not itself a
  blanket approval of every function.
- The Auth leaked-password protection setting is currently disabled. Supabase
  documents this feature as available on Pro plans and above; enable it if the
  current project plan supports it. See https://supabase.com/docs/guides/auth/password-security.
- Three server-only tables in the `private` schema have RLS enabled without
  client policies; direct client access is intentionally unavailable.
- The five release migrations are present in live migration history
  (`chat_call_history`, phases 5.44–5.47). The cleanup Edge Function is active
  at version 2 with JWT verification enabled.
- Live verification returned three hardened Storage DELETE policies, three
  call-history RLS policies and zero pending cleanup queue rows.
- These backend changes were applied with explicit user authorization.
- The cleanup worker Authorization parser now has focused regression tests for
  standard and lowercase Bearer headers, raw tokens, and empty headers.
