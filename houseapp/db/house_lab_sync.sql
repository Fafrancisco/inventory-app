-- The seed and existing inventory tables remain immutable. One revision per LAB household.
create table house_lab.shared_state(
 household_id uuid primary key references house_lab.houses(id),
 rev bigint not null default 1,
 seed jsonb not null, body jsonb not null, changed_at timestamptz not null default now()
);
alter table house_lab.shared_state enable row level security;
revoke all on house_lab.shared_state from public,anon,authenticated,service_role;
insert into house_lab.shared_state(household_id,seed,body)
select id,doc,doc from (select h.id,jsonb_build_object(
 'items',(select coalesce(jsonb_agg(to_jsonb(i)-'household_id'-'manual_shopping'-'created_at'-'updated_at'),'[]') from house_lab.items i where i.household_id=h.id),
 'products',(select coalesce(jsonb_agg(to_jsonb(p)-'household_id'),'[]') from house_lab.products p where p.household_id=h.id),
 'requests',(select coalesce(jsonb_agg(to_jsonb(r)-'household_id'),'[]') from house_lab.requests r where r.household_id=h.id),
 'locations',(select coalesce(jsonb_agg(to_jsonb(l)-'household_id'),'[]') from house_lab.locations l where l.household_id=h.id)
) doc from house_lab.houses h) q;

create function house_lab.validate_state(doc jsonb) returns void language plpgsql immutable set search_path='' as $$
declare k text; v jsonb; f text;
begin
 if length(doc::text)>2000000 or jsonb_typeof(doc)<>'object' or doc - array['items','products','locations','requests'] <> '{}'::jsonb then raise exception 'Invalid document'; end if;
 foreach k in array array['items','products','locations','requests'] loop
  if jsonb_typeof(doc->k) is distinct from 'array' or jsonb_array_length(doc->k)>5000 then raise exception 'Invalid collection'; end if;
  for v in select value from jsonb_array_elements(doc->k) loop
   if jsonb_typeof(v)<>'object' then raise exception 'Invalid entry'; end if;
   foreach f in array (case k when 'items' then array['id','name','unit','location'] when 'products' then array['barcode','item_id','name','brand','package_label'] when 'requests' then array['id','name','location'] else array['name'] end) loop
    if jsonb_typeof(v->f) is distinct from 'string' or length(v->>f)>1024 or (f in ('id','item_id','barcode','name') and btrim(v->>f)='') then raise exception 'Invalid text field'; end if;
   end loop;
   if k in ('items','products') and (jsonb_typeof(v->'quantity') is distinct from 'number' or (v->>'quantity')::numeric not between 0 and 999999999.999) then raise exception 'Invalid quantity'; end if;
   if k='items' and (jsonb_typeof(v->'minimum') is distinct from 'number' or (v->>'minimum')::numeric not between 0 and 999999999.999 or not v?'archived_at' or jsonb_typeof(v->'archived_at') not in ('string','null')) then raise exception 'Invalid item'; end if;
   if k='products' and (v->>'quantity')::numeric<>trunc((v->>'quantity')::numeric) then raise exception 'Fractional barcode stock'; end if;
  end loop;
  if exists(select from jsonb_array_elements(doc->k) z group by (case k when 'products' then z->>'barcode' when 'locations' then lower(btrim(z->>'name')) else z->>'id' end) having count(*)>1) then raise exception 'Duplicate entry'; end if;
 end loop;
 if exists(select from jsonb_array_elements(doc->'requests') r group by lower(r->>'name') having count(*)>1) then raise exception 'Duplicate request'; end if;
 if exists(select from jsonb_array_elements(doc->'products') p left join jsonb_array_elements(doc->'items') i on i->>'id'=p->>'item_id'
 group by p->>'item_id',i->>'quantity' having i->>'quantity' is null or sum((p->>'quantity')::numeric)>(i->>'quantity')::numeric) then raise exception 'Inconsistent product stock'; end if;
end $$;
revoke all on function house_lab.validate_state(jsonb) from public,anon,authenticated,service_role;
do $$ begin perform house_lab.validate_state(seed) from house_lab.shared_state; end $$;

create function house_lab.sync(expected bigint, payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); h uuid; rowstate house_lab.shared_state; saved boolean:=false;
begin
 if u is null or auth.jwt()->'app_metadata'->>'provider' is distinct from 'google' or not exists(
 select from auth.sessions s where s.user_id=u and s.id=(auth.jwt()->>'session_id')::uuid and (s.not_after is null or s.not_after>now())) then raise insufficient_privilege using message='Access denied'; end if;
 select m.household_id into h from house_lab.members m join public.household_members live using(household_id,user_id) where m.user_id=u;
 if h is null then raise insufficient_privilege using message='Access denied'; end if;
 if payload is not null then
  perform house_lab.validate_state(payload);
  update house_lab.shared_state set body=payload,rev=rev+1,changed_at=now() where household_id=h and rev=expected returning * into rowstate;
  saved:=found;
 end if;
 if not saved then select * into strict rowstate from house_lab.shared_state where household_id=h; end if;
 return jsonb_build_object('uid',u,'rev',rowstate.rev,'saved',saved,
 'body',case when expected is distinct from rowstate.rev or payload is not null then rowstate.body end,
 'seed',case when expected is null then rowstate.seed end);
end $$;
revoke all on function house_lab.sync(bigint,jsonb) from public,anon,authenticated,service_role;
grant execute on function house_lab.sync(bigint,jsonb) to authenticated;
create function public.house_lab_sync(expected bigint,payload jsonb) returns jsonb language sql security invoker set search_path='' as 'select house_lab.sync(expected,payload)';
revoke all on function public.house_lab_sync(bigint,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.house_lab_sync(bigint,jsonb) to authenticated;
notify pgrst,'reload schema';
