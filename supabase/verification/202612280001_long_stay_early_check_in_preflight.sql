-- Catalog only. No customer rows. Run READ ONLY before approved installation.
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout='8s';
SELECT version(),current_setting('transaction_isolation') isolation;
SELECT p.oid::regprocedure::text signature, md5(p.prosrc) source_hash,
 p.prosecdef security_definer,p.proconfig configuration,p.proacl acl,pg_get_userbyid(p.proowner) owner
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public' AND p.proname IN (
 'complete_long_stay_check_in','prepare_long_stay_early_check_in_internal_v1',
 'complete_hotel_check_in','assert_hotel_capacity_available','assert_hotel_total_capacity_available',
 'assert_hotel_room_allocation_available','assert_hotel_physical_room_available_internal',
 'hotel_current_physical_rooms_internal','assert_long_stay_runtime_invariant_internal',
 'sync_hotel_lifecycle_schedule_status_internal','record_hotel_operation_audit_event',
 'long_stay_replay_internal','long_stay_record_operation_internal','is_active_operation_member') ORDER BY signature;
SELECT t.tgrelid::regclass::text relation,t.tgname,t.tgenabled,t.tgdeferrable,t.tginitdeferred,
 md5(pg_get_triggerdef(t.oid)) definition_hash,md5(p.prosrc) function_hash
FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid
WHERE NOT t.tgisinternal AND t.tgrelid IN ('public.hotel_stays'::regclass,
 'public.hotel_capacity_reservations'::regclass,'public.hotel_room_allocations'::regclass,
 'public.long_stay_contracts'::regclass) ORDER BY relation,t.tgname;
ROLLBACK;
