# Pvt App — final service setup checklist

The application code and authenticated TURN credential endpoint are prepared. External provider settings that require account ownership must be completed in the provider dashboards. Never commit private values or paste them into chat.

## 1. Supabase Edge Function secrets

Open the Supabase project dashboard, select **Edge Functions → Secrets**, and add the following key/value pairs.

### Web Push (VAPID)

Generate a key pair on a trusted local computer:

```bash
npx web-push generate-vapid-keys --json
```

Add these three secrets:

- `VAPID_PUBLIC_KEY` — generated public key
- `VAPID_PRIVATE_KEY` — generated private key
- `VAPID_SUBJECT` — a valid contact such as `mailto:admin@your-domain.example`

Keep the private key only in Supabase secrets. The public key is returned by the existing `push-notify` Edge Function. Once the secrets are saved, enable notifications in the app on each device and test with two signed-in accounts.

### TURN relay for audio/video calls

The deployed `turn-credentials` Edge Function expects Cloudflare Realtime TURN credentials. In Cloudflare, open **Realtime → TURN Server**, create a TURN key, and keep the returned key ID and secret private.

Add these secrets in Supabase:

- `TURN_KEY_ID` — Cloudflare TURN key ID (`uid`)
- `TURN_KEY_API_TOKEN` — Cloudflare TURN key secret

The app requests short-lived TURN ICE credentials through the authenticated Supabase Edge Function. The long-lived TURN key never reaches the browser. Credentials are requested for direct and group calls; if secrets are absent, calls fall back to STUN-only best effort and may fail across restrictive networks.

Cloudflare TURN usage outside its Realtime SFU offering is billed by outbound relay traffic. Check current Cloudflare pricing and obtain the account owner's approval before enabling it.

## 2. Supabase Auth password protection

Open **Authentication → Sign In / Providers → Email** in the Supabase dashboard.

- Set a minimum password length of at least 8 characters.
- Require lowercase, uppercase, digits, and symbols where supported.
- Enable **Prevent use of leaked passwords** if the project plan exposes this option.

Supabase's leaked-password protection checks against HaveIBeenPwned.org and may be limited by the project's plan. If the toggle is unavailable, use stronger password rules as a fallback. Do not change plans without the project owner's approval.

## 3. Scheduled cleanup

The database now has `pg_cron` 1.6.4 enabled and an active job named `pvt-app-expired-text-message-cleanup` running every 10 minutes.

- It deletes expired **text-only** messages in batches of up to 500.
- It clears reply references before deletion and lets message-related database rows cascade.
- It deliberately skips messages with image/audio paths or attachment rows until a trusted Storage cleanup worker can remove private media objects safely.
- The cleanup function is not executable by `anon` or `authenticated`.
- The function was manually invoked once during verification and deleted 0 rows.

This does not yet schedule delivery of future messages. Scheduled-message delivery still depends on the existing app-open flow.

## 4. Performance and abuse controls

- Static images are assigned native lazy loading, asynchronous decoding, and low fetch priority; the app logo remains eager/high priority.
- Service-worker static assets use a versioned cache-first strategy (cache version v61); page navigations remain network-first with an offline fallback.
- Chat and social features share one Supabase client instead of creating separate clients.
- Signed image/audio/file URLs are cached in memory until shortly before expiry, reducing repeat Storage requests.
- Scheduled-message and reminder checks run only while the app is visible and online, at a 30-second interval; returning to the app triggers an immediate check.
- A duplicate chat-encryption realtime subscription was removed.
- Database-side per-account limits are atomic and protected from parallel-request races:
  - Chat messages: 12 per 10 seconds.
  - Friend requests: 10 per hour.
  - Social profile searches: 30 per minute, with query length capped at 40 characters.
- Rate-limit counters are stored in the unexposed `private` schema. RLS is enabled, and `anon` / `authenticated` have no direct table access or permission to call the private limiter.
- All current `public` tables have RLS enabled.

These database limits protect authenticated accounts. They are not a global IP/WAF limit for anonymous traffic against the hosting domain. No production load/stress test or real device performance test has been run. Supabase Security Advisor still reports callable SECURITY DEFINER RPCs used by app features and the disabled leaked-password protection setting; these require continued review/dashboard configuration.

## 5. Verification after secrets are saved

