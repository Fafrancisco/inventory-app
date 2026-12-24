-- Shared inventory: apply only to a dedicated test project after review.
create schema if not exists private;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create table public.households (id uuid primary key default gen_random_uuid(), name text not null check(length(btrim(name)) between 1 and 100), created_at timestamptz not null default now());
create table public.household_members (household_id uuid not null references public.households on delete cascade, user_id uuid not null references auth.users on delete cascade, primary key(household_id,user_id));
create index household_members_user_idx on public.household_members(user_id, household_id);
create table public.inventory_items (id uuid primary key default gen_random_uuid(), household_id uuid not null references public.households on delete cascade, name text not null check(length(btrim(name)) between 1 and 150), quantity numeric(12,3) not null default 0 check(quantity >= 0), minimum numeric(12,3) not null default 1 check(minimum >= 0), unit text not null check(length(btrim(unit)) between 1 and 20), location text not null default '' check(length(location) <= 100), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(household_id,id));
create index inventory_items_household_name_idx on public.inventory_items(household_id,name);
create table public.inventory_movements (id uuid primary key default gen_random_uuid(), household_id uuid not null, item_id uuid not null, actor uuid not null references auth.users, request_id uuid not null, command jsonb not null, delta numeric(12,3) not null, quantity_after numeric(12,3) not null check(quantity_after >= 0), created_at timestamptz not null default now(), unique(household_id,request_id), foreign key(household_id,item_id) references public.inventory_items(household_id,id));
create index inventory_movements_item_idx on public.inventory_movements(household_id,item_id,created_at desc);
create table private.inventory_invites (token_hash bytea primary key, household_id uuid not null references public.households on delete cascade, created_by uuid not null references auth.users, expires_at timestamptz not null, used_at timestamptz, revoked_at timestamptz);
create table private.inventory_requests (actor uuid not null references auth.users, request_id uuid not null, command jsonb not null, result uuid not null, primary key(actor,request_id));
alter table private.inventory_invites enable row level security;
alter table private.inventory_requests enable row level security;
revoke all on all tables in schema private from public, anon, authenticated;

create function private.inventory_member(hid uuid) returns boolean language sql stable security definer set search_path='' as $$ select auth.uid() is not null and exists(select 1 from public.household_members m where m.household_id=hid and m.user_id=auth.uid()) $$;
revoke all on function private.inventory_member(uuid) from public, anon;
grant execute on function private.inventory_member(uuid) to authenticated;
revoke all on public.households, public.household_members, public.inventory_items, public.inventory_movements from public, anon, authenticated;
grant select on public.households, public.household_members, public.inventory_items, public.inventory_movements to authenticated;
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.inventory_items enable row level security;
alter table public.inventory_movements enable row level security;
create policy households_read on public.households for select to authenticated using (private.inventory_member(id));
create policy members_read on public.household_members for select to authenticated using (private.inventory_member(household_id));
create policy items_read on public.inventory_items for select to authenticated using (private.inventory_member(household_id));
create policy movements_read on public.inventory_movements for select to authenticated using (private.inventory_member(household_id));

-- All mutations are narrowly scoped commands. The private implementation always checks the caller.
create function private.create_household(p_name text, p_request_id uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare result_id uuid; previous private.inventory_requests; cmd jsonb; begin
 if auth.uid() is null or p_request_id is null or p_name is null or length(btrim(p_name)) not between 1 and 100 then raise exception 'Dados inválidos'; end if;
 cmd:=jsonb_build_object('type','household','name',btrim(p_name));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text || p_request_id::text,0));
 select * into previous from private.inventory_requests where actor=auth.uid() and request_id=p_request_id;
 if found then if previous.command<>cmd then raise exception 'Pedido reutilizado'; end if; return previous.result; end if;
 insert into public.households(name) values(btrim(p_name)) returning id into result_id;
 insert into public.household_members values(result_id,auth.uid());
 insert into private.inventory_requests values(auth.uid(),p_request_id,cmd,result_id);
 return result_id;
end $$;
create function private.create_inventory_item(p_household uuid,p_name text,p_quantity numeric,p_minimum numeric,p_unit text,p_location text,p_request_id uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare result_id uuid; previous private.inventory_requests; cmd jsonb; begin
 if not private.inventory_member(p_household) or p_request_id is null or p_name is null or length(btrim(p_name)) not between 1 and 150 or p_quantity is null or p_quantity < 0 or p_quantity > 999999999.999 or scale(p_quantity)>3 or p_minimum is null or p_minimum < 0 or p_minimum > 999999999.999 or scale(p_minimum)>3 or p_unit is null or length(btrim(p_unit)) not between 1 and 20 or p_location is null or length(p_location)>100 then raise exception 'Dados inválidos ou sem acesso'; end if;
 cmd:=jsonb_build_object('type','item','household',p_household,'name',btrim(p_name),'quantity',p_quantity,'minimum',p_minimum,'unit',btrim(p_unit),'location',btrim(p_location));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text || p_request_id::text,0));
 select * into previous from private.inventory_requests where actor=auth.uid() and request_id=p_request_id;
 if found then if previous.command<>cmd then raise exception 'Pedido reutilizado'; end if; return previous.result; end if;
 insert into public.inventory_items(household_id,name,quantity,minimum,unit,location) values(p_household,btrim(p_name),p_quantity,p_minimum,btrim(p_unit),btrim(p_location)) returning id into result_id;
 insert into private.inventory_requests values(auth.uid(),p_request_id,cmd,result_id);
 return result_id;
