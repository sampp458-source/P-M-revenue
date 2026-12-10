-- Metadata only. Use an already authorized SQL session; do not supply customer IDs.
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout='10s';
SELECT current_setting('server_version') AS server_version,
 current_setting('default_transaction_isolation') AS default_isolation,
 to_regclass('public.customers') IS NOT NULL AS customers_present,
 to_regclass('public.entity_audit_events') IS NOT NULL AS master_audit_present,
 to_regprocedure('auth.uid()') IS NOT NULL AS auth_uid_present,
 to_regprocedure('public.preview_customer_deletion_v1(uuid)') IS NOT NULL AS feature_already_installed,
 has_table_privilege('authenticated','public.customers','DELETE') AS direct_delete_granted;
-- The existing metadata guard must forbid customer ID changes, and the existing DELETE guard must remain enabled.
SELECT g.tgname,g.tgenabled,g.tgtype,p.proname,p.prosecdef,
 pg_get_userbyid(p.proowner) AS owner,md5(pg_get_functiondef(p.oid)) AS definition_fingerprint
FROM pg_trigger g JOIN pg_proc p ON p.oid=g.tgfoid
WHERE g.tgrelid='public.customers'::regclass AND NOT g.tgisinternal ORDER BY g.tgname;
-- Review all target FKs, including SET NULL/CASCADE and non-public/self references.
SELECT ns.nspname AS schema_name,c.relname,c.relkind,c.relispartition,f.conname,
 f.confdeltype,f.convalidated,pg_get_constraintdef(f.oid) AS definition
FROM pg_constraint f JOIN pg_class c ON c.oid=f.conrelid JOIN pg_namespace ns ON ns.oid=c.relnamespace
WHERE f.contype='f' AND f.confrelid='public.customers'::regclass ORDER BY 1,2,5;
-- Review exact UUID links in ALL public JSON fields and customer/guardian ID columns.
-- Approximate sizes only: this output contains no customer records, names, or payloads.
SELECT ns.nspname AS schema_name,c.relname,c.relkind,c.relispartition,
 array_agg(a.attname ORDER BY a.attnum) AS candidate_columns,
 c.reltuples::bigint AS estimated_rows,pg_total_relation_size(c.oid) AS bytes
FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace
JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
WHERE ns.nspname NOT IN ('pg_catalog','information_schema') AND ns.nspname NOT LIKE 'pg_toast%'
 AND c.relkind IN ('r','p','f')
 AND (a.atttypid IN ('json'::regtype,'jsonb'::regtype)
  OR lower(replace(a.attname,'_','')) ~ '(customer|guardian).*ids?$'
  OR EXISTS(SELECT 1 FROM pg_constraint f WHERE f.contype='f' AND f.confrelid='public.customers'::regclass AND f.conrelid=c.oid AND a.attnum=ANY(f.conkey)))
GROUP BY ns.nspname,c.oid ORDER BY 1,2;
-- Deletion policy/ACL review. A missing RPC is expected before installation.
SELECT polname,polcmd,pg_get_expr(polqual,polrelid) AS using_expression
FROM pg_policy WHERE polrelid='public.customers'::regclass AND polcmd IN ('d','*');
ROLLBACK;
