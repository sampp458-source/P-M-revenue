import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

const sql = readFileSync("supabase/migrations/202612280001_long_stay_early_check_in.sql", "utf8");
const base = readFileSync("supabase/migrations/202608080001_long_stay_hotel_platform.sql", "utf8");
const original = base.split("create function public.complete_long_stay_check_in(")[1].split("end; $$;")[0].split("as $$")[1] + "end; ";
const repaired = original.replaceAll("errcode='40001'", "errcode='PT409'");
const anchor = " child:=public.long_stay_internal_request_id(p_request_id,'complete_check_in',p_contract_id,'hotel');";
const injection = " perform public.prepare_long_stay_early_check_in_internal_v1(p_contract_id,p_expected_stay_version,p_completed_at,p_request_id);\n";
const helper = sql.split("AS $body$")[1].split("END $body$;")[0];

describe("early long-stay migration source contract (not PostgreSQL execution)", () => {
  it("pins the observed production RPC body and inserts only after replay/version checks", () => {
    const hash = createHash("md5").update(repaired).digest("hex");
    expect(hash).toBe("5a6a7f0517cc96fc41cd879f8b225dad");
    expect(sql).toContain(hash);
    expect(repaired.split(anchor)).toHaveLength(2);
    const patched = repaired.replace(anchor, injection + anchor);
    expect(patched.indexOf("long_stay_replay_internal")).toBeLessThan(patched.indexOf(injection));
    expect(patched.indexOf("c.version<>p_expected_contract_version")).toBeLessThan(patched.indexOf(injection));
    expect(patched.replace(injection, "")).toBe(repaired);
    const rollback = readFileSync("supabase/verification/202612280001_long_stay_early_check_in_rollback.sql", "utf8");
    const postflight = readFileSync("supabase/verification/202612280001_long_stay_early_check_in_postflight.sql", "utf8");
    const patchedHash = createHash("md5").update(patched).digest("hex");
    const helperHash = createHash("md5").update(sql.split("AS $body$")[1].split("$body$;")[0]).digest("hex");
    for (const verification of [rollback, postflight]) {
      expect(verification).toContain(patchedHash);
      expect(verification).toContain(helperHash);
    }
    expect(rollback).toContain(injection);
  });

  it("keeps the additive helper private and the public RPC ACL and owner unchanged", () => {
    expect(sql).toContain("FROM PUBLIC,anon,authenticated,service_role");
    expect(sql).toContain("proacl IS DISTINCT FROM original_acl OR proowner<>original_owner");
    expect(sql).not.toMatch(/(?:CREATE|ALTER|DROP)\s+(?:POLICY|TABLE)|DISABLE TRIGGER|GRANT\s/im);
    expect(sql.trim()).toMatch(/^--[\s\S]*BEGIN;[\s\S]*COMMIT;$/);
  });

  it("limits writes to the two original start boundaries, with no finite-end or identity change", () => {
    const updates = [...helper.matchAll(/UPDATE public\.([a-z_]+) SET (.*?) WHERE id=(\w+)\.id;/g)].map((m) => m.slice(1));
    expect(updates).toEqual([
      ["hotel_capacity_reservations", "reserved_from=p_completed_at,updated_by=actor", "cap"],
      ["hotel_room_allocations", "allocated_from=p_completed_at,updated_by=actor", "alloc"],
    ]);
    expect(helper).toContain("cap.reserved_until<>'infinity'::timestamptz");
    expect(helper).toContain("alloc.allocated_until IS DISTINCT FROM cap.reserved_until");
    expect(helper).not.toMatch(/DELETE FROM|INSERT INTO|UPDATE public\.(sales|operation_schedules|long_stay_contracts|hotel_stays)/);
  });

  it("fails closed on permission/version/shared/daycare/absence and unsupported snapshots", () => {
    for (const guard of ["NOT public.is_active_operation_member()", "s.version<>p_expected_stay_version",
      "s.checked_in_at IS NOT NULL", "current_setting('transaction_isolation')<>'read committed'",
      "cap.daycare_schedule_id IS NOT NULL", "cap.physical_occupancy_id IS NOT NULL", "cap.shared_room_group_id IS NOT NULL",
      "public.family_booking_members", "public.hotel_physical_occupancy_members", "public.long_stay_absence_events",
      "AT TIME ZONE 'Asia/Seoul'", "p_completed_at>statement_timestamp()"])
      expect(helper).toContain(guard);
  });

  it("locks first, checks the whole infinity interval/self exclusion, then updates atomically", () => {
    const check = helper.indexOf("PERFORM public.assert_hotel_capacity_available");
    const update = helper.indexOf("UPDATE public.hotel_capacity_reservations");
    expect(helper.indexOf("pg_try_advisory_xact_lock")).toBeLessThan(check);
    expect(check).toBeLessThan(update);
    expect(helper).toContain("cap.room_type_id,p_completed_at,cap.reserved_until,cap.quantity,cap.id");
    expect(helper).toContain("other.id<>alloc.id");
    expect(helper).toContain("other.allocated_from<alloc.allocated_until AND other.allocated_until>p_completed_at");
    expect(helper.indexOf("assert_hotel_physical_room_available_internal")).toBeLessThan(update);
    expect(helper.indexOf("assert_hotel_room_allocation_available")).toBeGreaterThan(update);
    expect(helper).not.toContain("EXCEPTION WHEN");
  });
});
