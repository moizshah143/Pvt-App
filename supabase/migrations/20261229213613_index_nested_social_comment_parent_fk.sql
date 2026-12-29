create index if not exists social_post_comments_parent_post_idx
  on public.social_post_comments(parent_comment_id,post_id);
