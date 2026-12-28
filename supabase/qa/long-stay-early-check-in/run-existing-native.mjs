// This runner never starts/creates a stack, DB or port. Existing approved synthetic G only.
import fs from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
const native='/Users/bagsijun/Documents/Codex/daejeon-real-app/center-isolation';
const root=native+'/.local/readiness';
const {Client}=createRequire(native+'/package.json')('pg');
const env={PATH:process.env.PATH,HOME:process.env.HOME,TMPDIR:process.env.TMPDIR,SUPABASE_HOME:root+'/native-home',SUPABASE_EXPERIMENTAL_STACK_ENABLED:'1',DO_NOT_TRACK:'1'};
const status=JSON.parse(execFileSync(root+'/cli-3.8.0/supabase',['stack','status','--stack','pnm-g-local-stage','--workdir',root+'/native-g','--output-format','json'],{env,encoding:'utf8',stdio:['ignore','pipe','pipe']}));
if(status.identity.id!=='f2c06f6359dddec641c5f1dcec5f5ae62a0c8d6230bf693fb04b756fffad7af2'||status.runtime!=='native'||new URL(status.env.DB_URL).hostname!=='127.0.0.1')throw Error('EXISTING_LOCAL_G_ONLY');
const db=new Client({connectionString:status.env.DB_URL,connectionTimeoutMillis:15000});
await db.connect();
const report={passed:[],failed:[],rolledBack:false,productionTouched:false};
const fingerprint=`SELECT md5(string_agg(signature||hash,',' ORDER BY signature)) functions FROM (SELECT p.oid::regprocedure::text signature,md5(prosrc) hash FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public') f`;
const counts=`SELECT (SELECT count(*) FROM public.customers)::int customers,(SELECT count(*) FROM public.dogs)::int dogs,(SELECT count(*) FROM public.hotel_stays)::int stays,(SELECT count(*) FROM public.long_stay_contracts)::int contracts,(SELECT count(*) FROM public.hotel_capacity_reservations)::int capacities,(SELECT count(*) FROM public.hotel_room_allocations)::int allocations,(SELECT count(*) FROM public.entity_audit_events)::int audits,
 (SELECT md5(coalesce(jsonb_agg(to_jsonb(p) order by id)::text,'')) FROM public.profiles p) profile_fingerprint,
 (SELECT md5(coalesce(jsonb_agg(to_jsonb(m) order by profile_id)::text,'')) FROM public.operation_memberships m) member_fingerprint,
 (SELECT md5(coalesce(jsonb_agg(to_jsonb(r) order by id)::text,'')) FROM public.hotel_rooms r) rooms_fingerprint,
 (SELECT md5(coalesce(jsonb_agg(to_jsonb(p))::text,'')) FROM pnm_access.project p) local_project_fingerprint`;
