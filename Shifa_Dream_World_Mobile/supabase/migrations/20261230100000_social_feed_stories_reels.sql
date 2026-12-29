-- Pvt App social layer: follows, feed posts, reels, stories, reactions and saves.
-- Apply only when the user explicitly authorizes the deployment/database rollout.

create table if not exists public.social_follows (
  follower_id uuid not null references auth.users(id) on delete cascade,
  following_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  constraint social_follows_no_self check (follower_id <> following_id)
);

create table if not exists public.social_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  caption text not null default '' check (char_length(caption) <= 2200),
  media_path text not null,
  media_type text not null check (media_type in ('image','video')),
  is_reel boolean not null default false,
  visibility text not null default 'public' check (visibility in ('public','followers','friends')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint social_posts_media_path_not_blank check (length(btrim(media_path)) > 0)
);

create table if not exists public.social_post_likes (
  post_id uuid not null references public.social_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id,user_id)
);

create table if not exists public.social_post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.social_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1200),
  created_at timestamptz not null default now(),
  edited_at timestamptz
);

create table if not exists public.social_saved_posts (
  user_id uuid not null references auth.users(id) on delete cascade,
  post_id uuid not null references public.social_posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id,post_id)
);

create table if not exists public.social_close_friends (
  owner_id uuid not null references auth.users(id) on delete cascade,
  member_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner_id,member_id),
  constraint social_close_friends_no_self check (owner_id <> member_id)
);

create table if not exists public.social_stories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  media_path text not null,
  media_type text not null check (media_type in ('image','video')),
  caption text not null default '' check (char_length(caption) <= 300),
  audience text not null default 'everyone' check (audience in ('everyone','friends','close_friends')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  constraint social_stories_media_path_not_blank check (length(btrim(media_path)) > 0),
  constraint social_stories_expiry_window check (expires_at > created_at and expires_at <= created_at + interval '25 hours')
);

