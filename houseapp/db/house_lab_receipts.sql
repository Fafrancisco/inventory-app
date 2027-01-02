-- Request receipts only. No account data or statement payload is copied here.
create table house_lab.finance_receipts (
 actor uuid not null, request_id uuid not null, status text not null
 check(status in ('applied-status','rejected','cancelled')),
 recorded_at timestamptz not null default now(), primary key(actor,request_id)
);
alter table house_lab.finance_receipts enable row level security;
revoke all on house_lab.finance_receipts from public,anon,authenticated,service_role;

create function house_lab.finance_command(expected bigint, payload jsonb, request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); answer jsonb; outcome text;
begin
 if u is null or request_id is null then raise insufficient_privilege using message='Access denied'; end if;
 perform pg_advisory_xact_lock(hashtextextended('lab-receipt-'||u||request_id,0));
 select r.status into outcome from house_lab.finance_receipts r
 where r.actor=u and r.request_id=finance_command.request_id;
 -- finance rechecks membership, grant, provider and session even for known IDs.
 -- A null payload seals an interrupted request, preventing late delivery.
 answer:=house_lab.finance(expected,case when outcome is null then payload end);
 if outcome is null then
  outcome:=case when payload is null then 'cancelled'
   when answer->>'saved'='true' then 'applied-status' else 'rejected' end;
  insert into house_lab.finance_receipts(actor,request_id,status) values(u,request_id,outcome);
 end if;
 return answer||jsonb_build_object('requestId',request_id,'outcome',outcome);
end $$;
revoke all on function house_lab.finance_command(bigint,jsonb,uuid) from public,anon,authenticated,service_role;
grant execute on function house_lab.finance_command(bigint,jsonb,uuid) to authenticated;
create function public.house_lab_finance_command(expected bigint,payload jsonb,request_id uuid)
returns jsonb language sql security invoker set search_path='' as 'select house_lab.finance_command(expected,payload,request_id)';
revoke all on function public.house_lab_finance_command(bigint,jsonb,uuid) from public,anon,authenticated,service_role;
grant execute on function public.house_lab_finance_command(bigint,jsonb,uuid) to authenticated;
notify pgrst,'reload schema';
