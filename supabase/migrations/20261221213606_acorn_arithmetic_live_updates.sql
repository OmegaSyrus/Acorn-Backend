-- Acorn Arithmetic runs in Oregon. Leave existing families untouched.
alter table public.families alter column region set default 'us-west-2';

-- Parent records refresh on an upload. Only signed-in adults can read
-- these rows and uploads_read limits each adult to their own family.
do $$
begin
  if exists (select from pg_publication where pubname = 'supabase_realtime')
     and not exists (select from pg_publication_tables where pubname = 'supabase_realtime'
                     and schemaname = 'public' and tablename = 'uploads') then
    alter publication supabase_realtime add table public.uploads;
  end if;
end $$;

-- Each pairing gets an unrelated random topic. A broadcast is only a hint
-- to refetch via the device-authenticated API. Never broadcast a setting,
-- name, child ID, device ID, credential, or answer.
alter table public.devices add column settings_channel uuid not null default gen_random_uuid();

create function public.notify_acorn_limits() returns trigger
language plpgsql set search_path = '' as $$
declare
  channel uuid;
begin
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null then
    return new;
  end if;
  for channel in
    select distinct d.settings_channel
    from public.device_profiles p join public.devices d on d.id = p.dev
    join public.children c on c.id = p.child_id and c.family_id = d.family_id
    where p.child_id = new.child_id and d.game = new.game and d.removed_at is null and not p.guest
  loop
    perform realtime.send('{}'::jsonb, 'refresh', 'acorn:limits:' || channel::text, false);
  end loop;
  return new;
exception when others then
  -- Settings must still save if Realtime is unavailable. Tablets also poll.
  raise warning 'Acorn settings notification skipped (SQLSTATE %)', sqlstate;
  return new;
end $$;
revoke all on function public.notify_acorn_limits() from public, anon, authenticated;
create trigger acorn_limits_changed after insert or update on public.settings
  for each row when (new."by" = 'parent') execute function public.notify_acorn_limits();
