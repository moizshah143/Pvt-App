# Pvt App — final service setup checklist

The application code and authenticated TURN credential endpoint are prepared. These external provider settings must be completed by the project owner in the provider dashboards. Never commit these values or paste private keys into chat.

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

Supabase documents leaked-password protection as a Pro-plan-and-above feature. If this project is on the Free plan, the toggle may not be available; use the stronger password rules as a fallback. Do not repeatedly search for a missing toggle or change plans without the project owner's approval.

## 3. Verification after secrets are saved

- Push: enable notifications on two devices/accounts; verify background delivery and tap-through.
- TURN: initiate audio and video calls on different networks; confirm relay candidates are gathered and calls connect.
- Auth: check the saved Email provider password settings and verify a weak test password is rejected using a throwaway test account only.
- Review Supabase Auth and Edge Function logs for errors.

## Current implementation state

- Supabase Edge Function `turn-credentials` is deployed with JWT verification enabled.
- It verifies the signed-in user, calls Cloudflare's credential-generation endpoint, returns short-lived ICE servers, and never returns the TURN key.
- Direct and group call setup now requests TURN credentials before creating peer connections.
- VAPID and Cloudflare TURN secrets are not set by this repository change; they must be added in the Supabase dashboard.
- No real multi-device push or call test has been completed yet.
