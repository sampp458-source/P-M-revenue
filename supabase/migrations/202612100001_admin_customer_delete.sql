-- STAGING CANDIDATE ONLY: PG17.6/auth/79-table equivalence NOT YET VERIFIED.
-- Admin-only deletion of an unused customer. No production rows are changed by installation.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='60s';
-- Deliberately requires an independently reviewed schema signature. Never infer approval
-- by calculating and accepting the live signature inside an installation command.
DO $$ DECLARE expected text;actual text; BEGIN
 expected:=current_setting('pnm.customer_delete_schema_hash',true);
 SELECT md5(string_agg(n.nspname||'.'||c.relname||':'||a.attname||':'||format_type(a.atttypid,a.atttypmod)||':'||a.attnotnull::text,'|' ORDER BY n.nspname,c.relname,a.attnum)) INTO actual
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid
 WHERE n.nspname='public' AND c.relkind IN ('r','p') AND a.attnum>0 AND NOT a.attisdropped;
 IF expected IS NULL OR expected='' OR expected<>actual THEN RAISE EXCEPTION 'CUSTOMER_DELETE_UNREVIEWED_SCHEMA'; END IF;
 IF (SELECT array_agg(attname::text ORDER BY attnum) FROM pg_attribute WHERE attrelid='public.customers'::regclass AND attnum>0 AND NOT attisdropped)
 IS DISTINCT FROM ARRAY['id','name','phone','memo','is_active','created_at','updated_at','created_by'] THEN RAISE EXCEPTION 'CUSTOMER_DELETE_BASELINE_MISMATCH'; END IF;
 IF to_regprocedure('public.prevent_customer_master_delete()') IS NOT NULL
 OR EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.customers'::regclass AND NOT tgisinternal AND tgname<>'customers_updated_at')
 THEN RAISE EXCEPTION 'CUSTOMER_DELETE_BASELINE_MISMATCH'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_policy WHERE polrelid='public.customers'::regclass AND polname='customers_delete_admin' AND polcmd='d')
 THEN RAISE EXCEPTION 'CUSTOMER_DELETE_BASELINE_MISMATCH'; END IF;
 -- Auth semantics require separate review; this checks required column types, not approval.
 IF NOT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='public.profiles'::regclass AND attname='id' AND atttypid='uuid'::regtype)
 OR NOT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='public.profiles'::regclass AND attname='is_active' AND atttypid='boolean'::regtype)
 THEN RAISE EXCEPTION 'CUSTOMER_DELETE_AUTH_CONTRACT_MISMATCH'; END IF;
END $$;