create table if not exists public.social_story_views (
  story_id uuid not null references public.social_stories(id) on delete cascade,
  viewer_id uuid not null references auth.users(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (story_id,viewer_id)
);

create table if not exists public.social_story_reactions (
  story_id uuid not null references public.social_stories(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  reaction text not null check (reaction in ('❤️','😍','😂','😮','👏','🔥')),
  created_at timestamptz not null default now(),
  primary key (story_id,user_id)
);

create index if not exists social_follows_following_idx on public.social_follows(following_id,created_at desc);
create index if not exists social_posts_feed_idx on public.social_posts(created_at desc) where is_reel = false;
create index if not exists social_posts_reels_idx on public.social_posts(created_at desc) where is_reel = true;
create index if not exists social_posts_user_idx on public.social_posts(user_id,created_at desc);
create index if not exists social_post_comments_post_idx on public.social_post_comments(post_id,created_at);
create index if not exists social_stories_active_idx on public.social_stories(expires_at,created_at desc);
create index if not exists social_story_views_viewer_idx on public.social_story_views(viewer_id,viewed_at desc);

create or replace function private.can_view_social_content(p_owner uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.user_id = p_owner
      and (
        p.user_id = (select auth.uid())
        or coalesce(p.is_private,true) = false
        or exists (
          select 1 from public.social_follows f
          where f.follower_id = (select auth.uid())
            and f.following_id = p_owner
        )
        or exists (
          select 1 from public.friendships fr
          where fr.user_low = least((select auth.uid()),p_owner)
            and fr.user_high = greatest((select auth.uid()),p_owner)
        )
      )
  );
$$;

revoke all on function private.can_view_social_content(uuid) from public, anon;
grant execute on function private.can_view_social_content(uuid) to authenticated;

create or replace function private.can_view_social_post(p_post_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.social_posts p
    where p.id = p_post_id
      and private.can_view_social_content(p.user_id)
      and (
        p.user_id = (select auth.uid())
        or p.visibility = 'public'
        or (p.visibility = 'followers' and exists (
          select 1 from public.social_follows f
          where f.follower_id = (select auth.uid()) and f.following_id = p.user_id
        ))
        or (p.visibility = 'friends' and exists (
          select 1 from public.friendships fr
          where fr.user_low = least((select auth.uid()),p.user_id)
            and fr.user_high = greatest((select auth.uid()),p.user_id)
        ))
      )
  );
$$;

create or replace function private.can_view_social_story(p_story_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.social_stories s
    where s.id = p_story_id
      and s.expires_at > now()
      and private.can_view_social_content(s.user_id)
      and (
        s.user_id = (select auth.uid())
        or s.audience = 'everyone'
        or (s.audience = 'friends' and exists (
          select 1 from public.friendships fr
          where fr.user_low = least((select auth.uid()),s.user_id)
            and fr.user_high = greatest((select auth.uid()),s.user_id)
        ))
        or (s.audience = 'close_friends' and exists (
          select 1 from public.social_close_friends cf
          where cf.owner_id = s.user_id and cf.member_id = (select auth.uid())
        ))
      )
  );
$$;

revoke all on function private.can_view_social_post(uuid),private.can_view_social_story(uuid) from public, anon;
grant execute on function private.can_view_social_post(uuid),private.can_view_social_story(uuid) to authenticated;

alter table public.social_follows enable row level security;
alter table public.social_posts enable row level security;
alter table public.social_post_likes enable row level security;
alter table public.social_post_comments enable row level security;
alter table public.social_saved_posts enable row level security;
alter table public.social_stories enable row level security;
alter table public.social_close_friends enable row level security;
alter table public.social_story_views enable row level security;
alter table public.social_story_reactions enable row level security;

drop policy if exists "social follows visible to either party" on public.social_follows;
create policy "social follows visible to either party" on public.social_follows
for select to authenticated
using (follower_id = (select auth.uid()) or following_id = (select auth.uid()));

drop policy if exists "users follow eligible profiles" on public.social_follows;
create policy "users follow eligible profiles" on public.social_follows
for insert to authenticated
with check (
  follower_id = (select auth.uid())
  and follower_id <> following_id
  and exists (
    select 1 from public.profiles p
    where p.user_id = following_id and coalesce(p.is_private,true) = false
  )
);

drop policy if exists "users unfollow themselves" on public.social_follows;
create policy "users unfollow themselves" on public.social_follows
for delete to authenticated
using (follower_id = (select auth.uid()));

drop policy if exists "social posts visible by audience" on public.social_posts;
create policy "social posts visible by audience" on public.social_posts
for select to authenticated
using (private.can_view_social_post(id));

drop policy if exists "users create own social posts" on public.social_posts;
create policy "users create own social posts" on public.social_posts
for insert to authenticated
with check (user_id = (select auth.uid()) and split_part(media_path,'/',1) = (select auth.uid())::text);

drop policy if exists "users update own social posts" on public.social_posts;
create policy "users update own social posts" on public.social_posts
for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()) and split_part(media_path,'/',1) = (select auth.uid())::text);

drop policy if exists "users delete own social posts" on public.social_posts;
create policy "users delete own social posts" on public.social_posts
for delete to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "likes visible with their post" on public.social_post_likes;
create policy "likes visible with their post" on public.social_post_likes
for select to authenticated
using (exists (
  select 1 from public.social_posts p
  where p.id = post_id and private.can_view_social_post(p.id)
));

drop policy if exists "users like visible posts" on public.social_post_likes;
create policy "users like visible posts" on public.social_post_likes
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and private.can_view_social_post(post_id)
);

drop policy if exists "users remove own likes" on public.social_post_likes;
create policy "users remove own likes" on public.social_post_likes
for delete to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "comments visible with their post" on public.social_post_comments;
create policy "comments visible with their post" on public.social_post_comments
for select to authenticated
using (private.can_view_social_post(post_id));

drop policy if exists "users comment on visible posts" on public.social_post_comments;
create policy "users comment on visible posts" on public.social_post_comments
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and private.can_view_social_post(post_id)
);

drop policy if exists "users edit own comments" on public.social_post_comments;
create policy "users edit own comments" on public.social_post_comments
for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

