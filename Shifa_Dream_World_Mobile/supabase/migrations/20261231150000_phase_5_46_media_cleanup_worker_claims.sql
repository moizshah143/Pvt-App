-- Phase 5.46: atomically claim cleanup work for a trusted service-role worker.
alter table public.chat_media_cleanup_queue
  add column if not exists claimed_at timestamptz,
  add column if not exists failed_permanently_at timestamptz;

create index if not exists chat_media_cleanup_queue_claim_idx
  on public.chat_media_cleanup_queue(queued_at)
  where processed_at is null and failed_permanently_at is null;

create or replace function public.claim_chat_media_cleanup_jobs(p_limit integer default 25)
returns table (
  id uuid,
  bucket_id text,
  object_path text,
  room_id uuid,
  message_id uuid,
  attempts integer
)
language plpgsql
security definer
set search_path=''
as $$
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' then
    raise exception 'Service role required';
  end if;

  return query
  with picked as (
    select q.id
    from public.chat_media_cleanup_queue q
    where q.processed_at is null
      and q.failed_permanently_at is null
      and (q.claimed_at is null or q.claimed_at < now() - interval '5 minutes')
      and q.attempts < 10
    order by q.queued_at
    for update skip locked
    limit greatest(1,least(coalesce(p_limit,25),100))
  ),
  claimed as (
    update public.chat_media_cleanup_queue q
    set claimed_at=now(), attempts=q.attempts+1
    from picked
    where q.id=picked.id
    returning q.id,q.bucket_id,q.object_path,q.room_id,q.message_id,q.attempts
  )
  select c.id,c.bucket_id,c.object_path,c.room_id,c.message_id,c.attempts
  from claimed c;
end;
$$;

revoke all on function public.claim_chat_media_cleanup_jobs(integer) from public,anon,authenticated;
grant execute on function public.claim_chat_media_cleanup_jobs(integer) to service_role;

grant select, update on public.chat_media_cleanup_queue to service_role;
