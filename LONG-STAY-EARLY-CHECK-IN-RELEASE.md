# Same-day long-stay early check-in — local candidate, NOT deployed

## 2026-12-28 authorized existing-runtime follow-up (supersedes the earlier unavailable-runtime status below)

Explicit authorization received at15:54 KST to resume **only the existing** `pnm-g-local-stage` and conditionally release after verification. Existing stack ID `f2c06f6359dddec641c5f1dcec5f5ae62a0c8d6230bf693fb04b756fffad7af2`, PG system identifier `7723502464505669000`, same data-directory inode31137017, loopback PG17.12. No new DB, stack, container, port allocation or initialization. No other DB clients at preflight. Other stacks stayed stopped.

Actual PostgreSQL migration installation and business tests now passed, all inside an outer transaction with final ROLLBACK. Evidence: `supabase/qa/long-stay-early-check-in/pg17-result.json`, reusable runner and `ordinary-daycare.sql`. The existing synthetic account was selected only from known `g-/gate-g-…@example.invalid` fixtures; activation/owner role and synthetic Deluxe rooms/types existed only within the transaction and were rolled back. Existing public rows, profile/membership/room values, local project configuration and complete public function fingerprint matched afterward. Existing stack was stopped again, readiness unavailable, same data inode retained.

Passed actual DB cases: explicit14 same-day early check-in and infinity preservation, prior15 entry, same-request replay/different-request rejection, 14–14:30 conflict with no mutation, end-at14 turnover, authenticated-role entry, missing identity/private helper denial, forced downstream rollback; concurrent capacity and allocation INSERTs blocked by original guards with55P03 (~157/161ms);57014 after mutation rolls back then identical request retry succeeds; ordinary hotel and daycare create/assign/check-in/check-out; shared Deluxe existing check-in/reversal suite10 assertions; source-guarded code rollback restores complete function fingerprint. No production writes occurred in these tests.

Found and corrected before release: PostgreSQL `btrim(text)` only trims spaces, whereas the previous source observation used JS/Python-style whitespace trim. The child-source preflight now explicitly trims space/tab/LF/CR, matching the observed production body without weakening its exact hash check. Fixture-only corrections included known local role/configuration setup, SQL CASE parentheses, the documented daycare `operationScheduleId` response field, and ambiguity handling scoped solely to the existing QA anonymous block.

Environment distinction: this is native PG17.12 versus production17.6; the local center adapter has additional restrictive `pnm_access` RLS and a configurable daycare-type ID. We preserved these guards and used its exact configured synthetic type transactionally; this does not assert every policy equals production. No deployed policy or role change is part of the hotfix. Concurrency evidence is competing writer blocked while the check-in transaction holds the existing locks; it is not a committed two-winner race or exhaustive interleaving proof. Browser/production preflight, exact live source and rollback reserve, deployment and target recheck remain required before any real check-in.

Frontend87 unique tests remain the prior result; only the5 affected migration-source checks and type/scoped lint were rerun after the SQL preflight correction. No new frontend implementation was added in this follow-up.

Production base: `8d056c0863d1686bdb34d771914e279ac2d21543`.
Parent correction: `783f771351b3e01b75af272190a40de5d39d97a7` (allocation-time error explanation).
No production writes, check-in, migration, push or deployment in this task. Daejeon worktree preserved.

## Diagnosis and exact scope

The existing `complete_long_stay_check_in` delegates to `complete_hotel_check_in`, which requires an allocation covering the supplied actual instant. A 15:00 allocation therefore rejects the explicitly selected 14:00 actual arrival. The original general reservation editor is not a safe repair: its update RPC replaces both interval ends and can replace a long-stay infinity end with the finite planned checkout boundary. Existing month-confirm RPCs do not provide a start-only edit for already confirmed runtime.

The new migration adds one private, non-public helper and inserts one call into the exact source-pinned long-stay check-in RPC, after its replay/contract-version checks and before its original child check-in call. Public signature, ACL, owner, original permission checks, lifecycle and audit stay intact. No base migration is edited.

For an explicit earlier arrival on the same KST date, an unentered pending long-stay with exactly one original infinite capacity/allocation can extend only `reserved_from` and `allocated_from` in the same room. It requires READ COMMITTED and the existing capacity/type/room/physical guards over the entire `[actual, infinity)` interval. Self exclusion is by exact original capacity/allocation IDs. Another reservation, uncompleted physical occupant or shared occupancy blocks the operation. Shared/family/daycare/absence-linked early expansion fails closed; their original public workflows are not changed. Other dates, future actual instants, stale versions and already processed requests with a different request ID fail. Existing same-request receipt replay runs before the helper.

The existing child RPC records actual entry; the existing lifecycle trigger completes the original check-in schedule. **Planned schedule remains 15:00; actual entry and room usage begin at 14:00.** No contract period, room ID, infinity end, monthly billing, payment or unrelated schedule is rewritten. All work occurs in one transaction. Advisory contention returns PT409 for refresh/retry rather than waiting in an inverted legacy lock order. Existing statement/lock timeout errors abort the transaction.

The long-stay check-in modal now explains the same-day start-only expansion. It uses the same existing RPC; no extra reservation-edit or check-in request is issued.

## Verified locally

