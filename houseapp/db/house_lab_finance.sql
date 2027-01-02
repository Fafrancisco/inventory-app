-- Separate, opt-in sandbox. Membership alone never authorizes finance.
create table house_lab.finance_grants(
 household_id uuid not null references house_lab.houses(id),
 user_id uuid primary key, enabled boolean not null default false
);
create table house_lab.finance_events(
 household_id uuid not null references house_lab.houses(id),
 rev bigint not null, actor uuid not null, created_at timestamptz not null default now(),
 event jsonb not null, primary key(household_id,rev)
);
alter table house_lab.finance_grants enable row level security;
alter table house_lab.finance_events enable row level security;
revoke all on house_lab.finance_grants,house_lab.finance_events from public,anon,authenticated,service_role;

create function house_lab.finance(expected bigint, payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); h uuid; v bigint; saved boolean:=false;
 a int; dest int; r jsonb; k text:=payload->>'kind'; n int;
begin
 if u is null or auth.jwt()->'app_metadata'->>'provider' is distinct from 'google' or not exists(
  select from auth.sessions s where s.user_id=u and s.id=(auth.jwt()->>'session_id')::uuid and (s.not_after is null or s.not_after>now()))
 then raise insufficient_privilege using message='Access denied'; end if;
 select g.household_id into h from house_lab.finance_grants g
 join house_lab.members m using(household_id,user_id)
 join public.household_members live using(household_id,user_id)
 where g.user_id=u and g.enabled for share of g;
 if h is null then raise insufficient_privilege using message='Access denied'; end if;
 if payload is not null then perform pg_advisory_xact_lock(hashtextextended('lab-finance-'||h,0)); end if;
 select coalesce(max(rev),0) into v from house_lab.finance_events where household_id=h;
 if expected is null or expected<0 or expected>v then raise exception 'Revision'; end if;
 if payload is not null and expected=v then
  if length(payload::text)>250000 or v>=10000 then raise exception 'Limit'; end if;
  if k='account' then
   if (jsonb_typeof(payload->'name')='string' and length(trim(payload->>'name')) between 1 and 60
    and jsonb_typeof(payload->'opening')='number' and payload->>'opening' ~ '^-?[0-9]{1,11}$') is not true
    or exists(select from house_lab.finance_events where household_id=h and event->>'kind'='account' and lower(event->>'name')=lower(payload->>'name'))
    then raise exception 'Account'; end if;
  elsif k='undo' then
   if not exists(select from house_lab.finance_events where household_id=h and rev=(payload->>'target')::int and event->>'kind'='batch')
    or jsonb_typeof(payload->'target') is distinct from 'number' or exists(select from house_lab.finance_events where household_id=h and event->>'kind'='undo' and event->'target'=payload->'target')
    then raise exception 'Target'; end if;
  elsif k='batch' then
   a:=(payload->>'account')::int; dest:=(payload->>'to')::int;
   n:=jsonb_array_length(payload->'rows');
   if (jsonb_typeof(payload->'account')='number' and payload->>'source' in ('Manual','CSV','XLSX','PDF')
    and n between 1 and 300 and (payload->>'source'<>'Manual' or n=1)
    and jsonb_typeof(payload->'skipped')='number' and payload->>'skipped' ~ '^[0-9]{1,3}$'
    and exists(select from house_lab.finance_events where household_id=h and rev=a and event->>'kind'='account')
    and (not (payload ? 'to') or (dest<>a and jsonb_typeof(payload->'to')='number' and payload->>'source'='Manual'
     and exists(select from house_lab.finance_events where household_id=h and rev=dest and event->>'kind'='account')))) is not true
    then raise exception 'Batch'; end if;
   if n+(select coalesce(sum(jsonb_array_length(event->'rows')),0) from house_lab.finance_events where household_id=h and event->>'kind'='batch')>20000 then raise exception 'Limit'; end if;
   for r in select * from jsonb_array_elements(payload->'rows') loop
    if (jsonb_typeof(r->'date')='string' and r->>'date' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and (r->>'date')::date between date '1900-01-01' and date '2199-12-31'
     and jsonb_typeof(r->'cents')='number' and r->>'cents' ~ '^-?[1-9][0-9]{0,10}$' and (dest is null or (r->>'cents')::bigint<0)
     and jsonb_typeof(r->'label')='string' and length(trim(r->>'label')) between 1 and 160
     and jsonb_typeof(r->'ref')='string' and length(r->>'ref')<=100
     and jsonb_typeof(r->'category')='string' and length(r->>'category') between 1 and 50) is not true then raise exception 'Entry'; end if;
   end loop;
  else raise exception 'Command'; end if;
  v:=v+1;
  insert into house_lab.finance_events(household_id,rev,actor,event) values(h,v,u,payload);
  saved:=true;
 end if;
 return jsonb_build_object('uid',u,'rev',v,'saved',saved,'events',coalesce((
 select jsonb_agg(jsonb_build_object('id',rev,'at',created_at,'op',event) order by rev)
 from house_lab.finance_events where household_id=h and rev>expected and rev<=v),'[]'::jsonb));
end $$;
revoke all on function house_lab.finance(bigint,jsonb) from public,anon,authenticated,service_role;
grant execute on function house_lab.finance(bigint,jsonb) to authenticated;
create function public.house_lab_finance(expected bigint,payload jsonb) returns jsonb language sql security invoker set search_path='' as 'select house_lab.finance(expected,payload)';
revoke all on function public.house_lab_finance(bigint,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.house_lab_finance(bigint,jsonb) to authenticated;
notify pgrst,'reload schema';
