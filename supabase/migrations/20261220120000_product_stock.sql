-- Existing article balances remain unallocated because historical scans do not
-- identify which commercial products are still present.
alter table public.household_products add column quantity integer not null default 0 check(quantity between 0 and 999999999);

-- All mutations lock the parent item first. Direct table writes are not granted.
-- This guard also covers changes to the article unit and generic adjustments.
create or replace function private.ensure_active_inventory_item() returns trigger language plpgsql security invoker set search_path='' as $$
declare allocated bigint;
begin
 if old.archived_at is not null and new.quantity is distinct from old.quantity then raise exception 'Artigo arquivado'; end if;
 select coalesce(sum(quantity),0) into allocated from public.household_products where household_id=old.household_id and item_id=old.id;
 if allocated > 0 and new.unit <> 'un' then raise exception 'Consome ou ajusta as embalagens antes de alterar a unidade'; end if;
 if new.quantity < allocated then raise exception 'Escolhe o produto a consumir'; end if;
 return new;
end $$;

create or replace function private.adjust_inventory(p_household uuid,p_item uuid,p_delta numeric,p_request_id uuid) returns public.inventory_movements language plpgsql security definer set search_path='' as $$
declare existing public.inventory_movements; item public.inventory_items; cmd jsonb;
begin
 if not private.inventory_member(p_household) or p_item is null or p_request_id is null or p_delta is null or p_delta=0 or abs(p_delta)>999999999.999 or scale(p_delta)>3 then raise exception 'Dados inválidos ou sem acesso'; end if;
 cmd:=jsonb_build_object('item',p_item,'delta',p_delta,'actor',auth.uid());
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_household::text || p_request_id::text,0));
 -- Requests from other command kinds cannot be reinterpreted as generic adjustments.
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

create or replace function private.add_scanned_product(p_household uuid,p_item uuid,p_barcode text,p_name text,p_brand text,p_package_label text,p_request_id uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare previous private.inventory_requests; cmd jsonb; associated uuid; item public.inventory_items;
begin
 if not private.inventory_member(p_household) or p_request_id is null or p_item is null or p_barcode is null or p_barcode !~ '^[0-9]{8,14}$' or p_name is null or length(btrim(p_name)) not between 1 and 200 or p_brand is null or length(p_brand)>200 or p_package_label is null or length(p_package_label)>200 then raise exception 'Dados inválidos ou sem acesso'; end if;
 cmd:=jsonb_build_object('type','scan','household',p_household,'item',p_item,'barcode',p_barcode,'name',p_name,'brand',p_brand,'package_label',p_package_label);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text || p_request_id::text,0));
 select * into previous from private.inventory_requests where actor=auth.uid() and request_id=p_request_id;
 if found then if previous.command<>cmd then raise exception 'Pedido reutilizado'; end if; return previous.result; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_household::text || p_request_id::text,0));
 if exists(select 1 from public.inventory_movements where household_id=p_household and request_id=p_request_id) then raise exception 'Pedido reutilizado'; end if;
 select * into item from public.inventory_items where household_id=p_household and id=p_item and archived_at is null for update;
 if not found or item.unit<>'un' then raise exception 'Artigo inválido'; end if;
 insert into public.household_products(household_id,barcode,item_id,name,brand,package_label) values(p_household,p_barcode,p_item,btrim(p_name),p_brand,p_package_label) on conflict (household_id,barcode) do nothing;
 select item_id into associated from public.household_products where household_id=p_household and barcode=p_barcode;
 if associated <> p_item then raise exception 'Produto associado a outro artigo'; end if;
 perform private.adjust_inventory(p_household,p_item,1,p_request_id);
 update public.household_products set quantity=quantity+1 where household_id=p_household and barcode=p_barcode and item_id=p_item;
 insert into private.inventory_requests(actor,request_id,command,result) values(auth.uid(),p_request_id,cmd,p_item);
 return p_item;
end $$;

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
 insert into public.inventory_items(household_id,name,quantity,minimum,unit,location) values(p_household,btrim(p_article_name),0,1,'un','') returning id into created_id;
 insert into public.household_products(household_id,barcode,item_id,name,brand,package_label) values(p_household,p_barcode,created_id,btrim(p_name),p_brand,p_package_label) on conflict do nothing;
 if not found then raise exception 'Produto associado a outro artigo'; end if;
 perform private.adjust_inventory(p_household,created_id,1,p_request_id);
 update public.household_products hp set quantity=hp.quantity+1 where hp.household_id=p_household and hp.barcode=p_barcode and hp.item_id=created_id;
 insert into private.inventory_requests(actor,request_id,command,result) values(auth.uid(),p_request_id,cmd,created_id);
 return created_id;
end $$;

-- The product is adjusted before the parent when decreasing, after it when
-- increasing. This preserves the invariant throughout the transaction.
create function private.adjust_product_stock(p_household uuid,p_item uuid,p_barcode text,p_delta integer,p_request_id uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare previous private.inventory_requests; cmd jsonb; item public.inventory_items; product public.household_products;
begin
 if not private.inventory_member(p_household) or p_item is null or p_request_id is null or p_barcode is null or p_barcode !~ '^[0-9]{8,14}$' or p_delta is null or p_delta=0 or p_delta < -999999999 or p_delta > 999999999 then raise exception 'Dados inválidos ou sem acesso'; end if;
 cmd:=jsonb_build_object('type','adjust_product','household',p_household,'item',p_item,'barcode',p_barcode,'delta',p_delta);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text || p_request_id::text,0));
 select * into previous from private.inventory_requests where actor=auth.uid() and request_id=p_request_id;
 if found then if previous.command<>cmd then raise exception 'Pedido reutilizado'; end if; return previous.result; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_household::text || p_request_id::text,0));
 if exists(select 1 from public.inventory_movements where household_id=p_household and request_id=p_request_id) then raise exception 'Pedido reutilizado'; end if;
 select * into item from public.inventory_items where household_id=p_household and id=p_item and archived_at is null for update;
 if not found or item.unit<>'un' then raise exception 'Artigo inválido'; end if;
 select * into product from public.household_products where household_id=p_household and barcode=p_barcode and item_id=p_item for update;
 if not found or product.quantity::bigint+p_delta<0 or product.quantity::bigint+p_delta>999999999 then raise exception 'Quantidade de produto inválida'; end if;
 if p_delta<0 then update public.household_products set quantity=quantity+p_delta where household_id=p_household and barcode=p_barcode; end if;
 perform private.adjust_inventory(p_household,p_item,p_delta,p_request_id);
 if p_delta>0 then update public.household_products set quantity=quantity+p_delta where household_id=p_household and barcode=p_barcode; end if;
 insert into private.inventory_requests(actor,request_id,command,result) values(auth.uid(),p_request_id,cmd,p_item);
 return p_item;
end $$;
revoke all on function private.adjust_product_stock(uuid,uuid,text,integer,uuid) from public,anon,authenticated;
grant execute on function private.adjust_product_stock(uuid,uuid,text,integer,uuid) to authenticated;
create function public.adjust_product_stock(p_household uuid,p_item uuid,p_barcode text,p_delta integer,p_request_id uuid) returns uuid language sql security invoker set search_path='' as $$ select private.adjust_product_stock(p_household,p_item,p_barcode,p_delta,p_request_id) $$;
revoke all on function public.adjust_product_stock(uuid,uuid,text,integer,uuid) from public,anon;
grant execute on function public.adjust_product_stock(uuid,uuid,text,integer,uuid) to authenticated;
