#!/usr/bin/env bash
set -euo pipefail
: "${DATABASE_URL:?Use only a disposable PostgreSQL database}"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q <<'SQL'
insert into auth.users(id) values ('61000000-0000-0000-0000-000000000001');
insert into public.households(id,name) values ('62000000-0000-0000-0000-000000000001','Produto concorrente');
insert into public.household_members values ('62000000-0000-0000-0000-000000000001','61000000-0000-0000-0000-000000000001');
insert into public.inventory_items(id,household_id,name,quantity,unit) values ('63000000-0000-0000-0000-000000000001','62000000-0000-0000-0000-000000000001','Arroz',1,'un');
insert into public.household_products(household_id,barcode,item_id,name,quantity) values ('62000000-0000-0000-0000-000000000001','0000000000001','63000000-0000-0000-0000-000000000001','Arroz A',1);
SQL
run_adjust() {
 psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -c "set role authenticated; select set_config('request.jwt.claim.sub','61000000-0000-0000-0000-000000000001',false); select public.adjust_product_stock('62000000-0000-0000-0000-000000000001','63000000-0000-0000-0000-000000000001','0000000000001',-1,'$1');" >/dev/null 2>&1
}
run_adjust 64000000-0000-0000-0000-000000000001 & a=$!
run_adjust 64000000-0000-0000-0000-000000000002 & b=$!
status_a=0; wait "$a" || status_a=$?
status_b=0; wait "$b" || status_b=$?
if ! { [ "$status_a" -eq 0 ] && [ "$status_b" -ne 0 ]; } && ! { [ "$status_b" -eq 0 ] && [ "$status_a" -ne 0 ]; }; then echo 'Expected exactly one successful product decrement' >&2; exit 1; fi
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q <<'SQL'
do $$ begin
 if (select quantity from public.inventory_items where id='63000000-0000-0000-0000-000000000001')<>0 or (select quantity from public.household_products where household_id='62000000-0000-0000-0000-000000000001' and barcode='0000000000001')<>0 then raise exception 'Incorrect concurrent balance'; end if;
 if (select count(*) from public.inventory_movements where item_id='63000000-0000-0000-0000-000000000001')<>1 then raise exception 'Incorrect concurrent movement count'; end if;
end $$;
update public.inventory_items set quantity=1 where id='63000000-0000-0000-0000-000000000001';
update public.household_products set quantity=1 where household_id='62000000-0000-0000-0000-000000000001' and barcode='0000000000001';
SQL
run_adjust 64000000-0000-0000-0000-000000000003 & a=$!
run_adjust 64000000-0000-0000-0000-000000000003 & b=$!
wait "$a"; wait "$b"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q <<'SQL'
do $$ begin
 if (select quantity from public.inventory_items where id='63000000-0000-0000-0000-000000000001')<>0 or (select quantity from public.household_products where household_id='62000000-0000-0000-0000-000000000001' and barcode='0000000000001')<>0 then raise exception 'Concurrent retry duplicated operation'; end if;
 if (select count(*) from public.inventory_movements where item_id='63000000-0000-0000-0000-000000000001')<>2 then raise exception 'Concurrent retry duplicated movement'; end if;
end $$;
SQL
echo 'Concurrent product stock and retry tests passed.'
# The same request id racing across command kinds must never count twice.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q <<'SQL'
insert into public.inventory_items(id,household_id,name,quantity,unit) values ('63000000-0000-0000-0000-000000000002','62000000-0000-0000-0000-000000000001','Leite',0,'un');
SQL
run_generic_race() {
 psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -c "set role authenticated; select set_config('request.jwt.claim.sub','61000000-0000-0000-0000-000000000001',false); select public.adjust_inventory('62000000-0000-0000-0000-000000000001','63000000-0000-0000-0000-000000000002',1,'64000000-0000-0000-0000-000000000004');" >/dev/null 2>&1
}
run_scan_race() {
 psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -c "set role authenticated; select set_config('request.jwt.claim.sub','61000000-0000-0000-0000-000000000001',false); select public.add_scanned_product('62000000-0000-0000-0000-000000000001','63000000-0000-0000-0000-000000000002','0000000000002','Leite A','','1L','64000000-0000-0000-0000-000000000004');" >/dev/null 2>&1
}
run_generic_race & a=$!
run_scan_race & b=$!
status_a=0; wait "$a" || status_a=$?
status_b=0; wait "$b" || status_b=$?
if ! { [ "$status_a" -eq 0 ] && [ "$status_b" -ne 0 ]; } && ! { [ "$status_b" -eq 0 ] && [ "$status_a" -ne 0 ]; }; then echo 'Expected exactly one successful cross-kind request' >&2; exit 1; fi
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q <<'SQL'
do $$ declare total numeric; allocated bigint; begin
 select quantity into total from public.inventory_items where id='63000000-0000-0000-0000-000000000002';
 select coalesce(sum(quantity),0) into allocated from public.household_products where household_id='62000000-0000-0000-0000-000000000001' and item_id='63000000-0000-0000-0000-000000000002';
 if total<>1 or allocated>total or (select count(*) from public.inventory_movements where item_id='63000000-0000-0000-0000-000000000002')<>1 then raise exception 'Cross-kind request duplicated stock'; end if;
end $$;
SQL
echo 'Concurrent cross-kind request test passed.'
