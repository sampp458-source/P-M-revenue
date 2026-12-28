-- Approved code rollback only. Does not reverse any legitimate check-in.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $rollback$
DECLARE target regprocedure:='public.complete_long_stay_check_in(uuid,integer,integer,timestamptz,text,uuid)'::regprocedure;
  definition text;
  injection text:=$injection$ perform public.prepare_long_stay_early_check_in_internal_v1(p_contract_id,p_expected_stay_version,p_completed_at,p_request_id);
$injection$;
BEGIN
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=target) IS DISTINCT FROM '77428ccb628fe457913119c679512706'
    OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.prepare_long_stay_early_check_in_internal_v1(uuid,integer,timestamptz,uuid)')) IS DISTINCT FROM 'ffbcd8f001d41fbc1ff5d49c7da12a4c' THEN
    RAISE EXCEPTION 'STOP_EARLY_CHECK_IN_ROLLBACK_DRIFT'; END IF;
  SELECT pg_get_functiondef(target) INTO definition;
  EXECUTE replace(definition,injection,'');
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=target) IS DISTINCT FROM '5a6a7f0517cc96fc41cd879f8b225dad' THEN
    RAISE EXCEPTION 'STOP_EARLY_CHECK_IN_ROLLBACK_HASH'; END IF;
END $rollback$;
DROP FUNCTION public.prepare_long_stay_early_check_in_internal_v1(uuid,integer,timestamptz,uuid);
COMMIT;
