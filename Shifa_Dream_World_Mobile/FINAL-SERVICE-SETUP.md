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

## 4. Verification after secrets are saved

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
