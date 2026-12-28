-- Catalog-only postflight. No real arrival or fixture creation.
BEGIN TRANSACTION READ ONLY;
SELECT md5(p.prosrc)='77428ccb628fe457913119c679512706' rpc_source_matches,
 p.prosecdef,p.proconfig,p.proacl,pg_get_userbyid(p.proowner) owner
FROM pg_proc p WHERE p.oid=to_regprocedure('public.complete_long_stay_check_in(uuid,integer,integer,timestamptz,text,uuid)');
SELECT md5(p.prosrc)='ffbcd8f001d41fbc1ff5d49c7da12a4c' helper_source_matches,
 NOT has_function_privilege('anon',p.oid,'EXECUTE') anon_denied,
 NOT has_function_privilege('authenticated',p.oid,'EXECUTE') authenticated_denied,
 NOT has_function_privilege('service_role',p.oid,'EXECUTE') service_role_denied,
 p.prosecdef,p.proconfig
FROM pg_proc p WHERE p.oid=to_regprocedure('public.prepare_long_stay_early_check_in_internal_v1(uuid,integer,timestamptz,uuid)');
ROLLBACK;
