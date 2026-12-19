-- Create the article, associate its barcode and add one package atomically.
create function private.create_scanned_item(p_household uuid,p_article_name text,p_barcode text,p_name text,p_brand text,p_package_label text,p_request_id uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare previous private.inventory_requests; cmd jsonb; item_id uuid;
begin
 if not private.inventory_member(p_household) or p_request_id is null or p_article_name is null or length(btrim(p_article_name)) not between 1 and 150 or p_barcode is null or p_barcode !~ '^[0-9]{8,14}$' or p_name is null or length(btrim(p_name)) not between 1 and 200 or p_brand is null or length(p_brand)>200 or p_package_label is null or length(p_package_label)>200 then raise exception 'Dados inválidos ou sem acesso'; end if;
 cmd:=jsonb_build_object('type','create_scanned_item','household',p_household,'article_name',p_article_name,'barcode',p_barcode,'name',p_name,'brand',p_brand,'package_label',p_package_label);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text || p_request_id::text,0));
 select * into previous from private.inventory_requests where actor=auth.uid() and request_id=p_request_id;
 if found then if previous.command<>cmd then raise exception 'Pedido reutilizado'; end if; return previous.result; end if;
 insert into public.inventory_items(household_id,name,quantity,minimum,unit,location) values(p_household,btrim(p_article_name),0,1,'un','') returning id into item_id;
 insert into public.household_products(household_id,barcode,item_id,name,brand,package_label) values(p_household,p_barcode,item_id,btrim(p_name),p_brand,p_package_label) on conflict do nothing;
 if not found then raise exception 'Produto associado a outro artigo'; end if;
 perform private.adjust_inventory(p_household,item_id,1,p_request_id);
 insert into private.inventory_requests(actor,request_id,command,result) values(auth.uid(),p_request_id,cmd,item_id);
 return item_id;
end $$;
revoke all on function private.create_scanned_item(uuid,text,text,text,text,text,uuid) from public,anon,authenticated;
grant execute on function private.create_scanned_item(uuid,text,text,text,text,text,uuid) to authenticated;
create function public.create_scanned_item(p_household uuid,p_article_name text,p_barcode text,p_name text,p_brand text,p_package_label text,p_request_id uuid) returns uuid language sql security invoker set search_path='' as $$ select private.create_scanned_item(p_household,p_article_name,p_barcode,p_name,p_brand,p_package_label,p_request_id) $$;
revoke all on function public.create_scanned_item(uuid,text,text,text,text,text,uuid) from public,anon;
grant execute on function public.create_scanned_item(uuid,text,text,text,text,text,uuid) to authenticated;
