#!/usr/bin/env bash
set -euo pipefail
: "${DATABASE_URL:?Use only a disposable PostgreSQL database}"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q <<'SQL'
insert into auth.users(id) values ('ac000000-0000-0000-0000-000000000001');
insert into public.households(id,name) values ('ac000000-0000-0000-0000-000000000002','teste concorrencia');
insert into public.household_members values ('ac000000-0000-0000-0000-000000000002','ac000000-0000-0000-0000-000000000001');
insert into public.inventory_items(id,household_id,name,unit,quantity) values ('ac000000-0000-0000-0000-000000000003','ac000000-0000-0000-0000-000000000002','teste','un',1);
SQL
out=$(mktemp)
trap 'rm -f "$out"' EXIT
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -qAt -c "set role authenticated; select set_config('request.jwt.claim.sub','ac000000-0000-0000-0000-000000000001',false); select public.resolve_pending_command('ac000000-0000-0000-0000-000000000004','ac000000-0000-0000-0000-000000000002','adjust_inventory');" >"$out" & resolver=$!
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -qAt -c "set role authenticated; select set_config('request.jwt.claim.sub','ac000000-0000-0000-0000-000000000001',false); select public.adjust_inventory('ac000000-0000-0000-0000-000000000002','ac000000-0000-0000-0000-000000000003',1,'ac000000-0000-0000-0000-000000000004');" >/dev/null 2>&1 & command=$!
wait "$resolver"
wait "$command" || true
status=$(tail -n 1 "$out")
if [ "$status" != applied ] && [ "$status" != cancelled ]; then echo 'Unexpected resolution' >&2; exit 1; fi
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -v status="$status" <<'SQL'
select set_config('test.resolution', :'status', false);
do $$ declare q numeric; n bigint; begin
 select quantity into q from public.inventory_items where id='ac000000-0000-0000-0000-000000000003';
 select count(*) into n from public.inventory_movements where request_id='ac000000-0000-0000-0000-000000000004';
 if current_setting('test.resolution')='applied' and (q<>2 or n<>1) then raise exception 'Applied result inconsistent'; end if;
 if current_setting('test.resolution')='cancelled' and (q<>1 or n<>0) then raise exception 'Cancelled command executed'; end if;
end $$;
SQL
echo 'Pending resolution race passed.'
