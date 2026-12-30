-- Private, short-form replies to active Stories only.
create table if not exists public.social_story_replies (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.social_stories(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists social_story_replies_story_created_idx
  on public.social_story_replies(story_id,created_at);
create index if not exists social_story_replies_sender_created_idx
  on public.social_story_replies(sender_id,created_at desc);
alter table public.social_story_replies enable row level security;
drop policy if exists "story replies visible to sender and story owner" on public.social_story_replies;
create policy "story replies visible to sender and story owner"
  on public.social_story_replies for select to authenticated
  using (
    sender_id = (select auth.uid())
    or exists (
      select 1 from public.social_stories s
      where s.id = story_id and s.user_id = (select auth.uid())
    )
  );
drop policy if exists "users reply to accessible active stories" on public.social_story_replies;
create policy "users reply to accessible active stories"
  on public.social_story_replies for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and exists (
      select 1 from public.social_stories s
      where s.id = story_id
        and s.user_id <> (select auth.uid())
        and s.expires_at > now()
        and private.can_view_social_story(s.id)
    )
  );
drop policy if exists "users delete own story replies" on public.social_story_replies;
create policy "users delete own story replies"
  on public.social_story_replies for delete to authenticated
  using (sender_id = (select auth.uid()));
grant select,insert,delete on public.social_story_replies to authenticated;
revoke all on public.social_story_replies from anon;
