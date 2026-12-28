-- NOT EXECUTED. Approved isolated PG17 with matching full schema + existing hotel_qa guard only. Never production.
-- Clean QA only. All fixtures and mutations are rolled back.
begin;
select pg_temp.assert_approved_existing_local_runtime();

create temporary table early_check_in_qa_context(
  actor_id uuid,customer_id uuid,dog_id uuid,other_dog_id uuid,
  contract_id uuid,room_id uuid,room_type_id uuid,calendar_id uuid,schedule_type_id uuid
) on commit drop;

do $$
declare actor uuid; customer uuid:=gen_random_uuid(); dog uuid:=gen_random_uuid(); other_dog uuid:=gen_random_uuid();
  contract uuid:=gen_random_uuid(); room uuid; room_type uuid; calendar uuid; schedule_type uuid;
begin
  select membership.profile_id into actor
  from public.operation_memberships membership
  join public.profiles profile on profile.id=membership.profile_id
  where membership.is_active and membership.role in ('owner','manager')
    and profile.is_active and profile.account_status='active'
  order by case membership.role when 'owner' then 0 else 1 end,membership.profile_id limit 1;
  select hotel_room.id,hotel_room.room_type_id into room,room_type
  from public.hotel_rooms hotel_room
  join public.hotel_room_types kind on kind.id=hotel_room.room_type_id
  where hotel_room.id=current_setting('pnm.qa.room_id')::uuid
    and hotel_room.is_active and hotel_room.archived_at is null and kind.is_active and kind.archived_at is null
  order by kind.sort_order,hotel_room.sort_order,hotel_room.id limit 1;
  select c.id,st.id into calendar,schedule_type
  from public.operation_calendars c
  join public.business_units unit on unit.id=c.business_unit_id and unit.code='hotel'
  join public.operation_calendar_schedule_types mapping on mapping.calendar_id=c.id and mapping.is_active and mapping.archived_at is null
  join public.operation_schedule_types st on st.id=mapping.schedule_type_id and st.is_active
  where c.is_active order by c.sort_order,st.sort_order limit 1;
  if actor is null or room is null or calendar is null or schedule_type is null then
    raise exception 'STOP_LONG_STAY_PHYSICAL_START_QA_REFERENCE';
  end if;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
  insert into public.customers(id,name,phone,is_active) values(customer,'Long Stay Physical Start QA','01000000984',true);
  insert into public.dogs(id,customer_id,name,is_active) values
    (dog,customer,'Physical Start Target',true),(other_dog,customer,'Physical Start Other',true);
  insert into public.long_stay_contracts(id,customer_id,dog_id,started_on,preferred_room_type_id,preferred_room_id,
    create_request_id,created_by,updated_by)
  values(contract,customer,dog,((statement_timestamp() at time zone 'Asia/Seoul')::date-2),room_type,room,gen_random_uuid(),actor,actor);
  insert into early_check_in_qa_context values(actor,customer,dog,other_dog,contract,room,room_type,calendar,schedule_type);
end;
$$;

create function pg_temp.add_hotel_allocation(p_from timestamptz,p_until timestamptz) returns void language plpgsql as $$
declare c early_check_in_qa_context%rowtype; stay uuid:=gen_random_uuid(); capacity uuid:=gen_random_uuid();
begin
  select * into c from early_check_in_qa_context;
  insert into public.hotel_stays(id,dog_id,request_id,created_by,updated_by) values(stay,c.other_dog_id,gen_random_uuid(),c.actor_id,c.actor_id);
  insert into public.hotel_capacity_reservations(id,source_kind,hotel_stay_id,room_type_id,reserved_from,reserved_until,created_by,updated_by)
    values(capacity,'stay',stay,c.room_type_id,p_from,p_until,c.actor_id,c.actor_id);
  insert into public.hotel_room_allocations(capacity_reservation_id,room_id,allocated_from,allocated_until,created_by,updated_by)
    values(capacity,c.room_id,p_from,p_until,c.actor_id,c.actor_id);
end;
$$;


-- All times are yesterday in KST, never future actual arrivals.
create temporary table early_runtime_qa_context(
 actor uuid,contract uuid,stay uuid,contract_version integer,stay_version integer,
 planned timestamptz,actual timestamptz,request uuid,monthly_before jsonb
) on commit drop;
do $$ declare c early_check_in_qa_context%rowtype; day date:=(statement_timestamp() at time zone 'Asia/Seoul')::date-1;
 result jsonb; stay uuid;
begin
 select * into c from early_check_in_qa_context;
 result:=public.confirm_long_stay_month_v2(c.contract_id,1,date_trunc('month',day)::date,day,
   c.calendar_id,c.schedule_type_id,time '15:00',false,c.room_type_id,c.room_id,array[c.actor_id],'synthetic early QA',gen_random_uuid());
 stay:=(result->>'hotelStayId')::uuid;
 insert into early_runtime_qa_context select c.actor_id,c.contract_id,stay,
   (select version from public.long_stay_contracts where id=c.contract_id),
   (select version from public.hotel_stays where id=stay),
   (day+time '15:00') at time zone 'Asia/Seoul',(day+time '14:00') at time zone 'Asia/Seoul',gen_random_uuid(),
   (select jsonb_agg(to_jsonb(m) order by m.id) from public.long_stay_monthly_occupancies m where m.long_stay_contract_id=c.contract_id);
