create schema finance_lab;
revoke all on schema finance_lab from public,anon,authenticated;
grant usage on schema finance_lab to authenticated;
create table finance_lab.vaults(
 owner_id uuid primary key references auth.users(id) on delete cascade,
 rev bigint not null check (rev>0), sealed text not null check (octet_length(sealed) between 60 and 2000000)
);
alter table finance_lab.vaults enable row level security;
revoke all on finance_lab.vaults from public,anon,authenticated;
create function finance_lab.exchange(expected bigint, payload text) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); v bigint; box text; saved boolean:=false;
begin
 if u is null or auth.jwt()->'app_metadata'->>'provider' is distinct from 'google'
 or not exists(select from auth.sessions s where s.user_id=u and s.id=(auth.jwt()->>'session_id')::uuid and (s.not_after is null or s.not_after>now()))
 or not exists(select from house_lab.finance_grants g join house_lab.members m using(household_id,user_id) join public.household_members live using(household_id,user_id) where g.user_id=u and g.enabled)
 then raise insufficient_privilege using message='Access denied';end if;
 if payload is not null then
 if expected is null or expected<0 or octet_length(payload) not between 60 and 2000000 or length(payload)%2<>0 or payload ~ '[^a-f0-9]' then raise exception 'Invalid envelope';end if;
 perform pg_advisory_xact_lock(hashtextextended('personal-lab-'||u,0));
 end if;
 select rev,sealed into v,box from finance_lab.vaults where owner_id=u;
 v:=coalesce(v,0);
 if payload is not null and expected=v then
 v:=v+1;
 insert into finance_lab.vaults values(u,v,payload) on conflict(owner_id) do update set rev=excluded.rev,sealed=excluded.sealed;
 saved:=true;box:=null;
 end if;
 return jsonb_build_object('uid',u,'rev',v,'box',box,'saved',saved);
end $$;
revoke all on function finance_lab.exchange(bigint,text) from public,anon,authenticated;
grant execute on function finance_lab.exchange(bigint,text) to authenticated;
create function public.finance_lab_vault(expected bigint,payload text) returns jsonb language sql security invoker set search_path='' as $$select finance_lab.exchange(expected,payload)$$;
revoke all on function public.finance_lab_vault(bigint,text) from public,anon,authenticated;
grant execute on function public.finance_lab_vault(bigint,text) to authenticated;
