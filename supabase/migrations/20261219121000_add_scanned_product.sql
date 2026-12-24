-- Associate a barcode and increment the household article in one transaction.
create function private.add_scanned_product(p_household uuid, p_item uuid, p_barcode text, p_name text, p_brand text, p_package_label text, p_request_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare previous private.inventory_requests; cmd jsonb; associated uuid; item public.inventory_items;
begin
 if not private.inventory_member(p_household) or p_request_id is null or p_item is null or p_barcode is null or p_barcode !~ '^[0-9]{8,14}$' or p_name is null or length(btrim(p_name)) not between 1 and 200 or p_brand is null or length(p_brand)>200 or p_package_label is null or length(p_package_label)>200 then raise exception 'Dados inválidos ou sem acesso'; end if;
 cmd := jsonb_build_object('type','scan','household',p_household,'item',p_item,'barcode',p_barcode,'name',p_name,'brand',p_brand,'package_label',p_package_label);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text || p_request_id::text,0));
 select * into previous from private.inventory_requests where actor=auth.uid() and request_id=p_request_id;
 if found then if previous.command<>cmd then raise exception 'Pedido reutilizado'; end if; return previous.result; end if;
 select * into item from public.inventory_items where household_id=p_household and id=p_item and archived_at is null for update;
 if not found or item.unit <> 'un' then raise exception 'Artigo inválido'; end if;
 insert into public.household_products(household_id,barcode,item_id,name,brand,package_label)
 values(p_household,p_barcode,p_item,btrim(p_name),p_brand,p_package_label)
 on conflict (household_id,barcode) do nothing;
 select item_id into associated from public.household_products where household_id=p_household and barcode=p_barcode;
 if associated <> p_item then raise exception 'Produto associado a outro artigo'; end if;
 perform private.adjust_inventory(p_household,p_item,1,p_request_id);
 insert into private.inventory_requests(actor,request_id,command,result) values(auth.uid(),p_request_id,cmd,p_item);
 return p_item;
end $$;
revoke all on function private.add_scanned_product(uuid,uuid,text,text,text,text,uuid) from public, anon, authenticated;
create function public.add_scanned_product(p_household uuid,p_item uuid,p_barcode text,p_name text,p_brand text,p_package_label text,p_request_id uuid) returns uuid language sql security invoker set search_path='' as $$ select private.add_scanned_product(p_household,p_item,p_barcode,p_name,p_brand,p_package_label,p_request_id) $$;
revoke all on function public.add_scanned_product(uuid,uuid,text,text,text,text,uuid) from public, anon;
grant execute on function private.add_scanned_product(uuid,uuid,text,text,text,text,uuid) to authenticated;
grant execute on function public.add_scanned_product(uuid,uuid,text,text,text,text,uuid) to authenticated;
