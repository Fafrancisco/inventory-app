-- Cancellation is a durable decision, not a local deletion. The actor lock
-- serializes cancellation with every command, including an in-flight adjustment.
create or replace function private.adjust_inventory(p_household uuid,p_item uuid,p_delta numeric,p_request_id uuid) returns public.inventory_movements language plpgsql security definer set search_path='' as $$
declare existing public.inventory_movements; item public.inventory_items; cmd jsonb;
begin
 if not private.inventory_member(p_household) or p_item is null or p_request_id is null or p_delta is null or p_delta=0 or abs(p_delta)>999999999.999 or scale(p_delta)>3 then raise exception 'Dados inválidos ou sem acesso'; end if;
 cmd:=jsonb_build_object('item',p_item,'delta',p_delta,'actor',auth.uid());
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text || p_request_id::text,0));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_household::text || p_request_id::text,0));
 if exists(select 1 from private.inventory_requests where actor=auth.uid() and request_id=p_request_id) then raise exception 'Pedido reutilizado'; end if;
 select * into existing from public.inventory_movements where household_id=p_household and request_id=p_request_id;
 if found then if existing.command<>cmd then raise exception 'Pedido reutilizado'; end if; return existing; end if;
 select * into item from public.inventory_items where household_id=p_household and id=p_item for update;
 if not found or item.archived_at is not null then raise exception 'Artigo não encontrado'; end if;
 if item.quantity+p_delta < 0 or item.quantity+p_delta>999999999.999 then raise exception 'Quantidade fora dos limites'; end if;
 update public.inventory_items set quantity=quantity+p_delta,updated_at=now() where id=p_item and household_id=p_household;
 insert into public.inventory_movements(household_id,item_id,actor,request_id,command,delta,quantity_after) values(p_household,p_item,auth.uid(),p_request_id,cmd,p_delta,item.quantity+p_delta) returning * into existing;
 return existing;
end $$;

create function private.resolve_pending_command(p_request_id uuid,p_household uuid,p_kind text) returns text language plpgsql security definer set search_path='' as $$
declare previous private.inventory_requests;
begin
 if auth.uid() is null or p_request_id is null or p_kind is null or p_kind not in ('create_household','create_inventory_item','adjust_inventory','manage_inventory_item','add_scanned_product','create_scanned_item','adjust_product_stock') or (p_kind='create_household' and p_household is not null) or (p_kind<>'create_household' and p_household is null) then raise exception 'Dados inválidos'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text || p_request_id::text,0));
 if p_household is not null then perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_household::text || p_request_id::text,0)); end if;
 select * into previous from private.inventory_requests where actor=auth.uid() and request_id=p_request_id;
 if found then
  if previous.command->>'type'='cancelled' then
   if previous.command->>'kind'<>p_kind or (previous.command->>'household')::uuid is distinct from p_household then raise exception 'Pedido reutilizado'; end if;
   return 'cancelled';
  end if;
  if previous.command->>'type' <> (case p_kind when 'create_household' then 'household' when 'create_inventory_item' then 'item' when 'manage_inventory_item' then 'manage' when 'add_scanned_product' then 'scan' when 'create_scanned_item' then 'create_scanned_item' when 'adjust_product_stock' then 'adjust_product' else '' end) or (p_kind<>'create_household' and (previous.command->>'household')::uuid is distinct from p_household) then raise exception 'Pedido reutilizado'; end if;
  return 'applied';
 end if;
 if exists(select 1 from public.inventory_movements where household_id=p_household and request_id=p_request_id and actor=auth.uid()) then
  if p_kind<>'adjust_inventory' then raise exception 'Pedido reutilizado'; end if;
  return 'applied';
 end if;
 insert into private.inventory_requests(actor,request_id,command,result) values(auth.uid(),p_request_id,jsonb_build_object('type','cancelled','kind',p_kind,'household',p_household),'00000000-0000-0000-0000-000000000000'::uuid);
 return 'cancelled';
end $$;
revoke all on function private.resolve_pending_command(uuid,uuid,text) from public,anon,authenticated;
grant execute on function private.resolve_pending_command(uuid,uuid,text) to authenticated;
create function public.resolve_pending_command(p_request_id uuid,p_household uuid,p_kind text) returns text language sql security invoker set search_path='' as $$ select private.resolve_pending_command(p_request_id,p_household,p_kind) $$;
revoke all on function public.resolve_pending_command(uuid,uuid,text) from public,anon;
grant execute on function public.resolve_pending_command(uuid,uuid,text) to authenticated;
