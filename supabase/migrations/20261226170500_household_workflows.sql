-- Shopping requests are not stock. A purchase consumes the request atomically.
create table public.shopping_requests (
 id uuid primary key default gen_random_uuid(),
 household_id uuid not null references public.households on delete cascade,
 name text not null check(length(btrim(name)) between 1 and 150),
 location text not null check(length(btrim(location)) between 1 and 100)
);
create unique index shopping_name on public.shopping_requests(household_id,lower(btrim(name)));

-- A household-scoped signal avoids broadcasting product data and DELETE payloads.
create table public.inventory_versions (
 household_id uuid primary key references public.households on delete cascade,
 revision bigint not null default 1
);
alter table public.inventory_versions enable row level security;
alter table public.shopping_requests enable row level security;
revoke all on public.inventory_versions, public.shopping_requests from public,anon,authenticated;
grant select on public.inventory_versions, public.shopping_requests to authenticated;
create policy read_versions on public.inventory_versions for select to authenticated using (private.inventory_member(household_id));
create policy read_requests on public.shopping_requests for select to authenticated using (private.inventory_member(household_id));
create function private.inventory_changed() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.inventory_versions(household_id)
 select id from public.households where id=coalesce(new.household_id,old.household_id)
 on conflict(household_id) do update set revision=public.inventory_versions.revision+1;
 return null;
end $$;
revoke all on function private.inventory_changed() from public,anon,authenticated;
create trigger inventory_signal after insert or update or delete on public.inventory_items for each row execute function private.inventory_changed();
create trigger shopping_signal after insert or delete on public.shopping_requests for each row execute function private.inventory_changed();
do $$ begin
 if exists(select from pg_publication where pubname='supabase_realtime') then
   alter publication supabase_realtime add table public.inventory_versions;
 end if;
end $$;

create function private.household_action(p_household uuid,p_action jsonb,p_request_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 op text:=p_action->>'type'; src uuid:=(p_action->>'id')::uuid; dest uuid:=(p_action->>'target')::uuid;
 code text:=p_action->>'barcode'; n numeric; req public.shopping_requests;
 prev private.inventory_requests; cmd jsonb:=jsonb_build_object('type','workflow','household',p_household,'action',p_action);
begin
 if not private.inventory_member(p_household) or p_request_id is null or length(p_action::text)>2048 then raise exception 'Sem acesso'; end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||p_request_id::text,0));
 select * into prev from private.inventory_requests where actor=auth.uid() and request_id=p_request_id;
 if found then
   if cmd is distinct from prev.command then raise exception 'Pedido reutilizado'; end if;
   return prev.result;
 end if;
 if op='plan' then
   insert into public.shopping_requests(household_id,name,location)
   values(p_household,btrim(p_action->>'name'),btrim(p_action->>'location')) returning id into src;
 elsif op in ('cancel','buy') then
   delete from public.shopping_requests where household_id=p_household and id=src returning * into req;
   if not found then raise exception 'Compra já tratada'; end if;
   if op='buy' then
     n:=(p_action->>'quantity')::numeric;
     if n is null or n<=0 or n>999999999 or n<>trunc(n) then raise exception 'Quantidade inválida'; end if;
     if dest is null then
       if exists(select from public.inventory_items where household_id=p_household and archived_at is null and lower(name)=lower(req.name) and unit='un') then raise exception 'Escolhe o artigo existente'; end if;
       perform private.create_inventory_item(p_household,req.name,n,0,'un',req.location,gen_random_uuid());
     else
       perform from public.inventory_items where household_id=p_household and id=dest and archived_at is null and unit='un' for update;
       if not found then raise exception 'Destino inválido'; end if;
       perform private.adjust_inventory(p_household,dest,n,gen_random_uuid());
     end if;
   end if;
 elsif op in ('restore','purge') then
   perform from public.inventory_items where household_id=p_household and id=src and archived_at=(p_action->>'stamp')::timestamptz for update;
   if not found then raise exception 'Arquivo desatualizado'; end if;
   if op='restore' then
     update public.inventory_items set archived_at=null,updated_at=now() where id=src;
   else
     delete from public.inventory_movements where household_id=p_household and item_id=src;
     delete from public.inventory_items where household_id=p_household and id=src;
   end if;
 elsif op='relink' then
   if src is null or dest is null or src=dest then raise exception 'Destino inválido'; end if;
   perform from public.inventory_items where household_id=p_household and id in (src,dest) and archived_at is null and unit='un' order by id for update;
   if (select count(*) from public.inventory_items where household_id=p_household and id in (src,dest) and archived_at is null and unit='un')<>2 then raise exception 'Destino inválido'; end if;
   update public.household_products set item_id=dest where household_id=p_household and item_id=src and barcode=code returning quantity into n;
   if not found then raise exception 'Associação desatualizada'; end if;
   if n>0 then
     perform private.adjust_inventory(p_household,src,-n,gen_random_uuid());
     perform private.adjust_inventory(p_household,dest,n,gen_random_uuid());
   else
     update public.inventory_items set updated_at=now() where id=src;
   end if;
 else raise exception 'Operação inválida';
 end if;
 insert into private.inventory_requests values(auth.uid(),p_request_id,cmd,src);
 return src;
end $$;
create function public.household_action(p_household uuid,p_action jsonb,p_request_id uuid)
returns uuid language sql security invoker set search_path='' as $$
 select private.household_action(p_household,p_action,p_request_id)
$$;
revoke all on function public.household_action(uuid,jsonb,uuid),private.household_action(uuid,jsonb,uuid) from public,anon;
grant execute on function public.household_action(uuid,jsonb,uuid),private.household_action(uuid,jsonb,uuid) to authenticated;