- Push: enable notifications on two devices/accounts; verify background delivery and tap-through.
- TURN: initiate audio and video calls on different networks; confirm relay candidates are gathered and calls connect.
- Auth: check the saved Email provider password settings and verify a weak test password is rejected using a throwaway test account only.
- Review Supabase Auth and Edge Function logs for errors.

## Current implementation state

- Supabase Edge Function `turn-credentials` is deployed with JWT verification enabled.
- It verifies the signed-in user, calls Cloudflare's credential-generation endpoint, returns short-lived ICE servers, and never returns the TURN key.
- Direct and group call setup now requests TURN credentials before creating peer connections.
- VAPID and Cloudflare TURN secrets are not currently configured; they must be added in the Supabase dashboard.
- Leaked-password protection remains disabled in Supabase Auth.
- The database cleanup job is active as described above.
- Admin review/processing for reports, feedback, and account deletion is not complete.
- No real multi-device push, call, iOS Safari, Android Chrome, or two-account end-to-end test has been completed yet.

## 6. UI and responsive polish

- Added a shared Midnight Aurora design-token layer, consistent typography scale, card radii, spacing and button sizing.
- Refined Home aurora hero, inbox rows, message bubbles, composer, friends/profile cards, settings controls, bottom navigation and call overlays.
- Added message entrance, modal entrance, subtle aurora drift and existing liquid ripple interactions.
- Added shimmer utility for loading placeholders, clearer empty/error/success feedback, visible keyboard focus, and disabled-state styling.
- Honors reduced-motion and reduced-transparency preferences; mobile spacing respects iOS safe areas and dynamic viewport sizing.
- Call and push modules reuse the shared Supabase client to avoid extra client instances.
- Service-worker cache version advanced to v62.

This is a source-level UI pass. Visual screenshots, assistive-technology checks, actual iPhone/Android testing, network throttling, and load testing remain required before claiming a final release audit.


## 7. Browser compatibility and reduced-motion acceptance

### Browser compatibility matrix
Before release, verify the supported app flows in current stable versions of:
- Safari on iOS (including installed PWA mode where supported).
- Chrome on Android.
- Chrome, Edge, Firefox, and Safari on desktop.
- Installed PWA and normal browser-tab modes.
- Narrow and wide viewports, portrait and landscape orientations.

Check authentication, navigation, chat, uploads/downloads, notifications, calls, keyboard behavior, safe areas, storage, service-worker updates, and offline fallback. Record browser version, device/OS, result, and reproducible issue for each run. Unsupported browser features must use a tested fallback rather than silently breaking the screen.

### Reduced-motion and accessibility checks
- Confirm `prefers-reduced-motion: reduce` disables or substantially reduces non-essential transitions, aurora movement, ripple effects, shimmer, and message entrance motion.
- Confirm core actions remain understandable without animation.
- Check keyboard navigation, visible focus, semantic labels, screen-reader names, contrast, text scaling, touch target size, and form error announcements.
- Check reduced-transparency preferences and ensure text remains legible.
- Do not use motion as the only way to communicate state.

## 8. Final quality audit — release acceptance checklist

Mark each item **Pass / Fail / Not tested**, with device, browser, build/commit, date, and evidence. A source-code inspection alone is not a passing end-to-end test.

### Screens and actions
- [ ] Every screen checked at supported viewport sizes.
- [ ] Every visible button, link, menu, toggle, and action checked.
- [ ] Loading, empty, success, offline, and error states checked.
- [ ] Keyboard, back navigation, modal dismissal, and form validation checked.

### Authentication and messaging
- [ ] Login and signup flow tested.
- [ ] Two-account messaging test completed on separate sessions/devices.
- [ ] Friend request send, accept, reject, and remove tested.
- [ ] Group creation, joining, roles, permissions, and leaving tested.
- [ ] Message reply, edit, delete, reactions, pin, search, and delivery/read state tested.

### Media, notifications, and calls
- [ ] Media upload, preview, download, expiry, and permission handling tested.
- [ ] Push notification foreground, background, tap-through, and denied-permission states tested.
- [ ] Voice/video and group call flows tested on different networks.
- [ ] Reconnect, call permission denial, and network interruption tested.

