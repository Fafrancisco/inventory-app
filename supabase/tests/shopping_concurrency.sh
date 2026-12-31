#!/usr/bin/env bash
set -euo pipefail
: "${DATABASE_URL:?Only use a disposable PostgreSQL database}"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q <<'SQL'
insert into auth.users(id) values ('71000000-0000-0000-0000-000000000001'),('71000000-0000-0000-0000-000000000002');
insert into public.households(id,name) values ('72000000-0000-0000-0000-000000000001','Compras');
insert into public.household_members select '72000000-0000-0000-0000-000000000001',id from auth.users where id in ('71000000-0000-0000-0000-000000000001','71000000-0000-0000-0000-000000000002');
insert into public.shopping_requests(id,household_id,name,location) values('73000000-0000-0000-0000-000000000001','72000000-0000-0000-0000-000000000001','Arroz','Despensa');
SQL
purchase(){
 psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -c "set role authenticated; select set_config('request.jwt.claim.sub','71000000-0000-0000-0000-00000000000$1',false);select public.household_action('72000000-0000-0000-0000-000000000001',jsonb_build_object('type','buy','id','73000000-0000-0000-0000-000000000001','quantity',2),gen_random_uuid());" >/dev/null 2>&1
}
purchase 1 & a=$!
purchase 2 & b=$!
accepted=0
if wait "$a"; then accepted=$((accepted+1)); fi
if wait "$b"; then accepted=$((accepted+1)); fi
test "$accepted" -eq 1
test "$(psql "$DATABASE_URL" -Atc "select sum(quantity)=2 from public.inventory_items where household_id='72000000-0000-0000-0000-000000000001'")" = t