drop policy if exists "users delete own comments" on public.social_post_comments;
create policy "users delete own comments" on public.social_post_comments
for delete to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "users manage own saved posts" on public.social_saved_posts;
create policy "users manage own saved posts" on public.social_saved_posts
for all to authenticated
using (user_id = (select auth.uid()))
with check (
  user_id = (select auth.uid())
  and exists (select 1 from public.social_posts p where p.id = post_id and private.can_view_social_post(p.id))
);

drop policy if exists "users manage their close friends list" on public.social_close_friends;
create policy "users manage their close friends list" on public.social_close_friends
for all to authenticated
using (owner_id = (select auth.uid()))
with check (
  owner_id = (select auth.uid())
  and owner_id <> member_id
  and exists (
    select 1 from public.friendships fr
    where fr.user_low = least((select auth.uid()),member_id)
      and fr.user_high = greatest((select auth.uid()),member_id)
  )
);

drop policy if exists "active stories visible to selected audience" on public.social_stories;
create policy "active stories visible to selected audience" on public.social_stories
for select to authenticated
using (private.can_view_social_story(id));

drop policy if exists "users create own stories" on public.social_stories;
create policy "users create own stories" on public.social_stories
for insert to authenticated
with check (user_id = (select auth.uid()) and split_part(media_path,'/',1) = (select auth.uid())::text);

drop policy if exists "users delete own stories" on public.social_stories;
create policy "users delete own stories" on public.social_stories
for delete to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "story views visible to owner and viewer" on public.social_story_views;
create policy "story views visible to owner and viewer" on public.social_story_views
for select to authenticated
using (
  viewer_id = (select auth.uid())
  or exists (select 1 from public.social_stories s where s.id = story_id and s.user_id = (select auth.uid()))
);

drop policy if exists "users view accessible stories" on public.social_story_views;
create policy "users view accessible stories" on public.social_story_views
for insert to authenticated
with check (
  viewer_id = (select auth.uid())
  and private.can_view_social_story(story_id)
);

drop policy if exists "story reactions visible to story owner and reactor" on public.social_story_reactions;
create policy "story reactions visible to story owner and reactor" on public.social_story_reactions
for select to authenticated
using (
  user_id = (select auth.uid())
  or exists (select 1 from public.social_stories s where s.id = story_id and s.user_id = (select auth.uid()))
);

drop policy if exists "users react to accessible stories" on public.social_story_reactions;
create policy "users react to accessible stories" on public.social_story_reactions
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and private.can_view_social_story(story_id)
);

drop policy if exists "users remove own story reactions" on public.social_story_reactions;
create policy "users remove own story reactions" on public.social_story_reactions
for delete to authenticated
using (user_id = (select auth.uid()));

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('social-media','social-media',false,52428800,array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm'])
on conflict (id) do nothing;

drop policy if exists "social media owner uploads" on storage.objects;
create policy "social media owner uploads" on storage.objects
for insert to authenticated
with check (bucket_id = 'social-media' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "social media readable by permitted viewers" on storage.objects;
create policy "social media readable by permitted viewers" on storage.objects
for select to authenticated
using (
  bucket_id = 'social-media'
  and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or exists (
      select 1 from public.social_posts p
      where p.media_path = name and private.can_view_social_post(p.id)
    )
    or exists (
      select 1 from public.social_stories s
      where s.media_path = name and private.can_view_social_story(s.id)
    )
  )
);

drop policy if exists "social media owner deletes" on storage.objects;
create policy "social media owner deletes" on storage.objects
for delete to authenticated
using (bucket_id = 'social-media' and (storage.foldername(name))[1] = (select auth.uid())::text);

grant select,insert,update,delete on public.social_follows,public.social_posts,public.social_post_likes,public.social_post_comments,public.social_saved_posts,public.social_stories,public.social_story_views,public.social_story_reactions,public.social_close_friends to authenticated;
revoke all on public.social_follows,public.social_posts,public.social_post_likes,public.social_post_comments,public.social_saved_posts,public.social_stories,public.social_story_views,public.social_story_reactions,public.social_close_friends from anon;
