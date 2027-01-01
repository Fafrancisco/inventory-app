-- Isolated PostgreSQL lab only. No Supabase migration or production endpoint.
begin;
create schema house_lab;
revoke all on schema house_lab from public;
grant usage on schema house_lab to authenticated;
create table house_lab.modules (
  household_id uuid primary key references public.households(id) on delete cascade,
  finance boolean not null default false
);
create table house_lab.grants (
  household_id uuid, user_id uuid,
  primary key (household_id,user_id),
  foreign key (household_id,user_id) references public.household_members(household_id,user_id) on delete cascade
);
-- Provisioned by the trusted operator after a verified login. A session is
-- never inferred from the household role or from a client-supplied device ID.
create table house_lab.devices (
  session_id uuid primary key, household_id uuid not null, user_id uuid not null,
  label text not null check(length(label) between 1 and 60),
  valid_until timestamptz not null, revoked_at timestamptz,
  foreign key (household_id,user_id) references house_lab.grants on delete cascade
);
create table house_lab.events (
  id bigint generated always as identity primary key,
  at_time timestamptz not null default now(), actor uuid, household_id uuid,
  action text not null, session_id uuid
);
create table house_lab.vault (
  household_id uuid primary key references house_lab.modules on delete cascade,
  ciphertext bytea not null
);
revoke all on all tables in schema house_lab from public,anon,authenticated;
alter table house_lab.modules enable row level security;
alter table house_lab.grants enable row level security;
alter table house_lab.devices enable row level security;
alter table house_lab.events enable row level security;
alter table house_lab.vault enable row level security;

create function house_lab.can_read(h uuid) returns boolean language sql stable
security definer set search_path='' as $$
  select exists (
    select 1 from house_lab.devices d join house_lab.modules m using(household_id)
    where m.finance and d.household_id=h and d.user_id=auth.uid()
    and d.session_id::text=auth.jwt()->>'session_id'
    and auth.jwt()->>'aal'='aal2'
    and d.valid_until>now() and d.revoked_at is null
  )
$$;
create policy read_scoped on house_lab.vault for select to authenticated
using (house_lab.can_read(household_id));
grant select on house_lab.vault to authenticated;

create policy own_devices on house_lab.devices for select to authenticated
using(user_id=auth.uid() and auth.jwt()->>'aal'='aal2' and house_lab.can_read(household_id));
grant select on house_lab.devices to authenticated;
create policy own_history on house_lab.events for select to authenticated
using(actor=auth.uid() and house_lab.can_read(household_id));
grant select on house_lab.events to authenticated;

create function house_lab.revoke_device(target uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare h uuid;
begin
  update house_lab.devices set revoked_at=now()
    where session_id=target and user_id=auth.uid() and revoked_at is null
      and house_lab.can_read(household_id)
    returning household_id into h;
  insert into house_lab.events(actor,household_id,action,session_id)
    values(auth.uid(),h,case when h is null then 'revoke_denied' else 'revoked' end,target);
  return h is not null;
end
$$;
create function house_lab.audit_change() returns trigger language plpgsql
security definer set search_path='' as $$
begin
  insert into house_lab.events(actor,household_id,action,session_id)
    values(auth.uid(),coalesce(new.household_id,old.household_id),tg_table_name||'_'||tg_op,null);
  return null;
end
$$;
create trigger policy_change after insert or update or delete on house_lab.modules
for each row execute function house_lab.audit_change();
create trigger access_change after insert or delete on house_lab.grants
for each row execute function house_lab.audit_change();
create trigger enrollment after insert on house_lab.devices
for each row execute function house_lab.audit_change();
revoke all on all functions in schema house_lab from public,anon,authenticated;
grant execute on function house_lab.can_read(uuid),house_lab.revoke_device(uuid) to authenticated;
commit;
