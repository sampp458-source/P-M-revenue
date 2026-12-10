"""Disposable socket-only PostgreSQL QA; never accepts a network DSN.
38 real baseline migrations + explicit later-domain FK/JSON fixtures (not a production clone).
Usage: python3 customer_deletion_v1_qa.py OUTPUT [--keep-running]
"""
from pathlib import Path
import argparse, concurrent.futures, json, subprocess, tempfile, uuid

ROOT=Path(__file__).resolve().parents[2]; PG=Path('/opt/homebrew/opt/postgresql@18/bin')
parser=argparse.ArgumentParser();parser.add_argument('output',type=Path);parser.add_argument('--keep-running',action='store_true');args=parser.parse_args()
E=args.output;E.mkdir(parents=True,exist_ok=True);C=Path(tempfile.mkdtemp(prefix='pnm-customer-qa-'));PORT='55813';checks=[];report={}
PSQL=[str(PG/'psql'),'-X','-Atq','-v','ON_ERROR_STOP=1','-h',str(C),'-p',PORT,'-U','postgres','-d','postgres']
def run(a,**kw):
 p=subprocess.run([str(v) for v in a],text=True,capture_output=True,**kw)
 if p.returncode:raise RuntimeError(p.stderr[-4000:])
 return p.stdout.strip()
def sql(s):return run(PSQL,input=s)
def uid(n):return '00000000-0000-4000-8000-'+str(n).zfill(12)
def auth(n=1):return f"SET ROLE authenticated;SET request.jwt.claim.sub='{uid(n)}';"
def check(name,value):
 if not value:raise AssertionError(name)
 checks.append(name);print('PASS',name,flush=True)
def reject(name,s,needle):
 try:sql(s)
 except RuntimeError as error:check(name,needle in str(error));return
 raise AssertionError(name+' unexpectedly accepted')
def customer(n,name=None,active=True):
 name=name or 'QA Guardian '+str(n)
 sql(f"INSERT INTO customers(id,name,is_active) VALUES('{uid(n)}','{name}',{str(active).lower()});")
 return n
def preview(n,actor=1):return json.loads(sql(auth(actor)+f"SELECT preview_customer_deletion_v1('{uid(n)}');").splitlines()[-1])
def command(n,p=None,rid=None):
 p=p or preview(n);rid=rid or str(uuid.uuid4())
 return f"SELECT delete_unused_customer_v1('{uid(n)}','{p['fingerprint']}','{p['customerName']}','{rid}');"
