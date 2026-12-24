-- Product associations are scoped to a household. This schema is not yet wired
-- to inventory mutations; the current item quantity remains the source of truth.
create table public.household_products (
 household_id uuid not null,
 barcode text not null check (barcode ~ '^[0-9]{8,14}$'),
 item_id uuid not null,
 name text not null check (length(btrim(name)) between 1 and 200),
 brand text not null default '' check (length(brand) <= 200),
 package_label text not null default '' check (length(package_label) <= 200),
 primary key (household_id, barcode),
 foreign key (household_id, item_id) references public.inventory_items(household_id,id) on delete cascade
);
create index household_products_item_idx on public.household_products(household_id,item_id);
alter table public.household_products enable row level security;
revoke all on public.household_products from public, anon, authenticated;
grant select on public.household_products to authenticated;
create policy household_products_read on public.household_products for select to authenticated using (private.inventory_member(household_id));
