-- Let both scanner overloads inherit the same threshold as a new article.
alter table public.inventory_items alter column minimum set default 0;

create or replace function private.create_scanned_item(p_household uuid,p_article_name text,p_barcode text,p_name text,p_brand text,p_package_label text,p_request_id uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare previous private.inventory_requests; cmd jsonb; created_id uuid;
begin
 if not private.inventory_member(p_household) or p_request_id is null or p_article_name is null or length(btrim(p_article_name)) not between 1 and 150 or p_barcode is null or p_barcode !~ '^[0-9]{8,14}$' or p_name is null or length(btrim(p_name)) not between 1 and 200 or p_brand is null or length(p_brand)>200 or p_package_label is null or length(p_package_label)>200 then raise exception 'Dados inválidos ou sem acesso'; end if;
 cmd:=jsonb_build_object('type','create_scanned_item','household',p_household,'article_name',p_article_name,'barcode',p_barcode,'name',p_name,'brand',p_brand,'package_label',p_package_label);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text || p_request_id::text,0));
 select * into previous from private.inventory_requests where actor=auth.uid() and request_id=p_request_id;
 if found then if previous.command<>cmd then raise exception 'Pedido reutilizado'; end if; return previous.result; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_household::text || p_request_id::text,0));
 if exists(select 1 from public.inventory_movements where household_id=p_household and request_id=p_request_id) then raise exception 'Pedido reutilizado'; end if;
 insert into public.inventory_items(household_id,name,quantity,minimum,unit,location) values(p_household,btrim(p_article_name),0,default,'un','') returning id into created_id;
 insert into public.household_products(household_id,barcode,item_id,name,brand,package_label) values(p_household,p_barcode,created_id,btrim(p_name),p_brand,p_package_label) on conflict do nothing;
 if not found then raise exception 'Produto associado a outro artigo'; end if;
 perform private.adjust_inventory(p_household,created_id,1,p_request_id);
 update public.household_products hp set quantity=hp.quantity+1 where hp.household_id=p_household and hp.barcode=p_barcode and hp.item_id=created_id;
 insert into private.inventory_requests(actor,request_id,command,result) values(auth.uid(),p_request_id,cmd,created_id);
 return created_id;
end $$;

create or replace function private.create_scanned_item(p_household uuid,p_article_name text,p_barcode text,p_name text,p_brand text,p_package_label text,p_location text,p_request_id uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare previous private.inventory_requests; cmd jsonb; created_id uuid;
begin
 if auth.uid() is null or p_location is null or length(btrim(p_location)) not between 1 and 100 or not private.inventory_member(p_household) or p_request_id is null or p_article_name is null or length(btrim(p_article_name)) not between 1 and 150 or p_barcode is null or p_barcode !~ '^[0-9]{8,14}$' or p_name is null or length(btrim(p_name)) not between 1 and 200 or p_brand is null or length(p_brand)>200 or p_package_label is null or length(p_package_label)>200 then raise exception 'Dados inválidos ou sem acesso'; end if;
 cmd:=jsonb_build_object('type','create_scanned_item','household',p_household,'article_name',p_article_name,'barcode',p_barcode,'name',p_name,'brand',p_brand,'package_label',p_package_label,'location',btrim(p_location));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text || p_request_id::text,0));
 select * into previous from private.inventory_requests where actor=auth.uid() and request_id=p_request_id;
 if found then if previous.command<>cmd then raise exception 'Pedido reutilizado'; end if; return previous.result; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_household::text || p_request_id::text,0));
 if exists(select 1 from public.inventory_movements where household_id=p_household and request_id=p_request_id) then raise exception 'Pedido reutilizado'; end if;
 insert into public.inventory_items(household_id,name,quantity,minimum,unit,location) values(p_household,btrim(p_article_name),0,default,'un',btrim(p_location)) returning id into created_id;
 insert into public.household_products(household_id,barcode,item_id,name,brand,package_label) values(p_household,p_barcode,created_id,btrim(p_name),p_brand,p_package_label) on conflict do nothing;
 if not found then raise exception 'Produto associado a outro artigo'; end if;
 perform private.adjust_inventory(p_household,created_id,1,p_request_id);
 update public.household_products hp set quantity=hp.quantity+1 where hp.household_id=p_household and hp.barcode=p_barcode and hp.item_id=created_id;
 insert into private.inventory_requests(actor,request_id,command,result) values(auth.uid(),p_request_id,cmd,created_id);
 return created_id;
end $$;

-- Only reset the previous default. Keep quantities, archives, other thresholds
-- and explicit shopping requests unchanged.
update public.inventory_items set minimum=0, updated_at=now()
where archived_at is null and minimum=1;
