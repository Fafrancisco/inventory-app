#!/usr/bin/env bash
set -euo pipefail
: "${DATABASE_URL:?Use only a disposable PostgreSQL database}"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q <<'SQL'
insert into auth.users(id) values ('51000000-0000-0000-0000-000000000001');
insert into public.households(id,name) values ('52000000-0000-0000-0000-000000000001','Concorrência');
insert into public.household_members values ('52000000-0000-0000-0000-000000000001','51000000-0000-0000-0000-000000000001');
insert into public.inventory_items(id,household_id,name,quantity,minimum,unit) values ('53000000-0000-0000-0000-000000000001','52000000-0000-0000-0000-000000000001','Arroz',1,0,'un');
SQL
run_adjust() {
 psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -c "set role authenticated; select set_config('request.jwt.claim.sub','51000000-0000-0000-0000-000000000001',false); select public.adjust_inventory('52000000-0000-0000-0000-000000000001','53000000-0000-0000-0000-000000000001',-1,'$1');" >/dev/null 2>&1
}
run_adjust 54000000-0000-0000-0000-000000000001 & a=$!
run_adjust 54000000-0000-0000-0000-000000000002 & b=$!
status_a=0; wait "$a" || status_a=$?
status_b=0; wait "$b" || status_b=$?
if ! { [ "$status_a" -eq 0 ] && [ "$status_b" -ne 0 ]; } && ! { [ "$status_b" -eq 0 ] && [ "$status_a" -ne 0 ]; }; then echo 'Expected exactly one successful decrement' >&2; exit 1; fi
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q <<'SQL'
do $$ begin
 if (select quantity from public.inventory_items where id='53000000-0000-0000-0000-000000000001')<>0 then raise exception 'Incorrect balance'; end if;
 if (select count(*) from public.inventory_movements where item_id='53000000-0000-0000-0000-000000000001')<>1 then raise exception 'Incorrect movement count'; end if;
end $$;
SQL
run_create() {
 psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -c "set role authenticated; select set_config('request.jwt.claim.sub','51000000-0000-0000-0000-000000000001',false); select public.create_inventory_item('52000000-0000-0000-0000-000000000001','Feijão',1,0,'un','','55000000-0000-0000-0000-000000000001');" >/dev/null 2>&1
}
run_create & a=$!
run_create & b=$!
wait "$a"; wait "$b"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q <<'SQL'
do $$ begin if (select count(*) from public.inventory_items where household_id='52000000-0000-0000-0000-000000000001' and name='Feijão')<>1 then raise exception 'Duplicate creation'; end if; end $$;
SQL
echo 'Concurrent stock and idempotent creation tests passed.'
