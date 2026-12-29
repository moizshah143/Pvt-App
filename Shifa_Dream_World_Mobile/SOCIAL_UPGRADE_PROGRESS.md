# Pvt App — Social Upgrade Progress

Working branch: `fix/full-repo-audit` (based on `feature/instagram-social-upgrade`)

The production Supabase database has received the original four social rollout migrations plus 15 subsequent social feature/security migrations. The production Vercel deployment and `main` branch remain unchanged.

## Implemented on this branch

- Five-tab navigation: Home, Explore, Reels, Chats, Profile.
- Smoother tab transitions, reduced-motion handling, browser back/forward support, active-tab styling.
- Instagram-inspired profile presentation with editable bio/avatar/name, privacy state, post/follower/following counts, follower/following lists, post/Reel grid, privacy-aware public profile previews and shareable profile deep links.
- Dedicated private-profile follow requests with a separate inbox, accept/decline workflow, rate limiting and block checks.
- Direct-message request inbox with rate-limited sending, accept/decline, direct-room creation and E2EE-aware initial-message handling.
- In-app social activity notifications for follows, follow requests, friend requests, DM requests, likes, comments/replies and story reactions.
- DM push notification support added to the branch Edge Function source; it is not yet deployed.
- Fifteen new social feature/security migrations are tracked in the app migration directory with version prefixes matching the live database ledger, including privacy-aware profile counters, social notifications, and DM requests.
- Nested comments/replies, clickable hashtag filters and @mention profile navigation.
- Simplified sign-in and account creation with name/email/password validation, confirm-password check, confirmation resend, password reset, inline error/success feedback and friendly invalid-credential messaging.
- Signup display names saved by the auth-user profile trigger; session bootstrap deduplicated and stale user state cleared on sign-out.
- Direct/group call media and Realtime channels cleaned up when the user signs out.
- Public-account follow/unfollow; private accounts continue using the existing friend-request approval flow.
- Friends list online/offline indicators using the existing privacy-aware private Realtime presence channels and last-seen data.
- Social feed client for image/video posts, likes, comments, saves, sharing, and post audience selection.
- 24-hour stories with media upload, audience selection, viewer, views and reactions.
- Reels feed surface using vertical video posts.
- Close Friends list management and Close Friends story audience.
- Private social Storage bucket and RLS policies for posts, follows, comments, likes, saves, stories, story views/reactions, and Close Friends.
- Private-room create/join controls, invite-code display/copy, and server-enforced maximum of two owned private rooms.
- Push-notification event replay guard and refreshed PWA service-worker cache.

## Live backend rollout

Applied successfully to Supabase (81 ledger entries; 52 tracked migration files match the live ledger):

1. `social_feed_stories_reels`
2. `private_room_owner_limit`
3. `push_notification_idempotency`
4. `social_foreign_key_indexes`

Verified: 9 social tables, 24 social RLS policies, private `social-media` bucket, 3 Storage policies, 7 new foreign-key indexes, and restricted push-event RPC permissions.

Edge Functions: `push-notify` ACTIVE version 4; `turn-credentials` ACTIVE version 1.

## Verified chat and call backend controls

- Chat message read/insert/update/delete policies restrict access to authenticated members of the relevant room.
- Room and room-membership reads are restricted to current room members; room membership changes use protected RPCs.
- Private Realtime policies restrict direct/group chat and call signalling to members of the room; presence has separate privacy checks.
- Four chat-related tables are included in the Supabase Realtime publication.
- Supabase project reports `ACTIVE_HEALTHY`.

## Remaining provider setup and QA

- Add `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` to Supabase Edge Function secrets; then test an authenticated push notification.
- Confirm `TURN_KEY_ID` and `TURN_KEY_API_TOKEN` are configured; then test an authenticated call setup.
- Enable leaked-password protection in Supabase Auth.
- Run authenticated two-account tests for sign-up, email confirmation/resend, sign-in, password reset, chat text/media/realtime, direct/group calls, feed, follows, stories, reels, room cap, and privacy rules.
- Complete iOS Safari and Android Chrome QA, offline/PWA checks, accessibility, and performance testing.

## Not yet implemented / not yet verified

- Story highlights/archive and richer story navigation/viewer controls.
- Post tagging, discovery ranking and comment moderation.
- DM push notification code is in the repair branch, but the deployed Edge Function remains v4 until the final rollout; VAPID secrets must be configured before delivery can be tested.
- Cloudflare TURN provider secrets and authenticated call setup still need verification; calls currently have a STUN fallback, which is not a guarantee that every NAT/network can connect.
- Leaked-password protection remains disabled in Supabase Auth.
- Authenticated two-account tests for feed, stories, reels, follows, private follow requests, DM requests, comments/replies, likes, saves, private media and private-room limits.
- iOS Safari, Android Chrome, offline/PWA, accessibility, performance and real load testing.

## Release gate

Do not merge into `main` or deploy the production Vercel alias until preview build and authenticated multi-account QA pass, and the user explicitly asks for production deployment.
