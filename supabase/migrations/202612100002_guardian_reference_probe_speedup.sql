-- Preserve the exact UUID reference check while avoiding regex extraction on non-matching rows.
BEGIN;
SET LOCAL lock_timeout='500ms';
SET LOCAL statement_timeout='8s';
DO $review$
BEGIN
  IF to_regprocedure('public.customer_delete_blockers_v1(uuid)') IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM pg_proc
       WHERE oid = 'public.customer_delete_blockers_v1(uuid)'::regprocedure
         AND md5(prosrc) = '40fe04d9f8d259417613aa37b999b99d'
         AND prosecdef
      )
  THEN RAISE EXCEPTION 'CUSTOMER_DELETE_BASELINE_CHANGED';
  END IF;
END $review$;
CREATE OR REPLACE FUNCTION public.customer_delete_blockers_v1(p_customer_id uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE t record; n bigint; result jsonb:='[]'::jsonb; category text; prefilter text;
BEGIN
 IF (SELECT signature FROM public.customer_delete_manifest_v1) IS DISTINCT FROM public.customer_reference_signature_v1()
 THEN RAISE EXCEPTION 'CUSTOMER_REFERENCE_CHECK_UNAVAILABLE'; END IF;
 IF EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.customers'::regclass AND NOT tgisinternal
   AND tgenabled<>'D' AND (tgtype::int & 8)<>0 AND tgname<>'customers_prevent_delete') THEN
  RAISE EXCEPTION 'CUSTOMER_REFERENCE_CHECK_UNAVAILABLE'; END IF;
 -- Unsupported external/composite target FKs must not be omitted.
 IF EXISTS(SELECT 1 FROM pg_constraint f JOIN pg_class c ON c.oid=f.conrelid JOIN pg_namespace ns ON ns.oid=c.relnamespace
  WHERE f.contype='f' AND f.confrelid='public.customers'::regclass
  AND (c.oid='public.customers'::regclass OR ns.nspname<>'public' OR c.relkind NOT IN ('r','p') OR cardinality(f.confkey)<>1
    OR f.confkey[1]<>(SELECT attnum FROM pg_attribute WHERE attrelid=f.confrelid AND attname='id'))) THEN
  RAISE EXCEPTION 'CUSTOMER_REFERENCE_CHECK_UNAVAILABLE';
 END IF;
 FOR t IN SELECT * FROM public.customer_reference_tables_v1() LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_trigger g WHERE g.tgrelid=t.table_oid AND g.tgname='customer_reference_guard_v1'
    AND g.tgenabled IN ('O','A') AND g.tgfoid='public.guard_deleted_customer_reference_v1()'::regprocedure
    AND g.tgtype=29 AND g.tgnargs=cardinality(t.columns)
    AND encode(g.tgargs,'hex')=(SELECT string_agg(encode(convert_to(c,'UTF8'),'hex')||'00','') FROM unnest(t.columns) c)) THEN
   RAISE EXCEPTION 'CUSTOMER_REFERENCE_CHECK_UNAVAILABLE';
  END IF;
  -- A canonical UUID cannot match the final extractor unless it also occurs in the
  -- source column. This cheap superset is a prefilter only; keep the exact validation.
  SELECT string_agg(
    CASE a.atttypid
      WHEN 'uuid'::regtype THEN format('t.%I=$1',a.attname)
      WHEN 'uuid[]'::regtype THEN format('$1=ANY(t.%I)',a.attname)
      ELSE format('strpos(lower(to_jsonb(t.%I)::text),$1::text)>0',a.attname)
    END, ' OR ' ORDER BY a.attnum)
    INTO prefilter
    FROM pg_attribute a
    WHERE a.attrelid=t.table_oid AND a.attnum>0 AND NOT a.attisdropped AND a.attname=ANY(t.columns);
  IF prefilter IS NULL THEN RAISE EXCEPTION 'CUSTOMER_REFERENCE_CHECK_UNAVAILABLE'; END IF;
  EXECUTE format('SELECT count(*) FROM %s t WHERE CASE WHEN (%s) THEN $1=ANY(public.customer_row_refs_v1($2,to_jsonb(t),$3)) ELSE false END',t.table_oid::regclass,prefilter)
   INTO n USING p_customer_id,t.table_name,t.columns;
  IF n>0 THEN
   category:=CASE WHEN t.table_name='dogs' THEN 'dogs' WHEN t.table_name='sales' THEN 'sales'
    WHEN t.table_name LIKE '%message%' THEN 'messages' WHEN t.table_name LIKE '%payment%' THEN 'payments'
    WHEN t.table_name LIKE '%schedule%' THEN 'schedules' WHEN t.table_name LIKE '%booking%' THEN 'bookings'
    WHEN t.table_name LIKE '%journal%' THEN 'journals' WHEN t.table_name LIKE '%stay%' OR t.table_name LIKE '%occupancy%' THEN 'stays'
    ELSE 'history' END;
   result:=result||jsonb_build_array(jsonb_build_object('source',t.table_name,'category',category,'count',n));
  END IF;
 END LOOP;
 RETURN result;
END $$;
COMMIT;
