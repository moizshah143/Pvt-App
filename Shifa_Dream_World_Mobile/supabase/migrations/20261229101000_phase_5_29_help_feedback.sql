create table if not exists public.app_feedback (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 category text not null check(category in ('bug','idea','account','safety','other')),
 subject text not null check(length(subject) between 4 and 120),
 message text not null check(length(message) between 10 and 3000),
 status text not null default 'received' check(status in ('received','reviewing','resolved','closed')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists app_feedback_user_created_idx on public.app_feedback(user_id,created_at desc);
alter table public.app_feedback enable row level security;
drop policy if exists "Users read own feedback" on public.app_feedback;
create policy "Users read own feedback" on public.app_feedback for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists "Users submit own feedback" on public.app_feedback;
create policy "Users submit own feedback" on public.app_feedback for insert to authenticated with check(user_id=(select auth.uid()) and status='received');
revoke all on public.app_feedback from anon,authenticated;
grant select,insert on public.app_feedback to authenticated;
create or replace function public.limit_app_feedback_submissions()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_count integer;
begin
 if new.user_id is distinct from auth.uid() then raise exception 'Invalid feedback owner'; end if;
 select count(*) into v_count from public.app_feedback where user_id=new.user_id and created_at>now()-interval '1 day';
 if v_count>=5 then raise exception 'Daily feedback limit reached. Try again tomorrow.'; end if;
 new.subject:=trim(new.subject);new.message:=trim(new.message);new.updated_at:=now();
 return new;
end; $$;
drop trigger if exists limit_app_feedback_submissions on public.app_feedback;
create trigger limit_app_feedback_submissions before insert on public.app_feedback for each row execute function public.limit_app_feedback_submissions();
revoke all on function public.limit_app_feedback_submissions() from public,anon,authenticated;