# Pvt App — Supabase Migration Reconciliation

Read-only reconciliation of the live Supabase migration ledger against the active migration files on `fix/full-repo-audit`.

- Project: `xarulqxfxyytusctiski`
- Live applied migration ledger entries: **86**
- Active migration files: **57**
- Exact filename-prefix matches: **57**
- Applied ledger entries without a matching active file: **29**
- Active files with versions not in the ledger: **0**
- Duplicate active version prefixes: **0**

A missing file means the exact applied SQL file is not present in this branch's active migration directory. It does **not** mean the corresponding database objects are absent from production. Do not regenerate or replay historical migrations based only on this list.

## Recovery attempt

The missing migration paths were checked against GitHub commit history and code search for this repository. No recoverable path history or indexed file contents were returned for those missing files. The two existing branches (`main`, `fix/full-repo-audit`, and `feature/instagram-social-upgrade`) do not contain those 29 SQL files. Recover them from a trusted original backup/archive if available; otherwise reconstruct only after a complete schema/RPC/policy/storage comparison against production and a disposable development database.

## Live ledger

| Version | Migration name | Active file |
|---|---|---|
| `20261211140048` | `eduvista_student_accounts_progress` | Missing from active folder |
| `20261228201844` | `create_private_chat_system` | Missing from active folder |
| `20261228201954` | `secure_chat_read_receipts` | Missing from active folder |
| `20261228202014` | `fix_chat_membership_rls` | Missing from active folder |
| `20261228202227` | `move_chat_rls_helper_to_private_schema` | Missing from active folder |
| `20261228202259` | `authorize_private_chat_realtime_channels` | Missing from active folder |
| `20261228202408` | `harden_chat_storage_path_policies` | Missing from active folder |
| `20261228211148` | `friends_profiles_and_requests` | Missing from active folder |
| `20261228211158` | `auto_create_social_profiles` | Missing from active folder |
| `20261228211206` | `social_avatar_storage_and_friend_removal` | Missing from active folder |
| `20261228211340` | `tighten_friend_request_updates` | Missing from active folder |
| `20261228211414` | `limit_profile_discovery_fields` | Missing from active folder |
| `20261228214742` | `add_private_chat_voice_messages` | Missing from active folder |
| `20261228214938` | `allow_audio_only_chat_messages` | Missing from active folder |
| `20261228220438` | `add_push_subscriptions` | Missing from active folder |
| `20261228220600` | `grant_push_subscription_access` | Missing from active folder |
| `20261228220658` | `fix_signup_duplicate_profile_trigger` | Missing from active folder |
| `20261228221319` | `phase_4_3_private_audio_call_signalling` | Missing from active folder |
| `20261228222327` | `add_private_chat_message_reactions` | Missing from active folder |
| `20261228222355` | `index_chat_message_reaction_user_id` | Missing from active folder |
| `20261228222727` | `add_private_chat_document_attachments` | Missing from active folder |
| `20261228222855` | `enable_realtime_chat_attachments` | Missing from active folder |
| `20261228222952` | `add_private_chat_drafts` | Missing from active folder |
| `20261228223012` | `add_missing_chat_and_social_fk_indexes` | Missing from active folder |
| `20261228223025` | `index_chat_drafts_by_user` | Missing from active folder |
| `20261228224100` | `group_threads_polls_tasks` | Missing from active folder |
| `20261228224147` | `group_thread_fk_and_task_status` | Missing from active folder |
| `20261229060552` | `add_private_message_reminders` | Missing from active folder |
| `20261229060825` | `phase_5_10_smart_notification_preferences` | Present |
| `20261229061027` | `phase_5_10_restrict_vip_contacts_to_friends` | Present |
| `20261229061447` | `phase_5_11_online_last_seen_privacy` | Present |
| `20261229061522` | `phase_5_11_isolate_private_presence_channels` | Missing from active folder |
| `20261229061713` | `phase_5_11_safe_presence_topic_authorization` | Present |
| `20261229063056` | `phase_5_16_account_deletion_requests` | Present |
| `20261229063222` | `phase_5_16_deletion_request_state_policy` | Present |
| `20261229063718` | `phase_5_17_offline_sync_idempotency_performance` | Present |
| `20261229063816` | `phase_5_18_optimize_rls_policy_evaluation` | Present |
| `20261229064429` | `phase_5_19_encrypted_backup_history` | Present |
| `20261229064738` | `phase_5_26_scheduled_messages` | Present |
| `20261229064813` | `phase_5_26_scheduled_message_delivery_policy` | Present |
| `20261229064838` | `phase_5_33_restrict_trigger_function_execution` | Present |
| `20261229065943` | `phase_5_21_encryption_peer_fingerprint_trust` | Present |
| `20261229070043` | `phase_5_21_encrypted_e2ee_key_recovery` | Present |
| `20261229071519` | `phase_5_25_group_ownership_transfer` | Present |
| `20261229071712` | `phase_5_26_group_roles_granular_permissions` | Present |
| `20261229071942` | `phase_5_27_group_message_moderation` | Present |
| `20261229072154` | `phase_5_28_user_safety_block_reports` | Present |
| `20261229072246` | `phase_5_28_anti_spam_rate_limits` | Present |
| `20261229072343` | `phase_5_29_help_feedback` | Present |
| `20261229073026` | `phase_5_31_foreign_key_indexes` | Present |
| `20261229074549` | `phase_5_38_fix_group_owner_and_vote_rls` | Present |
| `20261229074805` | `phase_5_39_restrict_expired_media_reads` | Present |
| `20261229074859` | `phase_5_37_internalize_group_permission_helper` | Present |
| `20261229074955` | `phase_5_40_enforce_private_profile_visibility` | Present |
| `20261229075040` | `phase_5_41_guard_friend_request_identity` | Present |
| `20261229075222` | `phase_5_42_pin_group_transfer_search_path` | Present |
| `20261229075607` | `phase_5_40_revoke_unsafe_client_privileges` | Present |
| `20261229075623` | `phase_5_40_harden_current_role_default_privileges` | Present |
| `20261229080436` | `pvt_app_expired_text_message_cleanup` | Present |
| `20261229182644` | `phase_5_41_atomic_rate_limits_and_social_search_guard` | Present |
| `20261229182733` | `phase_5_42_move_rate_limits_to_private_schema` | Present |
| `20261229182747` | `phase_5_43_atomic_window_rate_limit_helper` | Present |
| `20261229210634` | `social_feed_stories_reels` | Present |
| `20261229210636` | `private_room_owner_limit` | Present |
| `20261229210638` | `push_notification_idempotency` | Present |
| `20261229210741` | `social_foreign_key_indexes` | Present |
| `20261229213029` | `social_private_profile_follow_requests` | Present |
| `20261229213101` | `social_public_profile_preview_rpc` | Present |
| `20261229213237` | `social_nested_post_comments` | Present |
| `20261229213348` | `secure_social_follow_request_rpc` | Present |
| `20261229213434` | `list_private_profile_follow_requests` | Present |
| `20261229213613` | `index_nested_social_comment_parent_fk` | Present |
| `20261229213821` | `harden_private_follow_request_rate_and_block_checks` | Present |
| `20261229214434` | `privacy_aware_social_profile_counts` | Present |
| `20261229214757` | `social_in_app_notifications` | Present |
| `20261229214926` | `expand_social_activity_notification_events` | Present |
| `20261229215217` | `social_dm_message_request_inbox` | Present |
| `20261229215457` | `preserve_initial_dm_request_message` | Present |
| `20261229215540` | `support_dm_request_push_idempotency` | Present |
| `20261229215653` | `respect_e2ee_on_dm_request_accept` | Present |
| `20261229220403` | `use_signup_display_name_for_social_profile` | Present |
| `20261230105029` | `private_story_replies` | Present |
| `20261230114839` | `allow_longer_usernames_up_to_64_chars` | Present |
| `20261230114909` | `support_search_for_long_usernames` | Present |
| `20261230120607` | `add_private_safe_social_follow_lists` | Present |
| `20261230121809` | `whatsapp_message_receipts_and_realtime` | Present |

## Product scope warning

The live ledger includes `social_feed_stories_reels` (version `20261229210634`). The product scope explicitly excludes posts, reels, post likes/comments, and feed. Do not merge or deploy branch code that exposes those excluded features. Do not drop production schema or data as part of this reconciliation; isolate/disable excluded app surfaces and assess any shared story dependencies separately.

## Safety

- No production SQL was executed or applied during this reconciliation.
- No production rows, users, messages, or accounts were changed or deleted.
- Do not run `supabase db reset` against this project.
- Do not replay already-applied migrations.
- Do not merge this branch into `main` until the missing migration history, main-branch version collision, full branch diff, and excluded feed/reels implementation have been reviewed.
