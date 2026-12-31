begin;
insert into auth.users(id) values ('dd100000-0000-0000-0000-000000000001'),('dd100000-0000-0000-0000-000000000002');
set local role authenticated;
select set_config('request.jwt.claim.sub','dd100000-0000-0000-0000-000000000001',true);
do $$
declare h uuid:=public.create_household('Teste',gen_random_uuid());
begin
 insert into public.household_locations values(h,'Arca da arrecadação');
 assert exists(select from public.household_locations where household_id=h);
 assert exists(select from public.inventory_versions where household_id=h);
 assert not exists(select from public.inventory_items where household_id=h);
 begin insert into public.household_locations values(h,'ARCA DA ARRECADACAO'); assert false;
 exception when unique_violation then null;end;
 begin insert into public.household_locations values(h,'  '); assert false;
 exception when check_violation then null;end;
 perform set_config('request.jwt.claim.sub','dd100000-0000-0000-0000-000000000002',true);
 assert not exists(select from public.household_locations where household_id=h);
 begin insert into public.household_locations values(h,'Outra'); assert false;
 exception when insufficient_privilege then null;end;
end $$;
rollback;
