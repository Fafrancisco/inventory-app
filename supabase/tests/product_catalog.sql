begin;
insert into auth.users(id) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
insert into public.households(id,name) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Casa A'),('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','Casa B');
insert into public.household_members values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
insert into public.inventory_items(id,household_id,name,unit) values ('cccccccc-cccc-cccc-cccc-cccccccccccc','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Arroz','un'),('dddddddd-dddd-dddd-dddd-dddddddddddd','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','Leite','un');
insert into public.household_products(household_id,barcode,item_id,name) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','0123456789012','cccccccc-cccc-cccc-cccc-cccccccccccc','Arroz A'),('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','0123456789012','dddddddd-dddd-dddd-dddd-dddddddddddd','Leite B');
do $$ begin
 begin insert into public.household_products(household_id,barcode,item_id,name) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','0123456789013','cccccccc-cccc-cccc-cccc-cccccccccccc','wrong house'); raise exception 'cross-house reference accepted'; exception when foreign_key_violation then null; end;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',true);
do $$ begin
 if (select count(*) from public.household_products)<>1 or (select name from public.household_products limit 1)<>'Arroz A' then raise exception 'household isolation failed'; end if;
 begin delete from public.household_products; raise exception 'direct delete accepted'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',true);
do $$ begin if (select count(*) from public.household_products)<>1 or (select name from public.household_products limit 1)<>'Leite B' then raise exception 'second household isolation failed'; end if; end $$;
rollback;
