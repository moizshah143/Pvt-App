# Pvt App — Social Upgrade Progress

Working branch: `fix/full-repo-audit` (based on `feature/instagram-social-upgrade`)

Production deployment and production database are intentionally unchanged. Do not deploy or apply the migration until the user explicitly asks.

## Implemented on this branch

- Five-tab navigation: Home, Explore, Reels, Chats, Profile.
- Smoother tab transitions, reduced-motion handling, browser back/forward support, active-tab styling.
- Instagram-inspired profile presentation with editable bio/avatar/name, privacy state, post/follower/following counts, follower/following lists, and post/Reel grid.
- Public-account follow/unfollow; private accounts continue using the existing friend-request approval flow.
- Friends list online/offline indicators using the existing privacy-aware private Realtime presence channels and last-seen data. Presence subscriptions are capped at 20 to avoid excessive connections.
- Social feed client for image/video posts, likes, comments, saves, sharing, and post audience selection.
- 24-hour stories with media upload, audience selection, viewer, views and reactions.
- Reels feed surface using vertical video posts.
- Close Friends list management and Close Friends story audience.
- Private social media storage bucket and RLS migration prepared for posts, follows, comments, likes, saves, stories, story views/reactions, and Close Friends.
- Service-worker cache includes the new feed module.
- Private-room create/join controls and invite-code sharing are restored in the chat inbox. The new backend owner-limit migration is prepared but not applied.

## Not yet complete

- Public profile viewing for other accounts and profile deep links.
- Follow-request workflow for private profiles (existing friend requests remain the private-profile approval path).
- Full comment threads, nested replies, comment moderation and post tagging.
- Story highlights/archive, story progress/next/previous navigation and richer viewer controls.
- Explore discovery/search ranking, hashtags, mentions and tagged-post workflows.
- DM message requests, priority/general inbox, and expanded inbox management.
- Notifications for follows, likes, comments, story reactions and mentions.
- More complete Reels interactions and feed ranking.
- Accessibility, security, database-policy, realtime and multi-account tests.
- Browser/device QA on current Android and iOS devices.

## Repository audit update

- The repository audit and repair notes are in `REPO_AUDIT_REPORT.md`.
- 23 migration filenames were aligned to the connected database's applied version IDs; 10 other tracked applied migrations already matched.
- Seven superseded bundled migration scripts were moved to `supabase/legacy-migrations/` to prevent accidental replay of older function/policy definitions.
- The social feed, private-room owner-limit, and push-notification idempotency migrations remain pending. None has been applied to the live database.

## Rollout gate

1. Review the SQL migration and frontend implementation together.
2. Apply the migration only after explicit user approval to begin rollout.
3. Run Supabase security/performance checks and verify RLS/media audience enforcement.
4. Run authenticated multi-account functional tests.
5. Build and test a preview deployment without changing production alias.
6. Deploy production only after the user explicitly says to deploy.
