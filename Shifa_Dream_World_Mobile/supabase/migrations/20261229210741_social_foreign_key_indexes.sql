-- Cover the foreign-key access paths flagged after the social tables were created.
create index if not exists social_close_friends_member_idx
  on public.social_close_friends(member_id, owner_id);
create index if not exists social_post_comments_user_idx
  on public.social_post_comments(user_id, created_at desc);
create index if not exists social_post_likes_user_idx
  on public.social_post_likes(user_id, created_at desc);
create index if not exists social_saved_posts_post_idx
  on public.social_saved_posts(post_id, user_id);
create index if not exists social_stories_user_idx
  on public.social_stories(user_id, created_at desc);
create index if not exists social_story_reactions_user_idx
  on public.social_story_reactions(user_id, created_at desc);
create index if not exists push_notification_events_sender_idx
  on private.push_notification_events(sender_id, created_at desc);
