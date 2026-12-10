-- Metadata only after the separately approved migration. Never invokes deletion.
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout='10s';
SELECT has_function_privilege('authenticated','public.preview_customer_deletion_v1(uuid)','EXECUTE') AS admin_checked_preview_exposed,
 has_function_privilege('authenticated','public.delete_unused_customer_v1(uuid,text,text,uuid)','EXECUTE') AS admin_checked_command_exposed,
 NOT has_table_privilege('authenticated','public.customers','DELETE') AS direct_delete_revoked,
 NOT has_table_privilege('authenticated','public.customer_deletion_receipts_v1','SELECT,INSERT,UPDATE,DELETE') AS receipts_private,
 NOT has_function_privilege('anon','public.delete_unused_customer_v1(uuid,text,text,uuid)','EXECUTE') AS anonymous_denied;
SELECT t.table_name,t.columns,EXISTS(
 SELECT 1 FROM pg_trigger g WHERE g.tgrelid=t.table_oid AND g.tgname='customer_reference_guard_v1'
 AND g.tgenabled IN ('O','A') AND g.tgfoid='public.guard_deleted_customer_reference_v1()'::regprocedure
 AND g.tgtype=23 AND g.tgnargs=cardinality(t.columns)
 AND encode(g.tgargs,'hex')=(SELECT string_agg(encode(convert_to(c,'UTF8'),'hex')||'00','') FROM unnest(t.columns) c)
) AS guard_matches
FROM public.customer_reference_tables_v1() t;
SELECT tgname,tgenabled FROM pg_trigger WHERE tgrelid='public.customers'::regclass
 AND tgname IN ('customers_prevent_delete','customer_id_reuse_guard_v1','customers_master_metadata');
ROLLBACK;