end $$;
set constraints all immediate;
set constraints all deferred;
grant select on early_runtime_qa_context,early_check_in_qa_context to authenticated;
create function pg_temp.checkin(p_at timestamptz,p_request uuid default null) returns jsonb language plpgsql as $$
declare c early_runtime_qa_context%rowtype;
begin select * into c from early_runtime_qa_context;
 return public.complete_long_stay_check_in(c.contract,c.contract_version,c.stay_version,p_at,'synthetic early QA',coalesce(p_request,c.request));
end $$;
create function pg_temp.assert_state(p_at timestamptz default null) returns void language plpgsql as $$
declare c early_runtime_qa_context%rowtype; s public.hotel_stays%rowtype; cap public.hotel_capacity_reservations%rowtype;
 a public.hotel_room_allocations%rowtype; schedule public.operation_schedules%rowtype;
begin
 select * into c from early_runtime_qa_context;
 select * into s from public.hotel_stays where id=c.stay;
 select * into cap from public.hotel_capacity_reservations where hotel_stay_id=c.stay and archived_at is null;
 select * into a from public.hotel_room_allocations where capacity_reservation_id=cap.id and archived_at is null;
 select os.* into strict schedule from public.operation_schedules os join public.hotel_stay_schedule_events e on e.operation_schedule_id=os.id
 where e.hotel_stay_id=c.stay and e.event_kind='check_in' and e.archived_at is null;
 if s.checked_in_at is distinct from p_at or cap.reserved_from<>coalesce(p_at,c.planned)
   or a.allocated_from<>coalesce(p_at,c.planned) or cap.reserved_until<>'infinity'::timestamptz
   or a.allocated_until<>'infinity'::timestamptz or a.room_id<>(select room_id from early_check_in_qa_context)
   or schedule.starts_at<>c.planned or schedule.status<>(case when p_at is null then 'scheduled' else 'completed' end)
   or (select status from public.long_stay_contracts where id=c.contract)<>(case when p_at is null then 'pending' else 'active' end)
   or (select count(*) from public.long_stay_operation_audit_events where request_id=c.request)<>(case when p_at is null then 0 else 1 end)
   or (select jsonb_agg(to_jsonb(m) order by m.id) from public.long_stay_monthly_occupancies m where m.long_stay_contract_id=c.contract) is distinct from c.monthly_before
 then raise exception 'STOP_EARLY_CHECK_IN_STATE_OR_INVARIANT'; end if;
end $$;

-- Actual public RPC privilege (not a superuser call). Self-exclusion, infinity, original schedule and replay.
savepoint early_success;
set local role authenticated;
select pg_temp.checkin(actual) from early_runtime_qa_context;
set local role none;
set constraints all immediate;
select pg_temp.assert_state(actual) from early_runtime_qa_context;
set local role authenticated;
do $$ declare result jsonb; begin
 result:=pg_temp.checkin((select actual from early_runtime_qa_context));
 if (result->>'replayed')::boolean is distinct from true then raise exception 'STOP_REPLAY'; end if;
 begin perform pg_temp.checkin((select actual from early_runtime_qa_context),gen_random_uuid()); raise exception 'STOP_DUPLICATE_ALLOWED';
 exception when sqlstate 'PT409' then null; end;
end $$;
rollback to savepoint early_success;
select pg_temp.assert_state();

-- Prior normal 15:00 path remains unchanged.
savepoint normal_success;
set local role authenticated;
select pg_temp.checkin(planned) from early_runtime_qa_context;
set local role none;
set constraints all immediate;
select pg_temp.assert_state(planned) from early_runtime_qa_context;
rollback to savepoint normal_success;

-- Same-room 14:00-14:30 historical reservation blocks expansion without any partial update.
savepoint overlap;
select pg_temp.add_hotel_allocation(actual-interval '1 hour',actual+interval '30 minutes') from early_runtime_qa_context;
set local role authenticated;
do $$ begin
 begin perform pg_temp.checkin((select actual from early_runtime_qa_context)); raise exception 'STOP_OVERLAP_ALLOWED';
 exception when exclusion_violation then null; end;
end $$;
set local role none;
select pg_temp.assert_state();
rollback to savepoint overlap;

-- Half-open turnover: a completed allocation ending exactly 14:00 does not collide.
savepoint turnover;
select pg_temp.add_hotel_allocation(actual-interval '1 hour',actual) from early_runtime_qa_context;
set local role authenticated;
select pg_temp.checkin(actual) from early_runtime_qa_context;
set local role none;
set constraints all immediate;
select pg_temp.assert_state(actual) from early_runtime_qa_context;
rollback to savepoint turnover;

-- Missing auth and private helper direct calls cannot mutate.
savepoint unauthorized;
select set_config('request.jwt.claim.sub','',true),set_config('request.jwt.claims','{"role":"authenticated"}',true);
set local role authenticated;
do $$ begin
 begin perform pg_temp.checkin((select actual from early_runtime_qa_context)); raise exception 'STOP_UNAUTHORIZED_ALLOWED';
 exception when insufficient_privilege then null; end;
 begin perform public.prepare_long_stay_early_check_in_internal_v1(null,null,null,null); raise exception 'STOP_HELPER_PUBLIC';
 exception when insufficient_privilege then null; end;
end $$;
rollback to savepoint unauthorized;
select pg_temp.assert_state();

-- Forced outer transaction failure rolls capacity, allocation, stay, schedule and audit back together.
savepoint atomic_failure;
set local role authenticated;
do $$ begin
 begin
   perform pg_temp.checkin((select actual from early_runtime_qa_context));
   raise exception using errcode='P0004',message='synthetic downstream failure';
 exception when assert_failure then null; end;
end $$;
set local role none;
select pg_temp.assert_state();
rollback to savepoint atomic_failure;
rollback;
