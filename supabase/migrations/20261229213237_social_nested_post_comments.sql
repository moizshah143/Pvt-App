alter table public.social_post_comments add column if not exists parent_comment_id uuid;
create unique index if not exists social_post_comments_id_post_unique on public.social_post_comments(id,post_id);
do $$
begin
  if not exists(select 1 from pg_constraint where conname='social_post_comments_parent_same_post_fk' and conrelid='public.social_post_comments'::regclass) then
    alter table public.social_post_comments
      add constraint social_post_comments_parent_same_post_fk
      foreign key(parent_comment_id,post_id)
      references public.social_post_comments(id,post_id)
      on delete cascade;
  end if;
end $$;
create index if not exists social_post_comments_parent_created_idx
  on public.social_post_comments(post_id,parent_comment_id,created_at);