end $$;
create function private.adjust_inventory(p_household uuid,p_item uuid,p_delta numeric,p_request_id uuid) returns public.inventory_movements language plpgsql security definer set search_path='' as $$
declare existing public.inventory_movements; item public.inventory_items; cmd jsonb; begin
 if not private.inventory_member(p_household) or p_item is null or p_request_id is null or p_delta is null or p_delta=0 or abs(p_delta)>999999999.999 or scale(p_delta)>3 then raise exception 'Dados inválidos ou sem acesso'; end if;
 cmd:=jsonb_build_object('item',p_item,'delta',p_delta,'actor',auth.uid());
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_household::text || p_request_id::text,0));
 select * into existing from public.inventory_movements where household_id=p_household and request_id=p_request_id;
 if found then if existing.command<>cmd then raise exception 'Pedido reutilizado'; end if; return existing; end if;
 select * into item from public.inventory_items where household_id=p_household and id=p_item for update;
 if not found then raise exception 'Artigo não encontrado'; end if;
 if item.quantity+p_delta < 0 or item.quantity+p_delta>999999999.999 then raise exception 'Quantidade fora dos limites'; end if;
 update public.inventory_items set quantity=quantity+p_delta,updated_at=now() where id=p_item;
 insert into public.inventory_movements(household_id,item_id,actor,request_id,command,delta,quantity_after) values(p_household,p_item,auth.uid(),p_request_id,cmd,p_delta,item.quantity+p_delta) returning * into existing;
 return existing;
end $$;
create function private.create_inventory_invite(p_household uuid) returns text language plpgsql security definer set search_path='' as $$
declare token text; begin
 if not private.inventory_member(p_household) then raise exception 'Sem acesso'; end if;
 token:=encode(extensions.gen_random_bytes(32),'hex');
 insert into private.inventory_invites(token_hash,household_id,created_by,expires_at) values(extensions.digest(token,'sha256'),p_household,auth.uid(),now()+interval '24 hours');
 return token;
end $$;
create function private.accept_inventory_invite(p_token text) returns uuid language plpgsql security definer set search_path='' as $$
declare invitation private.inventory_invites; begin
 if auth.uid() is null or p_token is null or p_token !~ '^[0-9a-f]{64}$' then raise exception 'Convite inválido'; end if;
 select * into invitation from private.inventory_invites where token_hash=extensions.digest(p_token,'sha256') for update;
 if not found or invitation.used_at is not null or invitation.revoked_at is not null or invitation.expires_at<=now() then raise exception 'Convite inválido ou expirado'; end if;
 insert into public.household_members values(invitation.household_id,auth.uid()) on conflict do nothing;
 update private.inventory_invites set used_at=now() where token_hash=invitation.token_hash;
 return invitation.household_id;
end $$;
revoke all on function private.create_household(text,uuid),private.create_inventory_item(uuid,text,numeric,numeric,text,text,uuid),private.adjust_inventory(uuid,uuid,numeric,uuid),private.create_inventory_invite(uuid),private.accept_inventory_invite(text) from public,anon;
grant execute on function private.create_household(text,uuid),private.create_inventory_item(uuid,text,numeric,numeric,text,text,uuid),private.adjust_inventory(uuid,uuid,numeric,uuid),private.create_inventory_invite(uuid),private.accept_inventory_invite(text) to authenticated;
create function public.create_household(p_name text,p_request_id uuid) returns uuid language sql security invoker set search_path='' as $$ select private.create_household(p_name,p_request_id) $$;
create function public.create_inventory_item(p_household uuid,p_name text,p_quantity numeric,p_minimum numeric,p_unit text,p_location text,p_request_id uuid) returns uuid language sql security invoker set search_path='' as $$ select private.create_inventory_item(p_household,p_name,p_quantity,p_minimum,p_unit,p_location,p_request_id) $$;
create function public.adjust_inventory(p_household uuid,p_item uuid,p_delta numeric,p_request_id uuid) returns public.inventory_movements language sql security invoker set search_path='' as $$ select private.adjust_inventory(p_household,p_item,p_delta,p_request_id) $$;
create function public.create_inventory_invite(p_household uuid) returns text language sql security invoker set search_path='' as $$ select private.create_inventory_invite(p_household) $$;
create function public.accept_inventory_invite(p_token text) returns uuid language sql security invoker set search_path='' as $$ select private.accept_inventory_invite(p_token) $$;
revoke all on function public.create_household(text,uuid),public.create_inventory_item(uuid,text,numeric,numeric,text,text,uuid),public.adjust_inventory(uuid,uuid,numeric,uuid),public.create_inventory_invite(uuid),public.accept_inventory_invite(text) from public,anon;
grant execute on function public.create_household(text,uuid),public.create_inventory_item(uuid,text,numeric,numeric,text,text,uuid),public.adjust_inventory(uuid,uuid,numeric,uuid),public.create_inventory_invite(uuid),public.accept_inventory_invite(text) to authenticated;
