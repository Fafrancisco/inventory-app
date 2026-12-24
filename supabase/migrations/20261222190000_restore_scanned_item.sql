-- Restores an archived article and adds one identified package atomically.
create function private.restore_scanned_item(p_household uuid,p_item uuid,p_barcode text,p_request_id uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare previous private.inventory_requests; cmd jsonb; item public.inventory_items; product public.household_products;
begin
 if not private.inventory_member(p_household) or p_item is null or p_request_id is null or p_barcode is null or p_barcode !~ '^[0-9]{8,14}$' then raise exception 'Dados inválidos ou sem acesso'; end if;
 cmd:=jsonb_build_object('type','restore_scan','household',p_household,'item',p_item,'barcode',p_barcode);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text || p_request_id::text,0));
 select * into previous from private.inventory_requests where actor=auth.uid() and request_id=p_request_id;
 if found then if previous.command<>cmd then raise exception 'Pedido reutilizado'; end if; return previous.result; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_household::text || p_request_id::text,0));
 if exists(select 1 from public.inventory_movements where household_id=p_household and request_id=p_request_id) then raise exception 'Pedido reutilizado'; end if;
 select * into item from public.inventory_items where household_id=p_household and id=p_item for update;
 if not found or item.unit<>'un' then raise exception 'Artigo inválido'; end if;
 select * into product from public.household_products where household_id=p_household and item_id=p_item and barcode=p_barcode for update;
 if not found or product.quantity>=999999999 then raise exception 'Produto inválido'; end if;
 if item.archived_at is not null then update public.inventory_items set archived_at=null,updated_at=now() where id=p_item and household_id=p_household; end if;
 perform private.adjust_inventory(p_household,p_item,1,p_request_id);
 update public.household_products set quantity=quantity+1 where household_id=p_household and item_id=p_item and barcode=p_barcode;
 insert into private.inventory_requests(actor,request_id,command,result) values(auth.uid(),p_request_id,cmd,p_item);
 return p_item;
end $$;
revoke all on function private.restore_scanned_item(uuid,uuid,text,uuid) from public,anon,authenticated;
grant execute on function private.restore_scanned_item(uuid,uuid,text,uuid) to authenticated;
create function public.restore_scanned_item(p_household uuid,p_item uuid,p_barcode text,p_request_id uuid) returns uuid language sql security invoker set search_path='' as $$ select private.restore_scanned_item(p_household,p_item,p_barcode,p_request_id) $$;
revoke all on function public.restore_scanned_item(uuid,uuid,text,uuid) from public,anon;
grant execute on function public.restore_scanned_item(uuid,uuid,text,uuid) to authenticated;

create or replace function private.resolve_pending_command(p_request_id uuid,p_household uuid,p_kind text) returns text language plpgsql security definer set search_path='' as $$
declare previous private.inventory_requests;
begin
 if auth.uid() is null or p_request_id is null or p_kind is null or p_kind not in ('create_household','create_inventory_item','adjust_inventory','manage_inventory_item','add_scanned_product','create_scanned_item','adjust_product_stock','restore_scanned_item') or (p_kind='create_household' and p_household is not null) or (p_kind<>'create_household' and p_household is null) then raise exception 'Dados inválidos'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text || p_request_id::text,0));
 if p_household is not null then perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_household::text || p_request_id::text,0)); end if;
 select * into previous from private.inventory_requests where actor=auth.uid() and request_id=p_request_id;
 if found then
  if previous.command->>'type'='cancelled' then
   if previous.command->>'kind'<>p_kind or (previous.command->>'household')::uuid is distinct from p_household then raise exception 'Pedido reutilizado'; end if;
   return 'cancelled';
  end if;
  if previous.command->>'type' <> (case p_kind when 'create_household' then 'household' when 'create_inventory_item' then 'item' when 'manage_inventory_item' then 'manage' when 'add_scanned_product' then 'scan' when 'create_scanned_item' then 'create_scanned_item' when 'adjust_product_stock' then 'adjust_product' when 'restore_scanned_item' then 'restore_scan' else '' end) or (p_kind<>'create_household' and (previous.command->>'household')::uuid is distinct from p_household) then raise exception 'Pedido reutilizado'; end if;
  return 'applied';
 end if;
 if exists(select 1 from public.inventory_movements where household_id=p_household and request_id=p_request_id and actor=auth.uid()) then
  if p_kind<>'adjust_inventory' then raise exception 'Pedido reutilizado'; end if;
  return 'applied';
 end if;
 insert into private.inventory_requests(actor,request_id,command,result) values(auth.uid(),p_request_id,jsonb_build_object('type','cancelled','kind',p_kind,'household',p_household),'00000000-0000-0000-0000-000000000000'::uuid);
 return 'cancelled';
end $$;
