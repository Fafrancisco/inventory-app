begin;
insert into auth.users(id) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
insert into public.households(id,name) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Casa A');
insert into public.household_members values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
insert into public.inventory_items(id,household_id,name,quantity,unit) values ('cccccccc-cccc-cccc-cccc-cccccccccccc','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Arroz',2,'un');
set local role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',true);
select public.add_scanned_product('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','cccccccc-cccc-cccc-cccc-cccccccccccc','0000000000001','Arroz A','','1kg','10000000-0000-0000-0000-000000000001');
select public.add_scanned_product('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','cccccccc-cccc-cccc-cccc-cccccccccccc','0000000000001','Arroz A','','1kg','10000000-0000-0000-0000-000000000001');
select public.add_scanned_product('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','cccccccc-cccc-cccc-cccc-cccccccccccc','0000000000002','Arroz B','','500g','10000000-0000-0000-0000-000000000002');
do $$ begin
 if (select quantity from public.inventory_items where id='cccccccc-cccc-cccc-cccc-cccccccccccc')<>4 or (select sum(quantity) from public.household_products where item_id='cccccccc-cccc-cccc-cccc-cccccccccccc')<>2 then raise exception 'incorrect stock or retry'; end if;
end $$;
select public.adjust_inventory('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','cccccccc-cccc-cccc-cccc-cccccccccccc',-2,'20000000-0000-0000-0000-000000000001');
do $$ begin
 begin perform public.adjust_inventory('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','cccccccc-cccc-cccc-cccc-cccccccccccc',-1,'20000000-0000-0000-0000-000000000002'); raise exception 'generic adjustment consumed identified product'; exception when raise_exception then if sqlerrm='generic adjustment consumed identified product' then raise; end if; end;
 begin perform public.manage_inventory_item('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','cccccccc-cccc-cccc-cccc-cccccccccccc','Arroz',1,'kg','',false,'20000000-0000-0000-0000-000000000003'); raise exception 'changed unit with allocated stock'; exception when raise_exception then if sqlerrm='changed unit with allocated stock' then raise; end if; end;
end $$;
-- A generic movement identifier cannot be reinterpreted as a product scan.
select public.adjust_inventory('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','cccccccc-cccc-cccc-cccc-cccccccccccc',1,'25000000-0000-0000-0000-000000000001');
do $$ begin
 begin perform public.add_scanned_product('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','cccccccc-cccc-cccc-cccc-cccccccccccc','0000000000003','Arroz C','','1kg','25000000-0000-0000-0000-000000000001'); raise exception 'generic request reused for product'; exception when raise_exception then if sqlerrm='generic request reused for product' then raise; end if; end;
 if exists(select 1 from public.household_products where barcode='0000000000003') then raise exception 'product leaked after conflicting request'; end if;
end $$;
select public.adjust_inventory('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','cccccccc-cccc-cccc-cccc-cccccccccccc',-1,'25000000-0000-0000-0000-000000000002');
select public.adjust_product_stock('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','cccccccc-cccc-cccc-cccc-cccccccccccc','0000000000001',-1,'30000000-0000-0000-0000-000000000001');
select public.adjust_product_stock('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','cccccccc-cccc-cccc-cccc-cccccccccccc','0000000000001',-1,'30000000-0000-0000-0000-000000000001');
do $$ begin
 if (select quantity from public.inventory_items where id='cccccccc-cccc-cccc-cccc-cccccccccccc')<>1 or (select quantity from public.household_products where barcode='0000000000001')<>0 or (select quantity from public.household_products where barcode='0000000000002')<>1 then raise exception 'incorrect product stock or retry'; end if;
 begin perform public.adjust_product_stock('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','cccccccc-cccc-cccc-cccc-cccccccccccc','0000000000001',-1,'30000000-0000-0000-0000-000000000002'); raise exception 'negative product quantity accepted'; exception when raise_exception then if sqlerrm='negative product quantity accepted' then raise; end if; end;
 begin perform public.adjust_product_stock('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','cccccccc-cccc-cccc-cccc-cccccccccccc','0000000000002',-1,'30000000-0000-0000-0000-000000000001'); raise exception 'conflicting request reused'; exception when raise_exception then if sqlerrm='conflicting request reused' then raise; end if; end;
 begin perform public.adjust_inventory('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','cccccccc-cccc-cccc-cccc-cccccccccccc',-1,'30000000-0000-0000-0000-000000000001'); raise exception 'cross-kind request reused'; exception when raise_exception then if sqlerrm='cross-kind request reused' then raise; end if; end;
 begin update public.household_products set quantity=999; raise exception 'direct update accepted'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',true);
do $$ begin
 if exists(select 1 from public.household_products) then raise exception 'nonmember can read products'; end if;
 begin perform public.adjust_product_stock('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','cccccccc-cccc-cccc-cccc-cccccccccccc','0000000000002',-1,'40000000-0000-0000-0000-000000000001'); raise exception 'nonmember adjustment accepted'; exception when raise_exception then if sqlerrm='nonmember adjustment accepted' then raise; end if; end;
end $$;
rollback;
