-- Metadata changes and archiving are retry-safe and retain movement history.
alter table public.inventory_items add column archived_at timestamptz;
create function private.manage_inventory_item(p_household uuid,p_item uuid,p_name text,p_minimum numeric,p_unit text,p_location text,p_archive boolean,p_request_id uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare previous private.inventory_requests; cmd jsonb; found_id uuid; begin
 if not private.inventory_member(p_household) or p_request_id is null or p_item is null or p_archive is null then raise exception 'Dados inválidos ou sem acesso'; end if;
 if not p_archive and (p_name is null or length(btrim(p_name)) not between 1 and 150 or p_minimum is null or p_minimum < 0 or p_minimum > 999999999.999 or scale(p_minimum)>3 or p_unit is null or length(btrim(p_unit)) not between 1 and 20 or p_location is null or length(p_location)>100) then raise exception 'Dados inválidos'; end if;
 cmd:=jsonb_build_object('type','manage','household',p_household,'item',p_item,'name',p_name,'minimum',p_minimum,'unit',p_unit,'location',p_location,'archive',p_archive);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text || p_request_id::text,0));
 select * into previous from private.inventory_requests where actor=auth.uid() and request_id=p_request_id;
 if found then if previous.command<>cmd then raise exception 'Pedido reutilizado'; end if; return previous.result; end if;
 if p_archive then
   update public.inventory_items set archived_at=now(),updated_at=now() where id=p_item and household_id=p_household and archived_at is null returning id into found_id;
 else
   update public.inventory_items set name=btrim(p_name),minimum=p_minimum,unit=btrim(p_unit),location=btrim(p_location),updated_at=now() where id=p_item and household_id=p_household and archived_at is null returning id into found_id;
 end if;
 if found_id is null then raise exception 'Artigo não encontrado'; end if;
 insert into private.inventory_requests values(auth.uid(),p_request_id,cmd,found_id);
 return found_id;
end $$;
revoke all on function private.manage_inventory_item(uuid,uuid,text,numeric,text,text,boolean,uuid) from public,anon;
grant execute on function private.manage_inventory_item(uuid,uuid,text,numeric,text,text,boolean,uuid) to authenticated;
create function public.manage_inventory_item(p_household uuid,p_item uuid,p_name text,p_minimum numeric,p_unit text,p_location text,p_archive boolean,p_request_id uuid) returns uuid language sql security invoker set search_path='' as $$ select private.manage_inventory_item(p_household,p_item,p_name,p_minimum,p_unit,p_location,p_archive,p_request_id) $$;
revoke all on function public.manage_inventory_item(uuid,uuid,text,numeric,text,text,boolean,uuid) from public,anon;
grant execute on function public.manage_inventory_item(uuid,uuid,text,numeric,text,text,boolean,uuid) to authenticated;
-- Prevent stock adjustments after an item is archived, including races with archiving.
create function private.ensure_active_inventory_item() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if old.archived_at is not null and new.quantity is distinct from old.quantity then raise exception 'Artigo arquivado'; end if;
 return new;
end $$;
create trigger inventory_item_archive_guard before update on public.inventory_items for each row execute function private.ensure_active_inventory_item();
