begin;
insert into auth.users(id) values ('ae000000-0000-0000-0000-000000000001'),('ae000000-0000-0000-0000-000000000002'),('ae000000-0000-0000-0000-000000000003');
insert into public.households(id,name) values ('ae000000-0000-0000-0000-000000000004','teste');
insert into public.household_members values ('ae000000-0000-0000-0000-000000000004','ae000000-0000-0000-0000-000000000001'),('ae000000-0000-0000-0000-000000000004','ae000000-0000-0000-0000-000000000002');
insert into public.inventory_items(id,household_id,name,unit,quantity) values ('ae000000-0000-0000-0000-000000000005','ae000000-0000-0000-0000-000000000004','Arroz','un',5);
set local role authenticated;
select set_config('request.jwt.claim.sub','ae000000-0000-0000-0000-000000000001',true);
select public.set_shopping_item('ae000000-0000-0000-0000-000000000004','ae000000-0000-0000-0000-000000000005',true,0,'ae000000-0000-0000-0000-000000000006');
select public.set_shopping_item('ae000000-0000-0000-0000-000000000004','ae000000-0000-0000-0000-000000000005',true,0,'ae000000-0000-0000-0000-000000000006');
select set_config('request.jwt.claim.sub','ae000000-0000-0000-0000-000000000002',true);
do $$ begin
 if not exists(select 1 from public.inventory_items where id='ae000000-0000-0000-0000-000000000005' and quantity=5 and manual_shopping) then raise exception 'request not shared or stock changed'; end if;
end $$;
select public.set_shopping_item('ae000000-0000-0000-0000-000000000004','ae000000-0000-0000-0000-000000000005',false,2,'ae000000-0000-0000-0000-000000000007');
select public.set_shopping_item('ae000000-0000-0000-0000-000000000004','ae000000-0000-0000-0000-000000000005',false,2,'ae000000-0000-0000-0000-000000000007');
do $$ begin
 if not exists(select 1 from public.inventory_items where id='ae000000-0000-0000-0000-000000000005' and quantity=7 and not manual_shopping) then raise exception 'purchase incorrect or duplicate'; end if;
 if public.resolve_pending_command('ae000000-0000-0000-0000-000000000007','ae000000-0000-0000-0000-000000000004','set_shopping_item') <> 'applied' then raise exception 'purchase not resolved'; end if;
 if public.resolve_pending_command('ae000000-0000-0000-0000-000000000008','ae000000-0000-0000-0000-000000000004','set_shopping_item') <> 'cancelled' then raise exception 'request not cancelled'; end if;
 begin perform public.set_shopping_item('ae000000-0000-0000-0000-000000000004','ae000000-0000-0000-0000-000000000005',true,0,'ae000000-0000-0000-0000-000000000008'); raise exception 'cancelled request executed'; exception when raise_exception then if sqlerrm='cancelled request executed' then raise; end if; end;
end $$;
select set_config('request.jwt.claim.sub','ae000000-0000-0000-0000-000000000003',true);
do $$ begin
 begin perform public.set_shopping_item('ae000000-0000-0000-0000-000000000004','ae000000-0000-0000-0000-000000000005',true,0,'ae000000-0000-0000-0000-000000000009'); raise exception 'unauthorized request'; exception when raise_exception then if sqlerrm='unauthorized request' then raise; end if; end;
end $$;
rollback;
