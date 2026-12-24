-- Members have equal permissions in this first shared-household version.
create function private.inventory_member_names(p_household uuid) returns table(user_id uuid, display_name text) language plpgsql stable security definer set search_path='' as $$
begin
 if not private.inventory_member(p_household) then raise exception 'Sem acesso'; end if;
 return query select m.user_id, coalesce(nullif(left(btrim(u.raw_user_meta_data->>'full_name'),100),''), 'Membro') from public.household_members m join auth.users u on u.id=m.user_id where m.household_id=p_household order by 2,1;
end $$;
create function private.remove_inventory_member(p_household uuid,p_user uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or p_household is null or p_user is null then raise exception 'Dados inválidos'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('members:' || p_household::text,0));
 if not private.inventory_member(p_household) then raise exception 'Sem acesso'; end if;
 if exists(select 1 from public.household_members where household_id=p_household and user_id=p_user) then
  if (select count(*) from public.household_members where household_id=p_household) <= 1 then raise exception 'A casa tem de manter um membro'; end if;
  delete from public.household_members where household_id=p_household and user_id=p_user;
 end if;
end $$;
revoke all on function private.inventory_member_names(uuid),private.remove_inventory_member(uuid,uuid) from public,anon;
grant execute on function private.inventory_member_names(uuid),private.remove_inventory_member(uuid,uuid) to authenticated;
create function public.inventory_member_names(p_household uuid) returns table(user_id uuid,display_name text) language sql security invoker set search_path='' as $$ select * from private.inventory_member_names(p_household) $$;
create function public.remove_inventory_member(p_household uuid,p_user uuid) returns void language sql security invoker set search_path='' as $$ select private.remove_inventory_member(p_household,p_user) $$;
revoke all on function public.inventory_member_names(uuid),public.remove_inventory_member(uuid,uuid) from public,anon;
grant execute on function public.inventory_member_names(uuid),public.remove_inventory_member(uuid,uuid) to authenticated;
