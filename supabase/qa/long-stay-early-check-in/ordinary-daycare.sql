-- Invoked only inside run-existing-native's verified, rollback-only transaction.
SAVEPOINT ordinary_regression;
SET LOCAL ROLE authenticated;
DO $$ DECLARE q early_check_in_qa_context%rowtype; d date; h jsonb; id uuid;
BEGIN
 SELECT * INTO q FROM early_check_in_qa_context;
 SELECT (actual AT TIME ZONE 'Asia/Seoul')::date-3 INTO d FROM early_runtime_qa_context;
 h:=public.create_hotel_reservation(q.calendar_id,q.schedule_type_id,'Synthetic ordinary regression',
   (d+time '15:00') AT TIME ZONE 'Asia/Seoul',((d+1)+time '11:00') AT TIME ZONE 'Asia/Seoul',
   q.room_type_id,q.other_dog_id,q.customer_id,array[q.actor_id],'synthetic only',gen_random_uuid());
 id:=(h->>'id')::uuid;
 h:=public.assign_hotel_room(id,(h->>'version')::integer,q.room_id,'synthetic only',gen_random_uuid());
 h:=public.complete_hotel_check_in(id,(h->>'version')::integer,(d+time '15:00') AT TIME ZONE 'Asia/Seoul',gen_random_uuid());
 IF (h->>'checkedInAt')::timestamptz IS DISTINCT FROM (d+time '15:00') AT TIME ZONE 'Asia/Seoul' THEN RAISE EXCEPTION 'ORDINARY_CHECK_IN'; END IF;
 h:=public.complete_hotel_check_out(id,(h->>'version')::integer,((d+1)+time '11:00') AT TIME ZONE 'Asia/Seoul',gen_random_uuid());
 IF h->>'checkedOutAt' IS NULL THEN RAISE EXCEPTION 'ORDINARY_CHECK_OUT'; END IF;
END $$;
SET LOCAL ROLE NONE;
SET CONSTRAINTS ALL IMMEDIATE;
ROLLBACK TO SAVEPOINT ordinary_regression;

SAVEPOINT daycare_regression;
-- Existing local center adapter reads this configured type; gate stays OFF.
INSERT INTO public.operation_schedule_types(id,name,color,created_by)
SELECT '5cadf20b-021a-4948-a5dd-471677f51d21','Synthetic daycare QA','#C99845',actor_id FROM early_check_in_qa_context
WHERE NOT EXISTS(SELECT 1 FROM public.operation_schedule_types WHERE id='5cadf20b-021a-4948-a5dd-471677f51d21');
INSERT INTO public.operation_calendar_schedule_types(calendar_id,schedule_type_id,created_by)
SELECT calendar_id,'5cadf20b-021a-4948-a5dd-471677f51d21',actor_id FROM early_check_in_qa_context q
WHERE NOT EXISTS(SELECT 1 FROM public.operation_calendar_schedule_types WHERE calendar_id=q.calendar_id AND schedule_type_id='5cadf20b-021a-4948-a5dd-471677f51d21' AND archived_at IS NULL);
UPDATE pnm_access.project SET daycare_schedule_type_id='5cadf20b-021a-4948-a5dd-471677f51d21' WHERE singleton;
UPDATE public.operation_schedule_types SET is_active=true WHERE id='5cadf20b-021a-4948-a5dd-471677f51d21';
UPDATE public.operation_calendar_schedule_types SET is_active=true WHERE calendar_id=(SELECT calendar_id FROM early_check_in_qa_context) AND schedule_type_id='5cadf20b-021a-4948-a5dd-471677f51d21' AND archived_at IS NULL;
SET LOCAL ROLE authenticated;
DO $$ DECLARE q early_check_in_qa_context%rowtype; d date; h jsonb; id uuid;
BEGIN
 SELECT * INTO q FROM early_check_in_qa_context;
 SELECT (actual AT TIME ZONE 'Asia/Seoul')::date-2 INTO d FROM early_runtime_qa_context;
 h:=public.create_daycare_reservation(q.calendar_id,'5cadf20b-021a-4948-a5dd-471677f51d21',q.customer_id,q.other_dog_id,d,'10:00','18:00',q.room_type_id,q.room_id,array[q.actor_id],'synthetic daycare',gen_random_uuid());
 id:=(h->>'operationScheduleId')::uuid;
 h:=public.complete_daycare_check_in(id,(h->>'version')::integer,(d+time '10:00') AT TIME ZONE 'Asia/Seoul',gen_random_uuid());
 IF h->>'lifecycleStatus'<>'checked_in' THEN RAISE EXCEPTION 'DAYCARE_CHECK_IN'; END IF;
 h:=public.complete_daycare_check_out(id,(h->>'version')::integer,(d+time '18:00') AT TIME ZONE 'Asia/Seoul',gen_random_uuid());
 IF h->>'lifecycleStatus'<>'completed' THEN RAISE EXCEPTION 'DAYCARE_CHECK_OUT'; END IF;
END $$;
SET LOCAL ROLE NONE;
SET CONSTRAINTS ALL IMMEDIATE;
ROLLBACK TO SAVEPOINT daycare_regression;
