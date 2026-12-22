-- Server-only capabilities. No PostgREST access, even to the issuing parent.
create schema if not exists acorn_private;
revoke all on schema acorn_private from public, anon, authenticated;
create table acorn_private.goal_access (
  child_id text not null references public.children(id) on delete cascade,
  game text not null check (game ~ '^[a-z][a-z0-9-]{1,31}$'),
  owner_id uuid not null references public.adults(user_id) on delete cascade,
  token_hash text not null unique,
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  primary key (child_id, game),
  check (expires_at > issued_at and expires_at <= issued_at + interval '168 hours')
);
create index goal_access_owner on acorn_private.goal_access(owner_id);
create index goal_access_expiry on acorn_private.goal_access(expires_at);
alter table acorn_private.goal_access enable row level security;
revoke all on acorn_private.goal_access from public, anon, authenticated;

-- Do not resurrect an old approval if a profile or tablet is later relinked.
create function acorn_private.drop_goal_access() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_table_name = 'device_profiles' then
    delete from acorn_private.goal_access g using public.devices d
      where d.id = old.dev and g.game = d.game and g.child_id = old.child_id;
  elsif tg_table_name = 'devices' then
    delete from acorn_private.goal_access g using public.device_profiles p
      where p.dev = old.id and g.game = old.game and g.child_id = p.child_id;
  else
    delete from acorn_private.goal_access where owner_id = old.user_id;
  end if;
  return null;
end;
$$;
revoke all on function acorn_private.drop_goal_access() from public, anon, authenticated;
create trigger revoke_goal_on_unlink after update of child_id on public.device_profiles
  for each row when (old.child_id is distinct from new.child_id)
  execute function acorn_private.drop_goal_access();
create trigger revoke_goal_on_profile_delete after delete on public.device_profiles
  for each row execute function acorn_private.drop_goal_access();
create trigger revoke_goal_on_tablet_change after update of removed_at, family_id, game, token_hash on public.devices
  for each row when (old.removed_at is distinct from new.removed_at or old.family_id <> new.family_id
    or old.game <> new.game or old.token_hash is distinct from new.token_hash)
  execute function acorn_private.drop_goal_access();
create trigger revoke_goal_on_role_change after update of role, family_id on public.adults
  for each row when (old.role <> new.role or old.family_id <> new.family_id)
  execute function acorn_private.drop_goal_access();
