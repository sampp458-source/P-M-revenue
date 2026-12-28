-- Candidate only: execute after schema-equivalent PostgreSQL runtime QA.
-- Preserve the public RPC signature, ACL, original replay/audit/lifecycle path.
BEGIN;
SET LOCAL lock_timeout = '2s';
DO $guard$
DECLARE p record;
BEGIN
  SELECT * INTO p FROM pg_proc WHERE oid=to_regprocedure('public.complete_long_stay_check_in(uuid,integer,integer,timestamptz,text,uuid)');
  IF p.oid IS NULL OR md5(p.prosrc)<>'5a6a7f0517cc96fc41cd879f8b225dad'
    OR NOT p.prosecdef OR pg_get_userbyid(p.proowner)<>current_user
    OR p.proconfig IS DISTINCT FROM ARRAY['search_path=public, pg_temp']::text[]
    OR to_regprocedure('public.prepare_long_stay_early_check_in_internal_v1(uuid,integer,timestamptz,uuid)') IS NOT NULL THEN
    RAISE EXCEPTION 'STOP_LONG_STAY_EARLY_CHECK_IN_BASELINE';
  END IF;
  IF (SELECT md5(btrim(prosrc,E' \t\n\r')) FROM pg_proc WHERE oid=to_regprocedure('public.complete_hotel_check_in(uuid,integer,timestamptz,uuid)'))
      IS DISTINCT FROM '93457a694ffd6481c06be76edf3b9ac4' THEN
    RAISE EXCEPTION 'STOP_LONG_STAY_EARLY_CHECK_IN_CHILD_DRIFT';
  END IF;
  IF EXISTS (SELECT 1 FROM (VALUES
    ('hotel_capacity_reservations','hotel_capacity_reservations_total_capacity_guard'),
    ('hotel_room_allocations','hotel_room_allocations_room_type_guard'),
    ('hotel_room_allocations','hotel_physical_allocation_guard'),
    ('hotel_room_allocations','long_stay_allocation_runtime_invariant'),
    ('hotel_capacity_reservations','long_stay_capacity_runtime_invariant'),
    ('hotel_stays','hotel_stays_calendar_lifecycle_sync'),
    ('hotel_stays','hotel_physical_check_in_guard')
  ) required(table_name,trigger_name) WHERE NOT EXISTS (
    SELECT 1 FROM pg_trigger t WHERE t.tgrelid=to_regclass('public.'||required.table_name)
      AND t.tgname=required.trigger_name AND t.tgenabled='O' AND NOT t.tgisinternal
  )) THEN RAISE EXCEPTION 'STOP_LONG_STAY_EARLY_CHECK_IN_GUARDS'; END IF;
END $guard$;

