begin;
insert into auth.users(id) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
insert into public.households(id,name) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Casa A');
insert into public.household_members values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
set local role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',true);
select public.create_scanned_item('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Arroz','0123456789012','Arroz A','','1kg','eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee') as first_id \gset
select public.create_scanned_item('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Arroz','0123456789012','Arroz A','','1kg','eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee') as retry_id \gset
select set_config('test.first',:'first_id',true),set_config('test.retry',:'retry_id',true);
do $$ declare located uuid; begin
 if (select minimum from public.inventory_items where id=current_setting('test.first')::uuid) is distinct from 0 then raise exception 'incorrect minimum for legacy scan'; end if;
 located:=public.create_scanned_item('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Leite','1234567890123','Leite A','','1l','Despensa',gen_random_uuid());
 if (select minimum from public.inventory_items where id=located) is distinct from 0 then raise exception 'incorrect minimum for scan with location'; end if;
 if current_setting('test.first')<>current_setting('test.retry') or (select count(*) from public.inventory_items where name='Arroz')<>1 or (select quantity from public.inventory_items where id=current_setting('test.first')::uuid)<>1 then raise exception 'retry failed'; end if;
 if (select count(*) from public.inventory_movements where item_id=current_setting('test.first')::uuid)<>1 then raise exception 'movement missing'; end if;
 begin perform public.create_scanned_item('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Outro','0123456789012','Arroz A','','1kg','11111111-1111-1111-1111-111111111111'); raise exception 'duplicate barcode accepted'; exception when raise_exception then if sqlerrm='duplicate barcode accepted' then raise; end if; end;
 if exists(select 1 from public.inventory_items where name='Outro') then raise exception 'failed operation left article'; end if;
end $$;
select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',true);
do $$ begin begin perform public.create_scanned_item('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Outro','0123456789013','Produto','','','22222222-2222-2222-2222-222222222222'); raise exception 'unauthorized write accepted'; exception when raise_exception then if sqlerrm='unauthorized write accepted' then raise; end if; end; end $$;
rollback;
