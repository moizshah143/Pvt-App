-- Private one-to-one call history. Both participants may read the record;
-- only the initiating caller creates and updates it.
create table if not exists public.chat_call_logs (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.chat_rooms(id) on delete cascade,
  caller_id uuid not null references auth.users(id) on delete cascade,
  callee_id uuid not null references auth.users(id) on delete cascade,
  call_type text not null check (call_type in ('audio','video')),
  status text not null default 'ringing' check (status in ('ringing','completed','missed','declined','failed','cancelled')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  created_at timestamptz not null default now(),
  constraint chat_call_logs_distinct_participants check (caller_id <> callee_id)
);

create index if not exists chat_call_logs_caller_created_idx
  on public.chat_call_logs (caller_id, created_at desc);
create index if not exists chat_call_logs_callee_created_idx
  on public.chat_call_logs (callee_id, created_at desc);

alter table public.chat_call_logs enable row level security;

drop policy if exists "Participants can read call history" on public.chat_call_logs;
create policy "Participants can read call history"
  on public.chat_call_logs for select to authenticated
  using (auth.uid() = caller_id or auth.uid() = callee_id);

drop policy if exists "Room caller can create call history" on public.chat_call_logs;
create policy "Room caller can create call history"
  on public.chat_call_logs for insert to authenticated
  with check (
    auth.uid() = caller_id
    and exists (
      select 1
      from public.chat_rooms cr
      where cr.id = chat_call_logs.room_id
        and cr.room_type = 'direct'
        and (
          (cr.direct_user_low = chat_call_logs.caller_id and cr.direct_user_high = chat_call_logs.callee_id)
          or
          (cr.direct_user_low = chat_call_logs.callee_id and cr.direct_user_high = chat_call_logs.caller_id)
        )
    )
    and exists (
      select 1 from public.room_members rm
      where rm.room_id = chat_call_logs.room_id and rm.user_id = auth.uid()
    )
    and exists (
      select 1 from public.room_members rm
      where rm.room_id = chat_call_logs.room_id and rm.user_id = chat_call_logs.callee_id
    )
  );

drop policy if exists "Caller can update own call history" on public.chat_call_logs;
create policy "Caller can update own call history"
  on public.chat_call_logs for update to authenticated
  using (auth.uid() = caller_id)
  with check (auth.uid() = caller_id);

revoke all on public.chat_call_logs from anon;
grant select, insert on public.chat_call_logs to authenticated;
grant update (status, ended_at, duration_seconds) on public.chat_call_logs to authenticated;