def holder(s,isolation='READ COMMITTED'):
 p=subprocess.Popen(PSQL,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
 p.stdin.write('BEGIN ISOLATION LEVEL '+isolation+';'+s+'\n\\echo READY\n');p.stdin.flush()
 while True:
  line=p.stdout.readline()
  if 'READY' in line:return p
  if not line:raise RuntimeError(p.stderr.read())
def finish(p):
 p.stdin.write('COMMIT;\n\\q\n');p.stdin.flush();p.wait(timeout=8)
 if p.returncode:raise RuntimeError(p.stderr.read())
try:
 run([PG/'initdb','-D',C/'data','-A','trust','-U','postgres','--no-locale','-E','UTF8'])
 run([PG/'pg_ctl','-D',C/'data','-l',C/'server.log','-o',f"-k {C} -p {PORT} -c listen_addresses=''",'-w','start'])
 check('no network listener',sql('SHOW listen_addresses;')=='')
 sql("CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,raw_user_meta_data jsonb DEFAULT '{}',created_at timestamptz DEFAULT now());CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;GRANT USAGE ON SCHEMA auth TO authenticated,service_role;CREATE PUBLICATION supabase_realtime;")
 applied=[]
 for f in sorted((ROOT/'supabase/migrations').glob('*.sql')):
  if f.name>='202608020002':break
  if f.name=='202607280001_operations_foundation.sql':sql("INSERT INTO business_units(code,name,sort_order) VALUES('daycare','QA Daycare',1),('training','QA Training',2),('hotel','QA Hotel',3);")
  sql(f.read_text());applied.append(f.name)
 report['real_baseline_migrations']=applied
 sql('''CREATE TABLE family_bookings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),customer_id uuid REFERENCES customers(id) ON DELETE RESTRICT,status text DEFAULT 'cancelled',creation_payload jsonb);
 CREATE TABLE hotel_physical_occupancies(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),customer_id uuid REFERENCES customers(id) ON DELETE RESTRICT,status text DEFAULT 'completed');
 CREATE TABLE long_stay_contracts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),customer_id uuid REFERENCES customers(id) ON DELETE RESTRICT,status text DEFAULT 'completed');
 CREATE TABLE journal_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),customer_id uuid REFERENCES customers(id) ON DELETE RESTRICT,status text DEFAULT 'completed');
 CREATE TABLE guardian_messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),customer_id uuid REFERENCES customers(id) ON DELETE SET NULL,snapshot jsonb,status text DEFAULT 'sent');
 CREATE TABLE payment_archive(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),body jsonb);
 CREATE TABLE customer_legacy_links(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),guardian_id uuid,is_active boolean DEFAULT false);
 GRANT INSERT,UPDATE,SELECT ON family_bookings,guardian_messages,payment_archive,customer_legacy_links TO authenticated;''')
 sql((ROOT/'supabase/migrations/202612100001_admin_customer_delete.sql').read_text())
 sql(f"INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES('{uid(1)}','qa-admin@example.invalid',jsonb_build_object('phone','01000000001')),('{uid(2)}','qa-staff@example.invalid',jsonb_build_object('phone','01000000002')),('{uid(3)}','qa-inactive@example.invalid',jsonb_build_object('phone','01000000003'));UPDATE profiles SET role='admin',account_status='active' WHERE id='{uid(1)}';UPDATE profiles SET account_status='active' WHERE id='{uid(2)}';")
 p=preview(customer(10));check('normal unused master audit does not falsely block',p['canDelete'])
 rid=str(uuid.uuid4());cmd=command(10,p,rid);result=json.loads(sql(auth()+cmd).splitlines()[-1]);check('normal deletion result includes confirmed name',result['deleted'] and result['customerName']==p['customerName'])
 check('only customer removed and receipt retained',sql(f"SELECT (NOT EXISTS(SELECT 1 FROM customers WHERE id='{uid(10)}')) AND (SELECT count(*)=1 FROM customer_deletion_receipts_v1 WHERE customer_id='{uid(10)}');")=='t')
 check('same request retry is idempotent',json.loads(sql(auth()+cmd).splitlines()[-1])==result)
 reject('request ID cannot target another customer',auth()+command(customer(11),rid=rid),'CUSTOMER_DELETE_REQUEST_CONFLICT')
 reject('deleted identity cannot be reused',f"INSERT INTO customers(id,name) VALUES('{uid(10)}','Reused');",'CUSTOMER_ALREADY_DELETED')
 check('inactive unused customer can be deleted',json.loads(sql(auth()+command(customer(12,active=False))).splitlines()[-1])['deleted'])
 for actor in [2,3]:
  reject('unauthorized preview '+str(actor),auth(actor)+f"SELECT preview_customer_deletion_v1('{uid(11)}');",'CUSTOMER_DELETE_FORBIDDEN')
  reject('unauthorized delete '+str(actor),auth(actor)+command(11),'CUSTOMER_DELETE_FORBIDDEN')
 reject('anonymous preview denied','SET ROLE anon;'+f"SELECT preview_customer_deletion_v1('{uid(11)}');",'permission denied')
 reject('direct authenticated delete denied',auth()+f"DELETE FROM customers WHERE id='{uid(11)}';",'permission denied')
 reject('direct owner delete without command denied',f"DELETE FROM customers WHERE id='{uid(11)}';",'CUSTOMER_DELETE_COMMAND_REQUIRED')
 reject('receipt tampering denied',auth()+'DELETE FROM customer_deletion_receipts_v1;','permission denied')
 reject('internal scanner inaccessible',auth()+f"SELECT customer_delete_blockers_v1('{uid(11)}');",'permission denied')
 n=customer(20);p=preview(n);sql(f"INSERT INTO dogs(customer_id,name,is_active) VALUES('{uid(n)}','QA Inactive Dog',false);")
 check('inactive dog blocks UI preview',not preview(n)['canDelete'])
 reject('server rechecks references added after preview',auth()+command(n,p),'CUSTOMER_LINKED_RECORDS')
 check('blocked dog link and customer preserved',sql(f"SELECT customer_id='{uid(n)}' FROM dogs WHERE customer_id='{uid(n)}';")=='t')
 for n,table in enumerate(['family_bookings','hotel_physical_occupancies','long_stay_contracts','journal_entries','guardian_messages'],30):
  customer(n);p=preview(n);sql(f"INSERT INTO {table}(customer_id) VALUES('{uid(n)}');")
  check(table+' terminal record blocks',not preview(n)['canDelete'])
  reject(table+' atomic command rejects',auth()+command(n,p),'CUSTOMER_LINKED_RECORDS')
  check(table+' no cascade or SET NULL',sql(f"SELECT count(*) FROM {table} WHERE customer_id='{uid(n)}';")=='1')
 n=customer(40);p=preview(n);sql(f"INSERT INTO payment_archive(body) VALUES(jsonb_build_object('payment',jsonb_build_object('snapshot',jsonb_build_object('customerId','{uid(n)}'))));")
 check('nested payment snapshot blocks',not preview(n)['canDelete']);reject('nested snapshot server blocks',auth()+command(n,p),'CUSTOMER_LINKED_RECORDS')
 n=customer(41);p=preview(n);sql(f"INSERT INTO customer_legacy_links(guardian_id) VALUES('{uid(n)}');")
 check('inactive non-FK guardian alias blocks',not preview(n)['canDelete']);reject('non-FK server blocks',auth()+command(n,p),'CUSTOMER_LINKED_RECORDS')
 n=customer(42);p=preview(n);sql(f"INSERT INTO entity_audit_events(module_code,entity_type,entity_id,action,after_data) VALUES('finance','sales',gen_random_uuid(),'created',jsonb_build_object('customer_id','{uid(n)}'));")
 check('retained sales audit without current sale blocks',not preview(n)['canDelete'])
 n=customer(43);p=preview(n);sql(f"UPDATE customers SET name='QA Renamed' WHERE id='{uid(n)}';")
 reject('stale name/version rejected',auth()+command(n,p),'CUSTOMER_STALE_PREVIEW')
 reject('confirmation mismatch rejected',auth()+command(n).replace('QA Renamed','Wrong'),'CUSTOMER_DELETE_INVALID_CONFIRMATION')
 n=customer(44);cmd=command(n);sql('BEGIN;'+auth()+cmd+'ROLLBACK;');check('transaction rollback restores customer and receipt together',preview(n)['canDelete'] and sql(f"SELECT count(*) FROM customer_deletion_receipts_v1 WHERE customer_id='{uid(n)}';")=='0')
 # Exercise original finance trigger and consultation RPC, not only later-domain contract fixtures.
 sql("GRANT SELECT,INSERT ON sales TO authenticated;GRANT SELECT ON business_units,products,product_categories TO authenticated;")
 sql("INSERT INTO products(business_unit_id,name,default_price) SELECT id,'QA Product',100 FROM business_units WHERE code='hotel';")
 n=customer(45);p=preview(n)
 sql(auth()+f"INSERT INTO sales(sale_date,business_unit_id,product_id,customer_id,original_amount,paid_amount,payment_method,customer_type,created_by) VALUES('2026-12-10',(SELECT id FROM business_units WHERE code='hotel'),(SELECT id FROM products WHERE name='QA Product'),'{uid(n)}',100,100,'cash','new','{uid(1)}');")
 check('real finance trigger preserves sale creation',any(b['source']=='sales' for b in preview(n)['blockers']))
 reject('real sale blocks deletion',auth()+command(n,p),'CUSTOMER_LINKED_RECORDS')
 check('real sale customer FK retained',sql(f"SELECT count(*) FROM sales WHERE customer_id='{uid(n)}';")=='1')
 n=customer(46);p=preview(n)
 sql(auth()+f"SELECT create_operation_schedule((SELECT c.id FROM operation_calendars c JOIN business_units u ON u.id=c.business_unit_id WHERE u.code='training'),(SELECT id FROM operation_schedule_types WHERE name='상담'),'QA Consultation','2026-12-10 10:00+09','2026-12-10 11:00+09',false,false,NULL,ARRAY['{uid(1)}'::uuid],ARRAY['{uid(n)}'::uuid],'{{}}'::uuid[],gen_random_uuid());")
 check('real consultation RPC preserves schedule creation',any(b['source']=='operation_schedule_customers' for b in preview(n)['blockers']))
 reject('real consultation blocks deletion',auth()+command(n,p),'CUSTOMER_LINKED_RECORDS')
 check('real consultation link retained',sql(f"SELECT count(*) FROM operation_schedule_customers WHERE customer_id='{uid(n)}';")=='1')
 # A committed/ongoing reference writer wins before deletion; deletion never ignores it.
 n=customer(50);p=preview(n);h=holder(f"INSERT INTO payment_archive(body) VALUES(jsonb_build_object('customerId','{uid(n)}'));")
 reject('concurrent JSON writer makes deletion busy',auth()+command(n,p),'CUSTOMER_BUSY');finish(h)
 reject('committed concurrent JSON reference blocks',auth()+command(n,p),'CUSTOMER_LINKED_RECORDS')
 # Deletion wins first: FK and historical-only writers cannot create a dangling record.
 for n,writer in [(51,lambda n:f"INSERT INTO guardian_messages(customer_id) VALUES('{uid(n)}');"),(52,lambda n:f"INSERT INTO payment_archive(body) VALUES(jsonb_build_object('customerId','{uid(n)}'));"),(53,lambda n:f"INSERT INTO customer_legacy_links(guardian_id) VALUES('{uid(n)}');")]:
  customer(n);h=holder(auth()+command(n))
  with concurrent.futures.ThreadPoolExecutor() as pool:
   future=pool.submit(subprocess.run,PSQL,input=auth()+writer(n),text=True,capture_output=True)
   finish(h);r=future.result(timeout=10)
  check('delete-first writer blocked '+str(n),r.returncode!=0 and ('CUSTOMER_ALREADY_DELETED' in r.stderr or 'foreign key' in r.stderr))
 n=customer(54);p=preview(n);h=holder(auth()+command(n,p));reject('concurrent second deletion blocked',auth()+command(n,p),'CUSTOMER_BUSY');finish(h)
 check('one receipt for concurrent deletion',sql(f"SELECT count(*) FROM customer_deletion_receipts_v1 WHERE customer_id='{uid(n)}';")=='1')
 n=customer(55);h=holder(f"SELECT count(*) FROM customers WHERE id='{uid(n)}';",'REPEATABLE READ')
 sql(auth()+command(n));h.stdin.write(f"INSERT INTO payment_archive(body) VALUES(jsonb_build_object('customerId','{uid(n)}'));COMMIT;\n\\q\n");h.stdin.flush();h.wait(timeout=10)
 check('old repeatable-read writer cannot resurrect reference',h.returncode!=0 and 'CUSTOMER_RETRY_TRANSACTION' in h.stderr.read())
 n=customer(56);p=preview(n);h=holder(f"UPDATE customers SET memo='Concurrent edit' WHERE id='{uid(n)}';")
 reject('concurrent customer edit blocks deletion',auth()+command(n,p),'CUSTOMER_BUSY');finish(h)
 reject('committed edit requires new preview',auth()+command(n,p),'CUSTOMER_STALE_PREVIEW')
 # Reject snapshots that predate the customer's entire lifetime (neither row nor receipt visible).
 h=holder("SELECT count(*) FROM customers;",'REPEATABLE READ');n=customer(57);sql(auth()+command(n))
 h.stdin.write(f"INSERT INTO payment_archive(body) VALUES(jsonb_build_object('customerId','{uid(n)}'));COMMIT;\n\\q\n");h.stdin.flush();h.wait(timeout=10)
 check('pre-lifecycle snapshot cannot create orphan history',h.returncode!=0 and 'CUSTOMER_RETRY_TRANSACTION' in h.stderr.read())
 reject('repeatable-read ID reuse is refused',f"BEGIN ISOLATION LEVEL REPEATABLE READ;INSERT INTO customers(id,name) VALUES('{uid(57)}','QA Reuse');",'CUSTOMER_RETRY_TRANSACTION')
 # Role revocation and deletion serialize on the actor profile.
 n=customer(58);p=preview(n);h=holder(f"UPDATE profiles SET role='staff' WHERE id='{uid(1)}';")
 reject('concurrent admin revocation fails busy',auth()+command(n,p),'CUSTOMER_BUSY');finish(h)
 reject('revoked admin cannot use earlier preview',auth()+command(n,p),'CUSTOMER_DELETE_FORBIDDEN')
 sql(f"UPDATE profiles SET role='admin' WHERE id='{uid(1)}';")
 sql('CREATE TABLE new_customer_history(id uuid,customer_id uuid);')
 reject('unregistered new relation fails closed',auth()+f"SELECT preview_customer_deletion_v1('{uid(11)}');",'CUSTOMER_REFERENCE_CHECK_UNAVAILABLE');sql('DROP TABLE new_customer_history;')
 sql('ALTER TABLE dogs DISABLE TRIGGER customer_reference_guard_v1;')
 reject('disabled reference guard fails closed',auth()+f"SELECT preview_customer_deletion_v1('{uid(11)}');",'CUSTOMER_REFERENCE_CHECK_UNAVAILABLE')
 sql('ALTER TABLE dogs ENABLE TRIGGER customer_reference_guard_v1;')
 sql('ALTER TABLE customers ADD COLUMN legacy_guardian_id uuid REFERENCES customers(id);')
 reject('unsupported customer self-reference fails closed',auth()+f"SELECT preview_customer_deletion_v1('{uid(11)}');",'CUSTOMER_REFERENCE_CHECK_UNAVAILABLE')
 sql('ALTER TABLE customers DROP COLUMN legacy_guardian_id;')
 sql("CREATE FUNCTION qa_delete_side_effect() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RETURN OLD;END$$;CREATE TRIGGER qa_delete_side_effect BEFORE DELETE ON customers FOR EACH ROW EXECUTE FUNCTION qa_delete_side_effect();")
 reject('unexpected delete trigger fails closed',auth()+f"SELECT preview_customer_deletion_v1('{uid(11)}');",'CUSTOMER_REFERENCE_CHECK_UNAVAILABLE')
 sql('DROP TRIGGER qa_delete_side_effect ON customers;DROP FUNCTION qa_delete_side_effect();')
 report['passed']=len(checks);report['checks']=checks
 # Stable synthetic customers for actual browser entry-point QA; never real customers.
 customer(900,'QA Browser Empty');customer(901,'QA Browser Linked');sql(f"INSERT INTO dogs(customer_id,name,is_active) VALUES('{uid(901)}','QA Browser Inactive Dog',false);")
 report['cluster']={'path':str(C),'port':PORT}
except Exception as error:report['error']=str(error)
finally:
 if not args.keep_running or report.get('error'):subprocess.run([str(PG/'pg_ctl'),'-D',str(C/'data'),'-m','immediate','stop'],capture_output=True)
 (E/'database-result.json').write_text(json.dumps(report,indent=2));print(json.dumps({k:v for k,v in report.items() if k not in ['checks','real_baseline_migrations']},indent=2))
raise SystemExit(1 if report.get('error') else 0)