### Backend and security
- [ ] Database schema, migrations, constraints, and indexes reviewed.
- [ ] RLS policies tested as anon, authenticated owner, room member, non-member, and admin where applicable.
- [ ] RPC authorization and rate limits tested.
- [ ] Backup creation and restore tested with a safe test account.
- [ ] Account deletion, data retention, and recovery procedures verified.
- [ ] No service-role keys, provider secrets, or private tokens exposed in client files or logs.

### Platform, performance, and accessibility
- [ ] iOS Safari layout and interaction tested on real device.
- [ ] Android Chrome layout and interaction tested on real device.
- [ ] Browser compatibility matrix completed.
- [ ] Performance, memory, startup, scrolling, and network-throttling checks completed.
- [ ] Accessibility and reduced-motion checks completed.
- [ ] Offline behavior and service-worker upgrade/recovery tested.

### Final regression and release gate
- [ ] Final regression scan completed against all previously working features.
- [ ] Critical/high severity defects resolved or release-blocked.
- [ ] Console, network, database, and Edge Function errors reviewed.
- [ ] Test evidence and known limitations documented.
- [ ] Deployment only after explicit owner approval.

**Release rule:** Items not actually exercised on the required browser/device/account must remain **Not tested**. Do not describe the app as fully tested or production-ready until the applicable checks pass. No deployment is part of this checklist without separate explicit approval.


## 9. Next premium UX and feature upgrade — approved scope

The following work is approved as the next implementation scope. Approval of this scope is not evidence that the features below have already been implemented or tested.

### UX and visual system
- Refine Home, Inbox, Chat, Friends, Profile, Settings, media viewer, and call screens as one coherent Midnight Aurora design system.
- Improve hierarchy, typography, spacing, touch targets, empty/loading/error states, icon consistency, and responsive layouts.
- Add user-selectable chat wallpapers, accent palettes, bubble styles, font scaling, and system/light/dark appearance where each screen supports it.
- Keep existing navigation and working features intact.

### Motion system
- Apply purposeful spring feedback, shared-element transitions, modal and navigation transitions, subtle aurora movement, message/reaction feedback, voice waveform playback, and skeleton loading.
- Respect `prefers-reduced-motion` and `prefers-reduced-transparency`; provide non-animated state feedback and avoid unnecessary continuous effects.
- Verify animation performance on lower-powered mobile devices before release.

### Languages and translation
- Keep the currently implemented English and Urdu interface language support.
- Add Roman Urdu and further languages only with reviewed translation dictionaries for all interface strings, including dynamically rendered content and accessible labels.
- Message translation must be a separate feature: detect or select source language, call a configured translation provider securely, show original and translated text, allow copy, and handle provider errors/rate limits.
- Do not expose provider credentials in browser code. Provider, cost, privacy, retention, and user-consent behavior must be decided before enabling remote translation.

### Messaging and media upgrades
- Improve message search, saved messages, scheduled messages, disappearing-message controls, reply/edit/forward/reactions, shared media gallery, link previews, document previews, download management, and voice-to-text.
- Preserve access controls and encryption limitations; never imply that media or group messages are end-to-end encrypted unless that exact path is implemented and independently verified.

### Personalisation and account experience
- Add chat-specific wallpaper and bubble settings, notification sound preferences, text-size controls, theme presets, QR friend add, and in-app help/feedback.
- Make preferences persist per account where appropriate and define safe defaults for signed-out users.

### Platform and reliability
- Implement and test backup/restore, multi-device sync, and an admin moderation workflow as separate backend-backed features with authorization, auditability, and recovery procedures.
- Add connection status, retry/reconnect states, data/storage management, and accessible screen-reader/keyboard behavior.
- Confirm that backup restore cannot overwrite another user's content and that admin actions are restricted to verified admin roles.

### Required acceptance gates
- Every feature must have a working UI, backend authorization where needed, error/loading/empty states, and a documented test.
- Translation must be tested with real provider responses and failure handling.
- Backup/restore and multi-device sync require separate-account and cross-device tests.
- Admin dashboard requires role-based access and audit logging.
- Run regression checks on existing authentication, messaging, groups, friends, media, notifications, calls, RLS, and PWA behavior.
- Items not actually exercised remain **Not tested**. No feature is considered complete merely because its UI or roadmap entry exists.
- No deployment until the owner explicitly approves it.
