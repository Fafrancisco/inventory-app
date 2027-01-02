-- Single-use LAB import. The only public addition is a new, read-only RPC.
create schema house_lab;
revoke all on schema house_lab from public, anon, authenticated, service_role;
do $guard$
begin
 if (select count(*) from public.households) <> 1
 or (select count(*) from public.household_members) <> 2
 or exists(select from public.inventory_items where manual_shopping) then
  raise exception 'Unexpected source. Check the household and import mapping.';
 end if;
end $guard$;
create table house_lab.houses as select id,name,now() as copied_at from public.households;
alter table house_lab.houses add primary key(id);
create table house_lab.members as select household_id,user_id from public.household_members;
alter table house_lab.members add primary key(user_id), add foreign key(household_id) references house_lab.houses;
create table house_lab.items as select household_id,id,name,quantity,minimum,unit,location,archived_at,manual_shopping,created_at,updated_at from public.inventory_items;
alter table house_lab.items add primary key(household_id,id), add foreign key(household_id) references house_lab.houses;
create table house_lab.products as select household_id,barcode,item_id,name,brand,package_label,quantity from public.household_products;
alter table house_lab.products add primary key(household_id,barcode), add foreign key(household_id,item_id) references house_lab.items;
create table house_lab.requests as select household_id,id,name,location from public.shopping_requests;
alter table house_lab.requests add primary key(household_id,id), add foreign key(household_id) references house_lab.houses;
create table house_lab.locations as select household_id,name from public.household_locations;
alter table house_lab.locations add primary key(household_id,name), add foreign key(household_id) references house_lab.houses;
create table house_lab.movements as select household_id,id,item_id,delta,quantity_after,created_at from public.inventory_movements;
alter table house_lab.movements add primary key(household_id,id), add foreign key(household_id) references house_lab.houses;
revoke all on all tables in schema house_lab from public,anon,authenticated,service_role;
alter table house_lab.houses enable row level security;
alter table house_lab.members enable row level security;
alter table house_lab.items enable row level security;
alter table house_lab.products enable row level security;
alter table house_lab.requests enable row level security;
alter table house_lab.locations enable row level security;
alter table house_lab.movements enable row level security;

create function house_lab.snapshot() returns jsonb language plpgsql stable security definer set search_path = '' as $body$
declare
 u uuid := auth.uid();
 h uuid;
begin
 if u is null or auth.jwt()->'app_metadata'->>'provider' is distinct from 'google' then
  raise insufficient_privilege using message='Access denied';
 end if;
 select m.household_id into h from house_lab.members m
 join public.household_members live using(household_id,user_id) where m.user_id=u;
 if h is null then raise insufficient_privilege using message='Access denied'; end if;
 return jsonb_build_object(
 'uid',u,
 'items',(select coalesce(jsonb_agg(to_jsonb(i)-'household_id'-'manual_shopping'-'created_at'-'updated_at'),'[]') from house_lab.items i where i.household_id=h),
 'products',(select coalesce(jsonb_agg(to_jsonb(p)-'household_id'),'[]') from house_lab.products p where p.household_id=h),
 'requests',(select coalesce(jsonb_agg(to_jsonb(r)-'household_id'),'[]') from house_lab.requests r where r.household_id=h),
 'locations',(select coalesce(jsonb_agg(to_jsonb(l)-'household_id'),'[]') from house_lab.locations l where l.household_id=h)
 );
end $body$;
revoke all on function house_lab.snapshot() from public,anon,authenticated,service_role;
grant usage on schema house_lab to authenticated;
grant execute on function house_lab.snapshot() to authenticated;
create function public.house_lab_snapshot() returns jsonb language sql stable security invoker set search_path = '' as 'select house_lab.snapshot()';
revoke all on function public.house_lab_snapshot() from public,anon,authenticated,service_role;
grant execute on function public.house_lab_snapshot() to authenticated;
notify pgrst,'reload schema';
