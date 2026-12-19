begin;
insert into auth.users(id) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
insert into public.households(id,name) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Casa A');
insert into public.household_members values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
insert into public.inventory_items(id,household_id,name,unit) values ('cccccccc-cccc-cccc-cccc-cccccccccccc','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Arroz','un');
set local role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',true);
select public.add_scanned_product('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','cccccccc-cccc-cccc-cccc-cccccccccccc','0123456789012','Arroz A','','1kg','eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee');
select public.add_scanned_product('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','cccccccc-cccc-cccc-cccc-cccccccccccc','0123456789012','Arroz A','','1kg','eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee');
do $$ begin
 if (select quantity from public.inventory_items where id='cccccccc-cccc-cccc-cccc-cccccccccccc')<>1 then raise exception 'retry changed stock'; end if;
 if (select count(*) from public.inventory_movements where item_id='cccccccc-cccc-cccc-cccc-cccccccccccc')<>1 then raise exception 'movement missing or duplicated'; end if;
 begin perform public.add_scanned_product('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','cccccccc-cccc-cccc-cccc-cccccccccccc','0123456789013','Arroz B','','1kg','eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'); raise exception 'request reuse accepted'; exception when raise_exception then if sqlerrm='request reuse accepted' then raise; end if; end;
end $$;
reset role;
insert into public.inventory_items(id,household_id,name,unit) values ('dddddddd-dddd-dddd-dddd-dddddddddddd','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Outro','un');
set local role authenticated;
do $$ begin
 begin perform public.add_scanned_product('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','dddddddd-dddd-dddd-dddd-dddddddddddd','0123456789012','Arroz A','','1kg','11111111-1111-1111-1111-111111111111'); raise exception 'conflicting association accepted'; exception when raise_exception then if sqlerrm='conflicting association accepted' then raise; end if; end;
 if (select quantity from public.inventory_items where id='dddddddd-dddd-dddd-dddd-dddddddddddd')<>0 then raise exception 'conflict changed stock'; end if;
end $$;
select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',true);
do $$ begin
 begin perform public.add_scanned_product('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','cccccccc-cccc-cccc-cccc-cccccccccccc','0123456789012','Arroz A','','1kg','ffffffff-ffff-ffff-ffff-ffffffffffff'); raise exception 'unauthorized write accepted'; exception when raise_exception then if sqlerrm='unauthorized write accepted' then raise; end if; end;
end $$;
rollback;
