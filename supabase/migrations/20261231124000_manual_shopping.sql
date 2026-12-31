-- Manual shopping requests are independent of stock and shared by household members.
alter table public.inventory_items add column manual_shopping boolean not null default false;

-- Set a manual request, or atomically register a purchase and clear the request.
create function private.set_shopping_item(p_household uuid,p_item uuid,p_selected boolean,p_delta numeric,p_request_id uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare previous private.inventory_requests; cmd jsonb; found_id uuid;
begin
 if not private.inventory_member(p_household) or p_item is null or p_request_id is null or p_selected is null or p_delta is null or p_delta<0 or p_delta>999999999.999 or scale(p_delta)>3 or (p_selected and p_delta<>0) then raise exception 'Dados inválidos ou sem acesso'; end if;
 cmd:=jsonb_build_object('type','shopping','household',p_household,'item',p_item,'selected',p_selected,'delta',p_delta);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text || p_request_id::text,0));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_household::text || p_request_id::text,0));
 select * into previous from private.inventory_requests where actor=auth.uid() and request_id=p_request_id;
 if found then if previous.command<>cmd then raise exception 'Pedido reutilizado'; end if; return previous.result; end if;
 if exists(select 1 from public.inventory_movements where household_id=p_household and request_id=p_request_id) then raise exception 'Pedido reutilizado'; end if;
 select id into found_id from public.inventory_items where id=p_item and household_id=p_household and archived_at is null for update;
 if found_id is null then raise exception 'Artigo não encontrado'; end if;
 if p_delta>0 then perform private.adjust_inventory(p_household,p_item,p_delta,p_request_id); end if;
 update public.inventory_items set manual_shopping=p_selected,updated_at=now() where id=p_item and household_id=p_household;
 insert into private.inventory_requests(actor,request_id,command,result) values(auth.uid(),p_request_id,cmd,p_item);
 return p_item;
end $$;
revoke all on function private.set_shopping_item(uuid,uuid,boolean,numeric,uuid) from public,anon,authenticated;
grant execute on function private.set_shopping_item(uuid,uuid,boolean,numeric,uuid) to authenticated;
create function public.set_shopping_item(p_household uuid,p_item uuid,p_selected boolean,p_delta numeric,p_request_id uuid) returns uuid language sql security invoker set search_path='' as $$ select private.set_shopping_item(p_household,p_item,p_selected,p_delta,p_request_id) $$;
revoke all on function public.set_shopping_item(uuid,uuid,boolean,numeric,uuid) from public,anon;
grant execute on function public.set_shopping_item(uuid,uuid,boolean,numeric,uuid) to authenticated;

-- An archived item should not retain an old shopping request when restored.
create function private.clear_archived_shopping_request() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.archived_at is not null then new.manual_shopping:=false; end if;
 return new;
end $$;
create trigger inventory_item_clear_shopping before update of archived_at on public.inventory_items for each row execute function private.clear_archived_shopping_request();

create or replace function private.resolve_pending_command(p_request_id uuid,p_household uuid,p_kind text) returns text language plpgsql security definer set search_path='' as $$
declare previous private.inventory_requests;
begin
 if auth.uid() is null or p_request_id is null or p_kind is null or p_kind not in ('create_household','create_inventory_item','adjust_inventory','manage_inventory_item','add_scanned_product','create_scanned_item','adjust_product_stock','restore_scanned_item','set_shopping_item') or (p_kind='create_household' and p_household is not null) or (p_kind<>'create_household' and p_household is null) then raise exception 'Dados inválidos'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text || p_request_id::text,0));
 if p_household is not null then perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_household::text || p_request_id::text,0)); end if;
 select * into previous from private.inventory_requests where actor=auth.uid() and request_id=p_request_id;
 if found then
  if previous.command->>'type'='cancelled' then
   if previous.command->>'kind'<>p_kind or (previous.command->>'household')::uuid is distinct from p_household then raise exception 'Pedido reutilizado'; end if;
   return 'cancelled';
  end if;
  if previous.command->>'type' <> (case p_kind when 'create_household' then 'household' when 'create_inventory_item' then 'item' when 'manage_inventory_item' then 'manage' when 'add_scanned_product' then 'scan' when 'create_scanned_item' then 'create_scanned_item' when 'adjust_product_stock' then 'adjust_product' when 'restore_scanned_item' then 'restore_scan' when 'set_shopping_item' then 'shopping' else '' end) or (p_kind<>'create_household' and (previous.command->>'household')::uuid is distinct from p_household) then raise exception 'Pedido reutilizado'; end if;
  return 'applied';
 end if;
 if exists(select 1 from public.inventory_movements where household_id=p_household and request_id=p_request_id and actor=auth.uid()) then
  if p_kind<>'adjust_inventory' then raise exception 'Pedido reutilizado'; end if;
  return 'applied';
 end if;
 insert into private.inventory_requests(actor,request_id,command,result) values(auth.uid(),p_request_id,jsonb_build_object('type','cancelled','kind',p_kind,'household',p_household),'00000000-0000-0000-0000-000000000000'::uuid);
 return 'cancelled';
end $$;

