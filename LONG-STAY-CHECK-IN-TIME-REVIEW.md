# Long-stay check-in time error — local candidate

Baseline: `8d056c0863d1686bdb34d771914e279ac2d21543`. Read-only remote/main check on 2026-12-28 returned this exact SHA. Daejeon worktree is separate and untouched.

## Observed cause

The production long-stay form submitted a 14:00 check-in while the linked active capacity and actual room allocation began at 15:00. The target room had no other unarchived allocation or shared physical occupancy overlapping 14:00 through the requested contract period in the read-only query. No customer identities are stored in this report.

Production `complete_hotel_check_in` trimmed prosrc MD5 is `93457a694ffd6481c06be76edf3b9ac4`. The catalog confirmed that it contains the allocation-time predicate and the exact error `입실 완료 전에 해당 시각의 실제 호실 배정이 필요합니다.`. The existing long-stay repository translated every SQLSTATE 23514 to capacity exhaustion, concealing this distinct time-boundary rejection.

The database guard is correct to reject an instant outside the allocated interval. This candidate fixes only the misleading message. It does not make an earlier check-in succeed, change a timestamp, reschedule an allocation, or bypass a capacity/room/permission guard.

## Change

- Recognize only SQLSTATE 23514 plus that exact existing server message.
- Present a validation error asking staff to compare actual check-in with the room-use start.
- Keep original diagnostics and SQLSTATE, other capacity errors, room conflicts, permission and concurrency errors unchanged.
- No SQL/migration, root config, dependencies, other workflows, or production data changes.

## Verification

- Regression reproduced before fix: time rejection incorrectly classified as capacity_conflict.
- 81 tests passed across six files: repository errors, actual LongStayOperationsPanel check-in entry, existing long-stay frontend stabilization, assigned arrivals/turnover, current physical presentation and shared occupancy.
- Six new cases: one exact error mapping, four unrelated error categories, one real panel flow using synthetic RPC rejection.
- Panel test verifies exact chosen 14:00 remains unchanged, one original RPC only, no automatic room confirmation/check-out change/reversal.
- TypeScript build-mode check, scoped ESLint, Vite build and git diff --check passed. Vite retains the existing large-chunk warning.
- No new PostgreSQL runtime, production write, live check-in submission, or deployment. Database concurrency/atomicity and Safari rendering of the new message were not executed; server code is unchanged. Shared/turnover coverage is existing synthetic UI/domain coverage, not new database proof.

## Remaining operation and release gate

Actual arrival at 14:00 must not be changed to 15:00 to satisfy the guard. Resolving the live record requires separately authorized use of a supported workflow to reconcile the original booking/allocation start with the actual arrival, with a fresh conflict check and original contract/stay preservation. If the supported workflow cannot do this atomically for a long stay, stop and prepare a dedicated validated correction path; never directly edit SQL, delete/recreate the contract, or remove guards.

Publishing this message-only candidate requires separate approval and a fresh exact remote/Published comparison. Roll back only this frontend candidate to the prior artifact if approved and later necessary; no database rollback is required for this diff. The local build used synthetic localhost configuration and is not a production deploy artifact.