- 87 tests across 7 files passed: actual panel entry with synthetic repository adapter (14:00 KST → 05:00Z, one original RPC), prior rejection preserving input, repository error classification, long-stay frontend, assigned arrivals, current physical room and shared/physical presentation regressions.
- Five of the 87 are **source-contract checks**, not SQL execution: exact baseline hash/insertion, replay placement, private helper/ACL preservation, immutable ends/identities, guard and lock ordering.
- `tsc -b`, scoped ESLint, Vite build, `git diff --check` passed. Build used synthetic localhost Supabase settings; it is not a publishable production-configured artifact. Existing >500kB chunk warning remains.
- Existing normal 15:00 server behavior is source-preserved after the early-boundary branch; database execution of this claim is still required.

## Not verified — release remains NO-GO

No approved, running schema-equivalent PG17 QA endpoint was available in this execution. The previous denial of new PG resources was respected. **The new PL/pgSQL was not installed, compiled or executed in a database.** Actual constraints, roles, row locks, concurrent writers, timeout rollback, audit and lifecycle interaction are therefore not claimed passed. No new real-device/WebKit run was performed for the one-line notice; existing UI integration tests are synthetic adapters.

Prepared `supabase/verification/202612280001_long_stay_early_check_in_runtime_qa.sql` requires the existing isolated-environment guard and full real schema with synthetic reference settings and external delivery disabled; it never runs on production. It creates transaction-local synthetic records and ends in ROLLBACK. Cases: original public authenticated RPC, 14:00 success/infinity/self-exclusion, original 15:00, exact replay/different-request rejection, same-room 14–14:30 conflict/no partial update, turnover ending exactly14, unauthorized/private-helper denial, forced downstream rollback. This file is **unexecuted**, including its fixture compatibility.

Additional required two-session/runtime matrix (also unexecuted):

| Case | Required result |
|---|---|
| Concurrent same room or type-capacity writer, both orderings | only one valid winner; other conflict/PT409; no overlapping committed intervals |
| Session A holds global/type/room advisory lock; B early check-in | PT409; cap/allocation/stay/schedule/audit all unchanged; retry after release works |
| Block original stay row, low lock/statement timeout | timeout; complete rollback; same request can retry without false receipt |
| READ REPEATABLE / SERIALIZABLE early path | rejected before writes |
| Shared Deluxe and daycare physical occupant | early path blocked; their original check-in workflows unchanged |
| No remaining total/type capacity | rejection without start/actual/audit mutation |
| Future competing reservation under original infinity | normal writer rejects; no privileged fixture bypass used to manufacture invalid state |
| Ordinary stays, planned15, unknown-time midnight, existing actual entry | original RPC regression; no early rewrite or duplicate actual entry |
| Contract/month/checkout/payment snapshot | unchanged other than expected contract status/version and normal audits |

## Exact source/rollback and single release sequence

Raw `complete_long_stay_check_in` source MD5 before `5a6a7f0517cc96fc41cd879f8b225dad`, expected after `77428ccb628fe457913119c679512706`. Helper source MD5 `ffbcd8f001d41fbc1ff5d49c7da12a4c`. The migration additionally pins the previously observed trimmed child-check-in source hash `93457a694ffd6481c06be76edf3b9ac4` and requires enabled existing safety/lifecycle triggers. Installation stops on baseline/owner/config drift or an already present helper.

1. On an **already approved isolated PG17 full-schema environment**, compare catalog-only preflight against current production evidence, execute migration, runtime QA and two-session matrix above. Do not create a new PG resource or use production as the test environment. Stop if any dependency differs or any case fails.
2. After results pass, request **one exact approval** for this commit (including parent message fix), one narrow migration and the matching UI artifact. Current approval for actual14 arrival does not itself approve new code/migration deployment.
3. Immediately before an approved release: verify live Published/main baseline, original rollback artifact, current exact target unchanged/unentered and D4 entire `[14:00,infinity)` conflict-free. Read-only preflight lists function ACL/owner/config/hashes and triggers; no customer rows. Confirm original source/ACL/owner and recovery ability. No unrelated migrations or Daejeon changes.
4. Apply only this migration transaction (2s DDL lock timeout, abort on mismatch). Verify exact after/helper hashes, original public ACL/owner, private helper denied to API roles, existing guards. Publish only matched reviewed UI artifact by normal procedure. Do not automatically execute a real check-in as a test.
5. Under the existing exact arrival approval, use the original long-stay UI once at14:00 only if still unentered and conflict-free. Verify same original contract/stay/room, infinity ends, planned15/completed schedule, actual14, retained contract period/payments, deleted personal schedule still archived. If already processed, do not repeat.
6. Code rollback file is source-hash guarded and restores only the original public function plus removes helper. Restore the previous UI artifact independently. **Do not roll legitimate actual check-in or room usage back to15**; data correction requires separate exact operational authority. If hash drift or unknown partial migration, stop and inspect rather than force rollback.

Suggested one-time approval wording, only after isolated runtime evidence exists: “검증된 동일 날짜 장기호텔 조기입실 수정 커밋과 해당 migration 하나만 광주에 반영하고, 기존 승인대로 원래 땡칠이 계약·D4·무기한 종료·계약 기간을 보존하여 실제14시 입실을 한 번 처리하겠습니다. 다른 예약·결제·권한과 대전은 변경하지 않으며, 실패 시 코드/화면만 이전 버전으로 복구합니다.”

Current immediate blocker: an approved existing PG17 execution path for the above atomicity/role/concurrency acceptance. Production deployment and actual arrival processing remain stopped; local source and UI tests alone are insufficient to approve a live database hotfix.