CREATE TABLE public.customer_deletion_receipts_v1 (
 request_id uuid PRIMARY KEY,
 actor_id uuid NOT NULL,
 customer_id uuid NOT NULL UNIQUE,
 customer_name text NOT NULL,
 expected_fingerprint text NOT NULL,
 confirmation_name text NOT NULL,
 transaction_id bigint NOT NULL,
 response jsonb NOT NULL,
 deleted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.customer_deletion_receipts_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_deletion_receipts_v1 FROM PUBLIC,anon,authenticated,service_role;

-- Serialize guardian writers against deletion with exact PostgreSQL row locks.
CREATE FUNCTION public.prevent_deleted_customer_id_reuse_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'CUSTOMER_RETRY_TRANSACTION'; END IF;
 IF TG_OP='UPDATE' AND NEW.id IS DISTINCT FROM OLD.id THEN RAISE EXCEPTION 'CUSTOMER_ID_IMMUTABLE'; END IF;
 IF EXISTS(SELECT 1 FROM public.customer_deletion_receipts_v1 WHERE customer_id=NEW.id) THEN
  RAISE EXCEPTION 'CUSTOMER_ALREADY_DELETED' USING ERRCODE='23503'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER customer_id_reuse_guard_v1 AFTER INSERT OR UPDATE OF id ON public.customers
 FOR EACH ROW EXECUTE FUNCTION public.prevent_deleted_customer_id_reuse_v1();

-- Conservative UUID mentions, including JSON keys/strings and retained audit identity.
CREATE FUNCTION public.customer_payload_uuids_v1(p_value jsonb) RETURNS uuid[]
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,public AS $$
 SELECT coalesce(array_agg(DISTINCT m[1]::uuid ORDER BY m[1]::uuid),'{}'::uuid[])
 FROM regexp_matches(p_value::text,'([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})','gi') m
$$;

-- All direct FKs, named non-FK identity columns, and every public JSON column.
-- New tables are discovered at runtime; missing guards fail closed until explicitly installed.
CREATE FUNCTION public.customer_reference_tables_v1()
RETURNS TABLE(table_oid oid,table_name text,columns text[])
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
 SELECT c.oid,c.relname,array_agg(a.attname::text ORDER BY a.attnum)
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
 WHERE n.nspname='public' AND c.relkind IN ('r','p') AND NOT c.relispartition
 AND c.relname NOT IN ('customers','customer_deletion_receipts_v1','customer_delete_manifest_v1')
 AND (a.atttypid IN ('uuid'::regtype,'uuid[]'::regtype,'json'::regtype,'jsonb'::regtype)
   OR lower(replace(a.attname,'_','')) ~ '(^id$|(entity|subject|object|record|owner|resource|target|customer|guardian).*ids?$)'
   OR EXISTS(SELECT 1 FROM pg_constraint f WHERE f.contype='f' AND f.confrelid='public.customers'::regclass
      AND f.conrelid=c.oid AND a.attnum=ANY(f.conkey)))
 GROUP BY c.oid,c.relname ORDER BY c.oid
$$;

CREATE FUNCTION public.customer_row_refs_v1(p_table text,p_row jsonb,p_columns text[])
RETURNS uuid[] LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,public AS $$
 SELECT public.customer_payload_uuids_v1((SELECT jsonb_object_agg(k,p_row->k) FROM unnest(p_columns) k))
$$;

CREATE FUNCTION public.guard_deleted_customer_reference_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE ids uuid[];payload jsonb;
BEGIN
 payload:=CASE WHEN TG_OP='INSERT' THEN to_jsonb(NEW) WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE jsonb_build_object('old',to_jsonb(OLD),'new',to_jsonb(NEW)) END;
 IF TG_OP='UPDATE' THEN
  SELECT array_agg(DISTINCT v ORDER BY v) INTO ids FROM unnest(public.customer_row_refs_v1(TG_TABLE_NAME,to_jsonb(OLD),TG_ARGV)||public.customer_row_refs_v1(TG_TABLE_NAME,to_jsonb(NEW),TG_ARGV)) v;
 ELSE ids:=public.customer_row_refs_v1(TG_TABLE_NAME,payload,TG_ARGV); END IF;
 IF cardinality(ids)>0 AND current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'CUSTOMER_RETRY_TRANSACTION'; END IF;
 -- KEY SHARE is compatible with other reference writers and non-key profile edits.
 -- FOR UPDATE in delete_unused_customer_v1 conflicts only on the same guardian row.
 -- The subsequent receipt SELECT executes with a fresh READ COMMITTED snapshot.
 IF cardinality(ids)>0 THEN
  BEGIN
   PERFORM c.id FROM public.customers c WHERE c.id=ANY(ids) ORDER BY c.id FOR KEY SHARE NOWAIT;
  EXCEPTION WHEN lock_not_available OR deadlock_detected THEN RAISE EXCEPTION 'CUSTOMER_BUSY' USING ERRCODE='55P03';
  END;
 END IF;
 IF EXISTS(SELECT 1 FROM public.customer_deletion_receipts_v1 WHERE customer_id=ANY(ids)) THEN RAISE EXCEPTION 'CUSTOMER_ALREADY_DELETED' USING ERRCODE='23503'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;

DO $$ DECLARE t record; args text; BEGIN
 FOR t IN SELECT * FROM public.customer_reference_tables_v1() LOOP
  SELECT string_agg(quote_literal(c),',') INTO args FROM unnest(t.columns) c;
  EXECUTE format('CREATE TRIGGER customer_reference_guard_v1 AFTER INSERT OR UPDATE OR DELETE ON %s FOR EACH ROW EXECUTE FUNCTION public.guard_deleted_customer_reference_v1(%s)',t.table_oid::regclass,args);
 END LOOP;
END $$;

CREATE TABLE public.customer_delete_manifest_v1(signature text NOT NULL);
ALTER TABLE public.customer_delete_manifest_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_delete_manifest_v1 FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.customer_reference_signature_v1() RETURNS text
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
 SELECT md5(coalesce(string_agg(t.table_name||':'||a.attname||':'||format_type(a.atttypid,a.atttypmod),'|' ORDER BY t.table_name,a.attnum),''))
 FROM public.customer_reference_tables_v1() t JOIN pg_attribute a ON a.attrelid=t.table_oid AND a.attname=ANY(t.columns)
$$;
INSERT INTO public.customer_delete_manifest_v1 SELECT public.customer_reference_signature_v1();

CREATE FUNCTION public.customer_delete_blockers_v1(p_customer_id uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE t record; n bigint; result jsonb:='[]'::jsonb; category text;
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
  EXECUTE format('SELECT count(*) FROM %s t WHERE $1=ANY(public.customer_row_refs_v1($2,to_jsonb(t),$3))',t.table_oid::regclass)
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

CREATE FUNCTION public.preview_customer_deletion_v1(p_customer_id uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE c jsonb; blockers jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='admin' AND is_active AND account_status='active') THEN
  RAISE EXCEPTION 'CUSTOMER_DELETE_FORBIDDEN' USING ERRCODE='42501'; END IF;
 SELECT to_jsonb(t) INTO c FROM public.customers t WHERE id=p_customer_id;
 IF c IS NULL THEN RAISE EXCEPTION 'CUSTOMER_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 blockers:=public.customer_delete_blockers_v1(p_customer_id);
 RETURN jsonb_build_object('customerId',p_customer_id,'customerName',coalesce(nullif(c->>'name',''),'이름 미등록'),
  'fingerprint',md5(c::text),'canDelete',jsonb_array_length(blockers)=0,'blockers',blockers);
END $$;

CREATE FUNCTION public.delete_unused_customer_v1(p_customer_id uuid,p_expected_fingerprint text,p_confirmation_name text,p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public SET lock_timeout='2s' AS $$
DECLARE actor uuid:=auth.uid(); old public.customer_deletion_receipts_v1; preview jsonb; response jsonb;
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'CUSTOMER_RETRY_TRANSACTION'; END IF;
 PERFORM id FROM public.profiles WHERE id=actor AND role='admin' AND is_active AND account_status='active' FOR SHARE NOWAIT;
 IF actor IS NULL OR NOT FOUND THEN RAISE EXCEPTION 'CUSTOMER_DELETE_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF p_request_id IS NULL OR p_customer_id IS NULL OR p_expected_fingerprint IS NULL OR p_confirmation_name IS NULL THEN RAISE EXCEPTION 'CUSTOMER_DELETE_INVALID_CONFIRMATION'; END IF;
 IF NOT pg_try_advisory_xact_lock(hashtextextended(p_request_id::text,61210)) THEN RAISE EXCEPTION 'CUSTOMER_BUSY'; END IF;
 SELECT * INTO old FROM public.customer_deletion_receipts_v1 WHERE request_id=p_request_id;
 IF FOUND THEN
  IF old.actor_id<>actor OR old.customer_id<>p_customer_id OR old.expected_fingerprint<>p_expected_fingerprint OR old.confirmation_name<>p_confirmation_name THEN
   RAISE EXCEPTION 'CUSTOMER_DELETE_REQUEST_CONFLICT'; END IF;
  RETURN old.response;
 END IF;
 PERFORM id FROM public.customers WHERE id=p_customer_id FOR UPDATE NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'CUSTOMER_NOT_FOUND' USING ERRCODE='P0002'; END IF;
 preview:=public.preview_customer_deletion_v1(p_customer_id);
 IF preview->>'fingerprint'<>p_expected_fingerprint THEN RAISE EXCEPTION 'CUSTOMER_STALE_PREVIEW'; END IF;
 IF preview->>'customerName'<>p_confirmation_name THEN RAISE EXCEPTION 'CUSTOMER_DELETE_INVALID_CONFIRMATION'; END IF;
 IF NOT (preview->>'canDelete')::boolean THEN
  RAISE EXCEPTION 'CUSTOMER_LINKED_RECORDS' USING DETAIL=(preview->'blockers')::text; END IF;
 response:=jsonb_build_object('customerId',p_customer_id,'customerName',preview->>'customerName','deleted',true,'requestId',p_request_id);
 INSERT INTO public.customer_deletion_receipts_v1(request_id,actor_id,customer_id,customer_name,expected_fingerprint,confirmation_name,transaction_id,response)
 VALUES(p_request_id,actor,p_customer_id,preview->>'customerName',p_expected_fingerprint,p_confirmation_name,txid_current(),response);
 DELETE FROM public.customers WHERE id=p_customer_id;
 RETURN response;
EXCEPTION WHEN lock_not_available OR deadlock_detected THEN RAISE EXCEPTION 'CUSTOMER_BUSY' USING ERRCODE='55P03';
END $$;

-- Production has no gate. Create it explicitly; no direct delete path is opened.
CREATE OR REPLACE FUNCTION public.prevent_customer_master_delete() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF current_user IS DISTINCT FROM (SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid='public.delete_unused_customer_v1(uuid,text,text,uuid)'::regprocedure) THEN
  RAISE EXCEPTION 'CUSTOMER_DELETE_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.customer_deletion_receipts_v1 WHERE customer_id=OLD.id AND actor_id=auth.uid() AND transaction_id=txid_current()) THEN
  RAISE EXCEPTION 'CUSTOMER_DELETE_COMMAND_REQUIRED' USING ERRCODE='42501'; END IF;
 RETURN OLD;
END $$;
CREATE TRIGGER customers_prevent_delete BEFORE DELETE ON public.customers
 FOR EACH ROW EXECUTE FUNCTION public.prevent_customer_master_delete();
DROP POLICY customers_delete_admin ON public.customers;
REVOKE DELETE ON public.customers FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.customer_reference_signature_v1(),public.customer_payload_uuids_v1(jsonb),public.customer_reference_tables_v1(),public.customer_row_refs_v1(text,jsonb,text[]),
 public.guard_deleted_customer_reference_v1(),public.customer_delete_blockers_v1(uuid),public.preview_customer_deletion_v1(uuid),
 public.delete_unused_customer_v1(uuid,text,text,uuid),public.prevent_customer_master_delete(),public.prevent_deleted_customer_id_reuse_v1() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.preview_customer_deletion_v1(uuid),public.delete_unused_customer_v1(uuid,text,text,uuid) TO authenticated;
COMMIT;