let before; let activeSql="";
try{
 const info=(await db.query("SELECT current_setting('server_version') version,system_identifier::text,inet_server_addr()::text address FROM pg_control_system()")).rows[0];
 if(info.system_identifier!=='7723502464505669000'||!info.version.startsWith('17.')||info.address!=='127.0.0.1/32')throw Error('EXISTING_DATA_ID_MISMATCH');
 report.version=info.version;
 before={...(await db.query(fingerprint)).rows[0],...(await db.query(counts)).rows[0]};
 report.references=(await db.query(`SELECT
 (select count(*) from public.operation_memberships m join public.profiles p on p.id=m.profile_id where m.is_active and m.role in ('owner','manager') and p.is_active and p.account_status='active') owners,
 (select count(*) from public.business_units where code='hotel') hotel_units,
 (select count(*) from public.operation_calendars where is_active) calendars,
 (select count(*) from public.operation_schedule_types where is_active) types,
 (select count(*) from public.operation_calendar_schedule_types where is_active and archived_at is null) mappings,
 (select count(*) from public.hotel_rooms r join public.hotel_room_types t on t.id=r.room_type_id where r.is_active and r.archived_at is null and t.is_active and t.archived_at is null) rooms`)).rows[0];
 await db.query('BEGIN; SET LOCAL statement_timeout=15000; SET LOCAL lock_timeout=2000;');
 await db.query(`DO $$ DECLARE fixture uuid; BEGIN
 SELECT p.id INTO fixture FROM public.profiles p JOIN auth.users u ON u.id=p.id WHERE (u.email LIKE 'g-%@example.invalid' OR u.email LIKE 'gate-g-%@example.invalid') ORDER BY (p.role='admin') DESC,p.id LIMIT 1;
 IF fixture IS NULL THEN RAISE EXCEPTION 'NO_EXISTING_SYNTHETIC_ACCOUNT'; END IF;
 PERFORM set_config('request.jwt.claim.sub','',true); PERFORM set_config('request.jwt.claims','{}',true);
 UPDATE public.profiles SET account_status='active',is_active=true WHERE id=fixture;
 UPDATE public.operation_memberships SET role='owner',is_active=true WHERE profile_id=fixture;
 PERFORM set_config('request.jwt.claim.sub',fixture::text,true); PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',fixture,'role','authenticated')::text,true);
 END $$;`);
 await db.query(`DO $$ DECLARE template public.hotel_rooms%rowtype; kind public.hotel_room_types%rowtype; type_id uuid; room_id uuid:=gen_random_uuid(); BEGIN
 SELECT r.* INTO STRICT template FROM public.hotel_rooms r JOIN public.hotel_room_types t ON t.id=r.room_type_id WHERE r.is_active AND r.archived_at IS NULL AND t.is_active AND t.archived_at IS NULL ORDER BY r.id LIMIT 1;
 SELECT id INTO type_id FROM public.hotel_room_types WHERE upper(code)='DELUXE' AND is_active AND archived_at IS NULL;
 IF type_id IS NULL THEN
 SELECT * INTO STRICT kind FROM public.hotel_room_types WHERE id=template.room_type_id; type_id:=gen_random_uuid();
 INSERT INTO public.hotel_room_types SELECT (jsonb_populate_record(null::public.hotel_room_types,to_jsonb(kind)||jsonb_build_object('id',type_id,'code','DELUXE','name','DELUXE','created_by',auth.uid(),'updated_by',auth.uid()))).*;
 END IF;
 template.room_type_id:=type_id;
 INSERT INTO public.hotel_rooms SELECT (jsonb_populate_record(null::public.hotel_rooms,to_jsonb(template)||jsonb_build_object('id',room_id,'name','QA early D4 '||room_id::text,'created_by',auth.uid(),'updated_by',auth.uid()))).*;
 INSERT INTO public.hotel_rooms SELECT (jsonb_populate_record(null::public.hotel_rooms,to_jsonb(template)||jsonb_build_object('id',gen_random_uuid(),'name','QA early spare '||room_id::text,'created_by',auth.uid(),'updated_by',auth.uid()))).*;
 PERFORM set_config('pnm.qa.room_id',room_id::text,true);
 END $$;`);
 await db.query(`CREATE FUNCTION pg_temp.assert_approved_existing_local_runtime() RETURNS void LANGUAGE plpgsql AS $$ BEGIN IF (SELECT system_identifier::text FROM pg_control_system())<>'7723502464505669000' OR inet_server_addr()<>'127.0.0.1'::inet THEN RAISE EXCEPTION 'EXISTING_LOCAL_G_ONLY'; END IF; END $$;`);
 const migration=(await fs.readFile('supabase/migrations/202612280001_long_stay_early_check_in.sql','utf8')).replace(/^BEGIN;\s*$/m,'').replace(/COMMIT;\s*$/,'');
 await db.query(migration);report.passed.push('migration installed inside uncommitted outer transaction');
 await db.query('SAVEPOINT before_business_qa');
 const qa=(await fs.readFile('supabase/verification/202612280001_long_stay_early_check_in_runtime_qa.sql','utf8')).replace(/^begin;\s*$/m,'').replace(/rollback;\s*$/,'');
 activeSql=qa; await db.query(qa);report.passed.push('authenticated early/normal/replay/conflict/turnover/permission/atomic SQL matrix');
 const target=(await db.query(`SELECT c.stay,c.actual,c.planned,q.room_id,q.room_type_id,q.actor_id,
 (SELECT id FROM public.hotel_capacity_reservations WHERE hotel_stay_id=c.stay AND archived_at IS NULL) capacity
 FROM early_runtime_qa_context c CROSS JOIN early_check_in_qa_context q`)).rows[0];
 for(const kind of ['capacity','allocation']){
  const other=new Client({connectionString:status.env.DB_URL});await other.connect();
  try{
   await other.query("BEGIN;SET LOCAL lock_timeout='150ms';SET LOCAL statement_timeout='2s';");
   const started=Date.now();let code;
   try{
    if(kind==='capacity')await other.query(`INSERT INTO public.hotel_capacity_reservations(source_kind,hotel_stay_id,room_type_id,reserved_from,reserved_until,created_by,updated_by) VALUES('stay',$1,$2,$3,'infinity',$4,$4)`,[target.stay,target.room_type_id,target.actual,target.actor_id]);
    else await other.query(`INSERT INTO public.hotel_room_allocations(capacity_reservation_id,room_id,allocated_from,allocated_until,created_by,updated_by) VALUES($1,$2,$3,'infinity',$4,$4)`,[target.capacity,target.room_id,target.actual,target.actor_id]);
   }catch(e){code=e.code;}
   if(code!=='55P03')throw Error('COMPETING_'+kind.toUpperCase()+'_NOT_LOCKED:'+code);
   report.passed.push({case:'concurrent '+kind+' writer blocked by existing guards',code,elapsedMs:Date.now()-started});
  }finally{await other.query('ROLLBACK');await other.end();}
 }
 await db.query("SAVEPOINT timeout_case; SET LOCAL statement_timeout='50ms';");
 let timeoutCode;
 try{await db.query('SELECT pg_temp.checkin(actual) FROM early_runtime_qa_context; SELECT pg_sleep(0.15);');}catch(e){timeoutCode=e.code;}
 if(timeoutCode!=='57014')throw Error('TIMEOUT_NOT_RAISED');
 await db.query('ROLLBACK TO SAVEPOINT timeout_case; SET LOCAL statement_timeout=15000; SELECT pg_temp.assert_state();');
 report.passed.push('57014 after check-in: allocation/stay/schedule/audit rolled back');
 await db.query('SAVEPOINT retry_after_timeout; SELECT pg_temp.checkin(actual) FROM early_runtime_qa_context; SET CONSTRAINTS ALL IMMEDIATE; SELECT pg_temp.assert_state(actual) FROM early_runtime_qa_context; ROLLBACK TO SAVEPOINT retry_after_timeout;');
 report.passed.push('same request retry after timeout succeeds');
 const ordinary=await fs.readFile('supabase/qa/long-stay-early-check-in/ordinary-daycare.sql','utf8');activeSql=ordinary;await db.query(ordinary);report.passed.push('authenticated ordinary hotel and daycare creation/assignment/check-in/check-out');
 await db.query('ROLLBACK TO SAVEPOINT before_business_qa');
 const shared=(await fs.readFile('supabase/verification/202609080001_hotel_shared_room_member_check_in_reversal_runtime_qa.sql','utf8'))
   .replace(/^begin;\s*$/m,'').replace(/rollback;\s*$/,'')
   .replace('hotel_qa.assert_isolated_environment()','pg_temp.assert_approved_existing_local_runtime()')
   .replace('do $$\ndeclare',()=> 'do $$\n#variable_conflict use_variable\ndeclare')
   .replace("where upper(btrim(room_type.code)) = 'DELUXE'","where room.id=current_setting('pnm.qa.room_id')::uuid AND upper(btrim(room_type.code)) = 'DELUXE'");
 activeSql=shared;await db.query(shared);
 const checks=(await db.query('SELECT check_name,passed FROM shared_checkin_reversal_qa_result ORDER BY check_name')).rows;
 if(checks.some(c=>c.passed!==true))throw Error('SHARED_REGRESSION_FAILED');
 report.passed.push({case:'existing shared Deluxe check-in/reversal regression',checks});
 const rollback=(await fs.readFile('supabase/verification/202612280001_long_stay_early_check_in_rollback.sql','utf8')).replace(/^BEGIN;\s*$/m,'').replace(/COMMIT;\s*$/,'');
 await db.query(rollback);
 if((await db.query(fingerprint)).rows[0].functions!==before.functions)throw Error('CODE_ROLLBACK_DRIFT');
 report.passed.push('guarded migration rollback restores complete public function fingerprint');
}catch(e){report.failed.push({code:e.code??'RUNNER',message:e.message,where:e.where?.slice(0,240),position:e.position,internalPosition:e.internalPosition,near:activeSql.slice(Math.max(0,Number(e.position)-120),Number(e.position)+120),internalNear:e.internalQuery?.slice(Math.max(0,Number(e.internalPosition)-120),Number(e.internalPosition)+120)});process.exitCode=1;}
finally{
 await db.query('ROLLBACK');
 const after={...(await db.query(fingerprint)).rows[0],...(await db.query(counts)).rows[0]};
 report.rolledBack=before!==undefined&&JSON.stringify(before)===JSON.stringify(after);
 if(!report.rolledBack)process.exitCode=1;
 await db.end();
 await fs.writeFile('/tmp/pnm-long-stay-early-runtime-result.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify(report));
}
