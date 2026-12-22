-- Original families retain their play history if a removed installation
-- joins another family. Its new owner gets an empty profile map.
create table acorn_private.previous_links (
  child_id text not null references public.children(id) on delete cascade,
  game text not null,
  dev text not null,
  profile text not null,
  primary key (child_id, game, dev, profile)
);
-- The family FK owns the lifetime of uploads. A transferred installation
-- must not erase a previous family's recordings when its new family leaves.
alter table public.uploads drop constraint uploads_dev_fkey;

-- One proposed and one approved cosmetic pack per installation and child.
create table acorn_private.art_packs (
  child_id text not null references public.children(id) on delete cascade,
  game text not null,
  dev text not null references public.devices(id) on delete cascade,
  owner_id uuid not null references public.adults(user_id) on delete cascade,
  token_hash text unique,
  expires_at timestamptz,
  pending jsonb,
  pending_until timestamptz,
  active jsonb,
  primary key (child_id, game, dev),
  check ((token_hash is null) = (expires_at is null)),
  check ((pending is null) = (pending_until is null))
);
create index art_packs_owner on acorn_private.art_packs(owner_id);
create index art_packs_dev on acorn_private.art_packs(dev);
alter table acorn_private.art_packs enable row level security;
alter table acorn_private.previous_links enable row level security;
revoke all on acorn_private.art_packs, acorn_private.previous_links from public, anon, authenticated;

create function acorn_private.drop_art_packs() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_table_name = 'device_profiles' then
    delete from acorn_private.art_packs where child_id = old.child_id and dev = old.dev;
  elsif tg_table_name = 'devices' then
    delete from acorn_private.art_packs where dev = old.id;
  else
    delete from acorn_private.art_packs where owner_id = old.user_id;
  end if;
  return null;
end;
$$;
revoke all on function acorn_private.drop_art_packs() from public, anon, authenticated;
create trigger drop_pack_on_unlink after update of child_id on public.device_profiles
  for each row when (old.child_id is distinct from new.child_id) execute function acorn_private.drop_art_packs();
create trigger drop_pack_on_delete after delete on public.device_profiles
  for each row execute function acorn_private.drop_art_packs();
create trigger drop_pack_on_device_change after update of removed_at, family_id, game, token_hash on public.devices
  for each row when (old.removed_at is distinct from new.removed_at or old.family_id <> new.family_id
    or old.game <> new.game or old.token_hash is distinct from new.token_hash) execute function acorn_private.drop_art_packs();
create trigger drop_pack_on_role_change after update of role, family_id on public.adults
  for each row when (old.role <> new.role or old.family_id <> new.family_id) execute function acorn_private.drop_art_packs();
