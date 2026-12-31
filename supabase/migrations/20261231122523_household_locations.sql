-- Explicit locations can exist independently of stock.
create table public.household_locations (
 household_id uuid not null references public.households on delete cascade,
 name text not null check (length(name) between 1 and 100 and name=btrim(name) and name !~ '[[:cntrl:]]' and name !~ '  '),
 primary key(household_id,name)
);
create unique index household_location_name on public.household_locations (
 household_id, lower(translate(name,'ÁÀÂÃÉÈÊÍÌÎÓÒÔÕÚÙÛÜÇáàâãéèêíìîóòôõúùûüç','AAAAEEEIIIOOOOUUUUCaaaaeeeiiioooouuuuc'))
);
alter table public.household_locations enable row level security;
revoke all on public.household_locations from public,anon,authenticated;
grant select,insert on public.household_locations to authenticated;
create policy read_locations on public.household_locations for select to authenticated
 using (private.inventory_member(household_id));
create policy add_locations on public.household_locations for insert to authenticated
 with check (private.inventory_member(household_id));
create trigger location_signal after insert on public.household_locations
 for each row execute function private.inventory_changed();
