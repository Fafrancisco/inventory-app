begin;
insert into auth.users(id) values ('ab000000-0000-0000-0000-000000000001');
insert into public.households(id,name) values ('ab000000-0000-0000-0000-000000000002','teste');
insert into public.household_members values ('ab000000-0000-0000-0000-000000000002','ab000000-0000-0000-0000-000000000001');
insert into public.inventory_items(id,household_id,name,unit,quantity) values ('ab000000-0000-0000-0000-000000000003','ab000000-0000-0000-0000-000000000002','teste','un',1);
set local role authenticated;
select set_config('request.jwt.claim.sub','ab000000-0000-0000-0000-000000000001',true);
do $$ begin
 if public.resolve_pending_command('ab000000-0000-0000-0000-000000000004','ab000000-0000-0000-0000-000000000002','adjust_inventory') <> 'cancelled' then raise exception 'not cancelled'; end if;
 begin perform public.adjust_inventory('ab000000-0000-0000-0000-000000000002','ab000000-0000-0000-0000-000000000003',1,'ab000000-0000-0000-0000-000000000004'); raise exception 'cancelled command executed'; exception when raise_exception then if sqlerrm='cancelled command executed' then raise; end if; end;
 if (select quantity from public.inventory_items where id='ab000000-0000-0000-0000-000000000003') <> 1 then raise exception 'stock changed'; end if;
 perform public.adjust_inventory('ab000000-0000-0000-0000-000000000002','ab000000-0000-0000-0000-000000000003',1,'ab000000-0000-0000-0000-000000000005');
 if public.resolve_pending_command('ab000000-0000-0000-0000-000000000005','ab000000-0000-0000-0000-000000000002','adjust_inventory') <> 'applied' then raise exception 'not applied'; end if;
 if public.resolve_pending_command('ab000000-0000-0000-0000-000000000006',null,'create_household') <> 'cancelled' then raise exception 'household not cancelled'; end if;
 begin perform public.create_household('atrasado','ab000000-0000-0000-0000-000000000006'); raise exception 'cancelled household executed'; exception when raise_exception then if sqlerrm='cancelled household executed' then raise; end if; end;
 if public.resolve_pending_command('ab000000-0000-0000-0000-000000000006',null,'create_household') <> 'cancelled' then raise exception 'resolution not idempotent'; end if;
 begin perform public.resolve_pending_command('ab000000-0000-0000-0000-000000000006','ab000000-0000-0000-0000-000000000002','create_inventory_item'); raise exception 'request kind changed'; exception when raise_exception then if sqlerrm='request kind changed' then raise; end if; end;
end $$;
rollback;
