-- Run only against an isolated database after bootstrap and migration.
insert into auth.users(id) values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002'),('00000000-0000-0000-0000-000000000003');
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
select public.create_household('Casa','10000000-0000-0000-0000-000000000001') as hid \gset
select public.create_inventory_item(:'hid','Arroz',2,1,'kg','Despensa','20000000-0000-0000-0000-000000000001') as iid \gset
select public.create_inventory_invite(:'hid') as token \gset
select (public.adjust_inventory(:'hid',:'iid',-1,'30000000-0000-0000-0000-000000000001')).id as movement \gset
select (public.adjust_inventory(:'hid',:'iid',-1,'30000000-0000-0000-0000-000000000001')).id as repeated \gset
select set_config('test.hid',:'hid',false),set_config('test.iid',:'iid',false),set_config('test.token',:'token',false),set_config('test.movement',:'movement',false),set_config('test.repeated',:'repeated',false);
do $$ begin
 if current_setting('test.movement')<>current_setting('test.repeated') then raise exception 'retry returned a different movement'; end if;
 if (select quantity from public.inventory_items where id=current_setting('test.iid')::uuid)<>1 then raise exception 'retry changed stock twice'; end if;
 begin perform public.adjust_inventory(current_setting('test.hid')::uuid,current_setting('test.iid')::uuid,-2,'30000000-0000-0000-0000-000000000002'); raise exception 'negative stock accepted'; exception when raise_exception then if sqlerrm='negative stock accepted' then raise; end if; end;
 begin perform public.adjust_inventory(current_setting('test.hid')::uuid,current_setting('test.iid')::uuid,1,'30000000-0000-0000-0000-000000000001'); raise exception 'reused request accepted'; exception when raise_exception then if sqlerrm='reused request accepted' then raise; end if; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
do $$ begin
 if exists(select 1 from public.inventory_items) then raise exception 'other user can read inventory'; end if;
 begin perform public.adjust_inventory(current_setting('test.hid')::uuid,current_setting('test.iid')::uuid,1,'30000000-0000-0000-0000-000000000003'); raise exception 'unauthorized mutation accepted'; exception when raise_exception then if sqlerrm='unauthorized mutation accepted' then raise; end if; end;
end $$;
select public.accept_inventory_invite(current_setting('test.token'));
do $$ begin if (select count(*) from public.inventory_items)<>1 then raise exception 'member cannot read inventory'; end if; end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',false);
do $$ begin
 begin perform public.accept_inventory_invite(current_setting('test.token')); raise exception 'invite reused'; exception when raise_exception then if sqlerrm='invite reused' then raise; end if; end;
 if exists(select 1 from public.inventory_items) then raise exception 'nonmember can read inventory'; end if;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
select public.manage_inventory_item(current_setting('test.hid')::uuid,current_setting('test.iid')::uuid,'Arroz integral',2,'kg','Armário',false,'40000000-0000-0000-0000-000000000001');
select public.manage_inventory_item(current_setting('test.hid')::uuid,current_setting('test.iid')::uuid,'Arroz integral',2,'kg','Armário',false,'40000000-0000-0000-0000-000000000001');
do $$ begin if (select name from public.inventory_items where id=current_setting('test.iid')::uuid) <> 'Arroz integral' then raise exception 'edit failed'; end if; end $$;
select public.manage_inventory_item(current_setting('test.hid')::uuid,current_setting('test.iid')::uuid,null,null,null,null,true,'40000000-0000-0000-0000-000000000002');
select public.manage_inventory_item(current_setting('test.hid')::uuid,current_setting('test.iid')::uuid,null,null,null,null,true,'40000000-0000-0000-0000-000000000002');
do $$ begin
 if not exists(select 1 from public.inventory_movements where item_id=current_setting('test.iid')::uuid) then raise exception 'archive lost history'; end if;
 begin perform public.adjust_inventory(current_setting('test.hid')::uuid,current_setting('test.iid')::uuid,1,'30000000-0000-0000-0000-000000000004'); raise exception 'archived stock changed'; exception when raise_exception then if sqlerrm='archived stock changed' then raise; end if; end;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
do $$ begin
 if (select count(*) from public.inventory_member_names(current_setting('test.hid')::uuid))<>2 then raise exception 'member list incorrect'; end if;
end $$;
select public.remove_inventory_member(current_setting('test.hid')::uuid,'00000000-0000-0000-0000-000000000002');
do $$ begin
 begin perform public.remove_inventory_member(current_setting('test.hid')::uuid,'00000000-0000-0000-0000-000000000001'); raise exception 'last member removed'; exception when raise_exception then if sqlerrm='last member removed' then raise; end if; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
do $$ begin
 if exists(select 1 from public.inventory_items) then raise exception 'removed member still has access'; end if;
 begin perform public.inventory_member_names(current_setting('test.hid')::uuid); raise exception 'removed member can list members'; exception when raise_exception then if sqlerrm='removed member can list members' then raise; end if; end;
end $$;
reset role;