CREATE FUNCTION public.prepare_long_stay_early_check_in_internal_v1(
  p_contract_id uuid,p_expected_stay_version integer,p_completed_at timestamptz,p_request_id uuid
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $body$
DECLARE
  actor uuid:=auth.uid();
  c public.long_stay_contracts%rowtype;
  s public.hotel_stays%rowtype;
  cap public.hotel_capacity_reservations%rowtype;
  alloc public.hotel_room_allocations%rowtype;
  n integer;
BEGIN
  IF actor IS NULL OR NOT public.is_active_operation_member() THEN
    RAISE EXCEPTION '장기호텔 입실 권한이 없습니다.' USING errcode='42501';
  END IF;
  IF p_contract_id IS NULL OR p_expected_stay_version IS NULL OR p_request_id IS NULL THEN
    RAISE EXCEPTION '장기호텔 입실 입력을 확인해 주세요.' USING errcode='22023';
  END IF;
  SELECT * INTO c FROM public.long_stay_contracts WHERE id=p_contract_id AND archived_at IS NULL FOR UPDATE;
  IF c.id IS NULL OR c.current_hotel_stay_id IS NULL THEN
    RAISE EXCEPTION '장기호텔 원래 예약을 확인해 주세요.' USING errcode='P0002';
  END IF;
  SELECT * INTO s FROM public.hotel_stays WHERE id=c.current_hotel_stay_id AND archived_at IS NULL FOR UPDATE;
  IF s.id IS NULL THEN RAISE EXCEPTION '활성 호텔 예약을 확인할 수 없습니다.' USING errcode='P0002'; END IF;
  IF s.version<>p_expected_stay_version OR s.checked_in_at IS NOT NULL OR s.checked_out_at IS NOT NULL
    OR c.status<>'pending' THEN
    RAISE EXCEPTION '이미 처리되었거나 예약이 변경되었습니다. 다시 조회해 주세요.' USING errcode='PT409';
  END IF;
  -- Null retains the previous normal RPC default; it never authorizes expansion.
  IF p_completed_at IS NULL THEN RETURN; END IF;
  IF NOT isfinite(p_completed_at) OR p_completed_at>statement_timestamp() THEN
    RAISE EXCEPTION '실제 입실 시각을 확인해 주세요.' USING errcode='22023';
  END IF;
  SELECT count(*) INTO n FROM public.hotel_capacity_reservations WHERE hotel_stay_id=s.id AND archived_at IS NULL;
  IF n<>1 THEN RAISE EXCEPTION '장기호텔 객실 연결을 다시 확인해 주세요.' USING errcode='22023'; END IF;
  SELECT * INTO cap FROM public.hotel_capacity_reservations WHERE hotel_stay_id=s.id AND archived_at IS NULL FOR UPDATE;
  IF p_completed_at>=cap.reserved_from THEN RETURN; END IF;
  IF current_setting('transaction_isolation')<>'read committed' THEN
    RAISE EXCEPTION '조기 입실은 새로 조회한 일반 트랜잭션에서 처리해 주세요.' USING errcode='22023';
  END IF;
  -- Same business day only: no contract-date, monthly/billing or historic repair.
  IF (p_completed_at AT TIME ZONE 'Asia/Seoul')::date<>(cap.reserved_from AT TIME ZONE 'Asia/Seoul')::date
    OR (p_completed_at AT TIME ZONE 'Asia/Seoul')::date<c.started_on
    OR cap.reserved_until<>'infinity'::timestamptz OR cap.quantity<>1
    OR cap.daycare_schedule_id IS NOT NULL OR cap.physical_occupancy_id IS NOT NULL
    OR cap.shared_room_group_id IS NOT NULL
    OR EXISTS(SELECT 1 FROM public.family_booking_members WHERE hotel_stay_id=s.id AND archived_at IS NULL)
    OR EXISTS(SELECT 1 FROM public.hotel_physical_occupancy_members WHERE hotel_stay_id=s.id AND archived_at IS NULL)
    OR EXISTS(SELECT 1 FROM public.long_stay_absence_events WHERE long_stay_contract_id=c.id AND archived_at IS NULL) THEN
    RAISE EXCEPTION '이 예약은 같은 날 조기 입실로 변경할 수 없습니다.' USING errcode='22023';
  END IF;
  SELECT count(*) INTO n FROM public.hotel_room_allocations WHERE capacity_reservation_id=cap.id AND archived_at IS NULL;
  IF n<>1 THEN RAISE EXCEPTION '장기호텔 객실 배정을 다시 확인해 주세요.' USING errcode='22023'; END IF;
  SELECT * INTO alloc FROM public.hotel_room_allocations WHERE capacity_reservation_id=cap.id AND archived_at IS NULL FOR UPDATE;
  IF alloc.allocated_from IS DISTINCT FROM cap.reserved_from OR alloc.allocated_until IS DISTINCT FROM cap.reserved_until THEN
    RAISE EXCEPTION '장기호텔 객실 배정 구간을 다시 확인해 주세요.' USING errcode='22023';
  END IF;
  -- Do not wait in an inverted lock order held by a competing legacy command.
  IF NOT pg_try_advisory_xact_lock(hashtextextended('hotel-capacity:all',0))
    OR NOT pg_try_advisory_xact_lock(hashtextextended('hotel-capacity:'||cap.room_type_id::text,0))
    OR NOT pg_try_advisory_xact_lock(hashtextextended('hotel-room:'||alloc.room_id::text,0)) THEN
    RAISE EXCEPTION '다른 호텔 처리가 진행 중입니다. 다시 조회해 주세요.' USING errcode='PT409';
  END IF;
  -- Separate statements after locks: READ COMMITTED sees the competing commit.
  PERFORM public.assert_hotel_capacity_available(cap.room_type_id,p_completed_at,cap.reserved_until,cap.quantity,cap.id);
  PERFORM public.assert_hotel_total_capacity_available(p_completed_at,cap.reserved_until,cap.quantity,cap.id);
  IF EXISTS(SELECT 1 FROM public.hotel_room_allocations other
    WHERE other.room_id=alloc.room_id AND other.archived_at IS NULL AND other.id<>alloc.id
      AND other.allocated_from<alloc.allocated_until AND other.allocated_until>p_completed_at)
    OR EXISTS(SELECT 1 FROM public.hotel_physical_occupancies other
      WHERE other.room_id=alloc.room_id AND other.archived_at IS NULL
        AND other.occupied_from<alloc.allocated_until AND other.occupied_until>p_completed_at) THEN
    RAISE EXCEPTION '선택한 기간에 이미 사용 중인 호실입니다.' USING errcode='23P01';
  END IF;
  PERFORM public.assert_hotel_physical_room_available_internal(alloc.room_id,cap.id);
  PERFORM set_config('app.operation_change_reason','장기호텔 같은 날 조기 입실: 실제 도착부터 객실 사용',true);
  PERFORM set_config('app.operation_request_id',p_request_id::text,true);
  -- Extend capacity first. Existing triggers, audit and deferred invariants run.
  UPDATE public.hotel_capacity_reservations SET reserved_from=p_completed_at,updated_by=actor WHERE id=cap.id;
  PERFORM public.assert_hotel_room_allocation_available(alloc.room_id,cap.id,p_completed_at,alloc.allocated_until,alloc.id);
  UPDATE public.hotel_room_allocations SET allocated_from=p_completed_at,updated_by=actor WHERE id=alloc.id;
  -- No end/room/contract/calendar/billing mutation. Caller completes actual entry
  -- and the existing lifecycle trigger marks the original planned event complete.
END $body$;
REVOKE ALL ON FUNCTION public.prepare_long_stay_early_check_in_internal_v1(uuid,integer,timestamptz,uuid)
  FROM PUBLIC,anon,authenticated,service_role;

DO $install$
DECLARE target regprocedure:='public.complete_long_stay_check_in(uuid,integer,integer,timestamptz,text,uuid)'::regprocedure;
  original text; modified text; anchor text:=' child:=public.long_stay_internal_request_id(p_request_id,''complete_check_in'',p_contract_id,''hotel'');';
  original_acl aclitem[]; original_owner oid;
BEGIN
  SELECT pg_get_functiondef(oid),proacl,proowner INTO original,original_acl,original_owner FROM pg_proc WHERE oid=target;
  IF (length(original)-length(replace(original,anchor,'')))/length(anchor)<>1 THEN
    RAISE EXCEPTION 'STOP_LONG_STAY_EARLY_CHECK_IN_ANCHOR'; END IF;
  modified:=replace(original,anchor,
    ' perform public.prepare_long_stay_early_check_in_internal_v1(p_contract_id,p_expected_stay_version,p_completed_at,p_request_id);'||E'\n'||anchor);
  EXECUTE modified;
  IF EXISTS(SELECT 1 FROM pg_proc WHERE oid=target AND (proacl IS DISTINCT FROM original_acl OR proowner<>original_owner)) THEN
    RAISE EXCEPTION 'STOP_LONG_STAY_EARLY_CHECK_IN_ACL'; END IF;
END $install$;
COMMIT;
