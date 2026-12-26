import { hotelAssignedArrivals, hotelAssignedArrivalLabel } from "./hotelAssignedArrivals";
import { daycareBoardKey, daycareCanDropOnRoom, daycareIsBoardArrival, daycareNeedsBoardAssignment } from "./daycareBoardAssignment";
import { daycareDogNames } from "./daycareReservationPresentation";
import { HotelMobileWorkspaceNavigation } from './HotelOperationsWorkspace';
import { HotelMobileFloorplan } from './HotelMobileFloorplan';
import {daycareOperationalStatus} from './daycareOperationalStatus';
import { useHotelPreassignEligibility } from "./useHotelPreassignEligibility";
import "./hotel-unassigned-classification.css";
import { hotelUnassignedClassificationPresentation, hotelUnassignedLabels, type HotelUnassignedItem } from "./hotelUnassignedClassificationPresentation";
import { HotelSelectedDateSummary } from "./HotelSelectedDateSummary";
import { hotelFutureUnassignedPresentation } from "./hotelFutureUnassignedPresentation";
import { type SingleRoomEligibility } from "./hotelOperationsRepository";
import {RoomBoardMotion, RoomBoardCellFrame, RoomBoardDesktopGroup, RoomBoardMobileGroup, roomStageClass} from './HotelRoomBoardPresentation';
import { HistoricalOccupants, HistoricalBoardWarning, historicalRoomPhase } from "./HotelHistoricalRoomGrid";
import type { HistoricalBoard } from "./hotelHistoricalBoardRepository";
import type { CompletedSharedStay } from "./sharedHotelHistoryRepository";
import { hotelRoomBoardDateMode, hotelRoomBoardDateCopy, FUTURE_ROOM_BOARD_NOTICE, type HotelRoomBoardDateMode } from "./hotelRoomBoardDateMode";
import { ChevronDown, Clock3, GripVertical, Sparkles } from "lucide-react";
import {
  type DragEvent,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { Badge, Card, Modal, cn } from "../components/ui";
import type {
  HotelOperationsSnapshot,
  HotelEventRoomProjections,
  HotelRoomSnapshot,
  HotelStay,
} from "./hotelOperationsRepository";
import type {
  SharedHotelOccupancy,
  UnassignedSharedRoomGroup,
} from "../platform/multiDogSharedRoomContract";
import type { DaycareReservation } from "./daycareOperationsRepository";
import {
  activeHotelAllocation,
  currentHotelAllocation,
  hotelStayHasPhysicalHold,
  hotelStayNeedsCheckoutReview,
  hotelOverdueCheckoutLabel,
  hotelEventRoomLabel,
  formatHotelScheduleTime,
  hotelStayDayPhase,
  hotelStayScheduleDate,
  hotelStayScheduleEvent,
  hotelStayUnspecifiedState,
  seoulInputParts,
} from "./hotelOperationsUi";
import {
  hotelStayRoomUnassignMode,
  sharedHotelOccupancyRoomUnassignMode,
} from "./hotelRoomBoardUnassign";

type RoomBoardStage = "check_in" | "in_house" | "check_out";
type MobileRoomFilter = "all" | RoomBoardStage | "empty";

export type HotelRoomBoardDropAction = "assign" | "reassign" | "move";
export type HotelRoomBoardRoomTarget =
  | "same_type"
  | "change_type"
  | "blocked";

export type HotelRoomBoardDragPayload =
  | { kind: "stay"; stayId: string }
  | { kind: "shared_group"; sharedRoomGroupId: string }
  | { kind: "daycare"; scheduleId: string }
  | { kind: "shared_occupancy"; occupancyId: string; expectedVersion: number };

export function serializeHotelRoomBoardDragPayload(payload: HotelRoomBoardDragPayload) {
  return JSON.stringify(payload);
}

export function parseHotelRoomBoardDragPayload(value: string): HotelRoomBoardDragPayload | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Partial<HotelRoomBoardDragPayload>;
    if (parsed.kind === "stay" && typeof parsed.stayId === "string") {
      return { kind: "stay", stayId: parsed.stayId };
    }
    if (parsed.kind === "daycare" && typeof parsed.scheduleId === "string") {
      return { kind: "daycare", scheduleId: parsed.scheduleId };
    }
    if (parsed.kind === "shared_group" && typeof parsed.sharedRoomGroupId === "string") {
      return { kind: "shared_group", sharedRoomGroupId: parsed.sharedRoomGroupId };
    }
    if (
      parsed.kind === "shared_occupancy" &&
      typeof parsed.occupancyId === "string" &&
      typeof parsed.expectedVersion === "number" &&
      Number.isInteger(parsed.expectedVersion) &&
      parsed.expectedVersion >= 0
    ) {
      return {
        kind: "shared_occupancy",
        occupancyId: parsed.occupancyId,
        expectedVersion: parsed.expectedVersion,
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function hotelRoomBoardSharedGroupCanDrop(
  group: UnassignedSharedRoomGroup,
  room: HotelRoomSnapshot,
  occupied: boolean,
) {
  return !occupied &&
    room.isActive &&
    room.roomTypeCode.trim().toUpperCase() === "DELUXE" &&
    room.roomTypeId === group.roomTypeId;
}

const ROOM_BOARD_DRAG_THRESHOLD = 7;
const MOBILE_ROOM_BOARD_QUERY = "(max-width: 767px)";

function useMobileRoomBoardProjection() {
  const [mobile, setMobile] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia(MOBILE_ROOM_BOARD_QUERY).matches
      : false,
  );

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(MOBILE_ROOM_BOARD_QUERY);
    const sync = () => setMobile(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  return mobile;
}

export function isHotelRoomBoardDragGesture(
  deltaX: number,
  deltaY: number,
  threshold = ROOM_BOARD_DRAG_THRESHOLD,
) {
  return Math.hypot(deltaX, deltaY) >= threshold;
}

export function hotelRoomBoardDropAction(
  stay: HotelStay,
): HotelRoomBoardDropAction | null {
  if (stay.checkedOutAt) return null;
  const allocation = activeHotelAllocation(stay);
  if (!allocation) return "assign";
  return stay.checkedInAt ? "move" : "reassign";
}

export function hotelRoomBoardStage(
  stay: HotelStay,
  selectedDate: string,
): RoomBoardStage {
  const phase = hotelStayDayPhase(stay, selectedDate);
  if (phase === "퇴실") return "check_out";
  if (phase === "이용중") return "in_house";
  return "check_in";
}

export function hotelRoomBoardUnassigned(stays: HotelStay[], selectedInstant?: string) {
  return stays.filter(
    (stay) =>
      !stay.archivedAt &&
      !stay.checkedInAt &&
      !stay.checkedOutAt &&
      !currentHotelAllocation(stay, selectedInstant),
  );
}

export function hotelRoomBoardRoomTarget(
  stay: HotelStay,
  room: HotelRoomSnapshot,
  occupied: boolean,
): HotelRoomBoardRoomTarget {
  const allocation = activeHotelAllocation(stay);
  if (
    occupied ||
    stay.checkedOutAt ||
    (!allocation && !stay.capacityReservation?.roomTypeId) ||
    allocation?.roomId === room.id
  ) {
    return "blocked";
  }
  return stay.capacityReservation?.roomTypeId === room.roomTypeId
    ? "same_type"
    : allocation
      ? "change_type"
      : "blocked";
}

export function canDropHotelStayToUnassigned(stay: HotelStay) {
  return hotelStayRoomUnassignMode(stay) !== null;
}

export function hotelRoomBoardOccupiesRoom(stay: HotelStay, selectedInstant?: string) {
  return !stay.checkedOutAt && currentHotelAllocation(stay, selectedInstant) !== null;
}

export function hotelRoomBoardRecommendedRoom(
  stay: HotelStay,
  rooms: HotelRoomSnapshot[],
  occupiedRoomIds: Set<string>,
) {
  const roomTypeId = stay.capacityReservation?.roomTypeId;
  if (!roomTypeId) return null;
  const allocation = activeHotelAllocation(stay);
  const currentRoom = rooms.find((room) => room.id === allocation?.roomId);
  return (
    rooms
      .filter(
        (room) =>
          room.isActive &&
          room.roomTypeId === roomTypeId &&
          room.id !== allocation?.roomId &&
          !occupiedRoomIds.has(room.id),
      )
      .sort((left, right) => {
        if (currentRoom) {
          const distance =
            Math.abs(left.sortOrder - currentRoom.sortOrder) -
            Math.abs(right.sortOrder - currentRoom.sortOrder);
          if (distance !== 0) return distance;
        }
        return (
          left.sortOrder - right.sortOrder ||
          left.name.localeCompare(right.name)
        );
      })[0] ?? null
  );
}

export function hotelRoomBoardCheckInTime(stay: HotelStay) {
  const schedule = hotelStayScheduleEvent(stay, "check_in");
  if (!schedule) return "입실 시간 없음";
  if (schedule.timeUnspecified) return "시간 미정";
  return seoulInputParts(schedule.startsAt).time;
}

function roomBoardScheduleTime(
  stay: HotelStay,
  eventKind: "check_in" | "check_out",
) {
  const schedule = hotelStayScheduleEvent(stay, eventKind);
  if (!schedule) return null;
  if (schedule.timeUnspecified) return "시간 미정";
  return seoulInputParts(schedule.startsAt).time;
}

function roomBoardCompactDate(date: string, selectedDate: string) {
  const [year, month, day] = date.split("-").map(Number);
  if (date.slice(0, 4) === selectedDate.slice(0, 4)) {
    return `${month}/${day}`;
  }
  return `${year}. ${month}. ${day}.`;
}

export function hotelRoomBoardPhaseTime(
  stay: HotelStay,
  selectedDate: string,
) {
  const checkInDate = hotelStayScheduleDate(stay, "check_in");
  const checkOutDate = hotelStayScheduleDate(stay, "check_out");
  const checkInTime = roomBoardScheduleTime(stay, "check_in");
  const checkOutTime = roomBoardScheduleTime(stay, "check_out");

  if (checkInDate === selectedDate && checkOutDate === selectedDate) {
    if (!checkInTime || !checkOutTime) return null;
    return `${checkInTime === "시간 미정" ? "입실 시간 미정" : checkInTime} → ${
      checkOutTime === "시간 미정" ? "퇴실 시간 미정" : checkOutTime
    }`;
  }
  if (checkInDate === selectedDate) {
    return checkInTime
      ? `입실 ${checkInTime}`
      : null;
  }
  if (checkOutDate === selectedDate) {
    return checkOutTime
      ? `퇴실 ${checkOutTime}`
      : null;
  }
  if (checkInDate && checkInDate < selectedDate) {
    if (!checkOutDate || !checkOutTime) return null;
    const checkoutDate = roomBoardCompactDate(checkOutDate, selectedDate);
    return checkOutTime === "시간 미정"
      ? `퇴실 ${checkoutDate} · 시간 미정`
      : `퇴실 ${checkoutDate} ${checkOutTime}`;
  }
  return checkInTime
    ? `입실 ${checkInTime}`
    : null;
}

export type HotelRoomBoardUnassignedGroup =
  | "overdue"
  | "today"
  | "future";

function compareUnassignedStay(left: HotelStay, right: HotelStay) {
  const leftSchedule = hotelStayScheduleEvent(left, "check_in");
  const rightSchedule = hotelStayScheduleEvent(right, "check_in");
  const dateOrder = (leftSchedule
    ? seoulInputParts(leftSchedule.startsAt).date
    : "").localeCompare(
    rightSchedule ? seoulInputParts(rightSchedule.startsAt).date : "",
  );
  if (dateOrder !== 0) return dateOrder;
  const unknownOrder = Number(Boolean(leftSchedule?.timeUnspecified)) -
    Number(Boolean(rightSchedule?.timeUnspecified));
  if (unknownOrder !== 0) return unknownOrder;
  const timeOrder = (leftSchedule?.startsAt ?? "").localeCompare(
    rightSchedule?.startsAt ?? "",
  );
  return timeOrder || left.dogName.localeCompare(right.dogName);
}

export function hotelRoomBoardUnassignedGroups(
  stays: HotelStay[],
  selectedDate: string,
  selectedInstant?: string,
) {
  const groups: Record<HotelRoomBoardUnassignedGroup, HotelStay[]> = {
    overdue: [],
    today: [],
    future: [],
  };
  hotelRoomBoardUnassigned(stays, selectedInstant).forEach((stay) => {
    const checkInDate = hotelStayScheduleDate(stay, "check_in");
    const group = !checkInDate || checkInDate < selectedDate
      ? "overdue"
      : checkInDate === selectedDate
        ? "today"
        : "future";
    groups[group].push(stay);
  });
  groups.overdue.sort(compareUnassignedStay);
  groups.today.sort(compareUnassignedStay);
  groups.future.sort(compareUnassignedStay);
  return groups;
}

export function hotelRoomBoardCompletedCheckouts(
  stays: HotelStay[],
  selectedDate: string,
) {
  return stays
    .filter(
      (stay) =>
        stay.checkedOutAt &&
        seoulInputParts(stay.checkedOutAt).date === selectedDate,
    )
    .sort((left, right) =>
      (left.checkedOutAt ?? "").localeCompare(right.checkedOutAt ?? ""),
    );
}

function stageClass(stage: RoomBoardStage) {
  if (stage === "in_house") {
    return "border-emerald-300 bg-emerald-50 text-emerald-950";
  }
  if (stage === "check_out") {
    return "border-orange-300 bg-orange-50 text-orange-950";
  }
  return "border-blue-300 bg-blue-50 text-blue-950";
}

function stageBadgeClass(stage: RoomBoardStage, waiting: boolean) {
  if (waiting) return "bg-amber-100 text-amber-800 ring-amber-300/70";
  if (stage === "in_house") {
    return "bg-emerald-100 text-emerald-800 ring-emerald-300/70";
  }
  if (stage === "check_out") {
    return "bg-orange-100 text-orange-900 ring-orange-300/70";
  }
  return "bg-blue-100 text-blue-800 ring-blue-300/70";
}

export function hotelRoomBoardDogStatus(stay: HotelStay, selectedDate: string) {
  const checkInDate = hotelStayScheduleDate(stay, "check_in");
  const checkOutDate = hotelStayScheduleDate(stay, "check_out");
  const now = new Date();
  // Current operations show the next required action. Other dates retain the
  // existing schedule visualization; occupancy itself is filtered separately.
  if (selectedDate === seoulInputParts(now.toISOString()).date) {
    if (stay.checkedOutAt) return { label: "완료", stage: "check_out" as const };
    if (!stay.checkedInAt && checkInDate === selectedDate) {
      return { label: "입실", stage: "check_in" as const };
    }
    if (stay.checkedInAt) {
      const checkout = hotelStayScheduleEvent(stay, "check_out");
      if (checkout && !checkout.timeUnspecified && new Date(checkout.startsAt).getTime() < now.getTime()) {
        return { label: "퇴실 지연", stage: "check_out" as const };
      }
      if (checkOutDate === selectedDate) return { label: "퇴실", stage: "check_out" as const };
      return { label: "이용중", stage: "in_house" as const };
    }
  }
  if (checkInDate === selectedDate && checkOutDate === selectedDate) {
    return { label: "입실·퇴실", stage: "check_out" as const };
  }
  if (checkInDate === selectedDate) return { label: "입실", stage: "check_in" as const };
  if (checkOutDate === selectedDate) return { label: "퇴실", stage: "check_out" as const };

  const phase = hotelStayDayPhase(stay, selectedDate) as string | null;
  if (stay.checkedOutAt || phase === "완료") return { label: "완료", stage: "check_out" as const };
  if (phase === "이용중" || stay.checkedInAt) return { label: "이용중", stage: "in_house" as const };
  return { label: "입실", stage: "check_in" as const };
}

export function sharedRoomCardStage(
  occupancy: SharedHotelOccupancy,
  staysById: ReadonlyMap<string, HotelStay>,
  selectedDate: string,
): RoomBoardStage | null {
  const stages = occupancy.members
    .filter((member) => member.status === "active")
    .map((member) => staysById.get(member.hotelStayId))
    .filter((stay): stay is HotelStay => Boolean(stay))
    .map((stay) => hotelRoomBoardDogStatus(stay, selectedDate).stage);
  if (!stages.length) return null;
  if (selectedDate === seoulInputParts(new Date().toISOString()).date) {
    // Overdue and due departures share the existing coral room stage;
    // each member keeps its own label and existing overdue detail treatment.
    if (stages.includes("check_out")) return "check_out";
    if (stages.includes("check_in")) return "check_in";
    return "in_house";
  }
  if (stages.includes("in_house")) return "in_house";
  if (stages.every((stage) => stage === "check_out")) return "check_out";
  return "check_in";
}


function daycareRoomStage(reservation: DaycareReservation): RoomBoardStage {
  return reservation.lifecycleStatus === "checked_in" ? "in_house" : "check_in";
}

function roomBoardRoomStage(
  stays: readonly HotelStay[],
  sharedOccupancy: SharedHotelOccupancy | null,
  daycareReservation: DaycareReservation | null,
  staysById: ReadonlyMap<string, HotelStay>,
  selectedDate: string,
) {
  if (daycareReservation) return daycareRoomStage(daycareReservation);
  if (sharedOccupancy) {
    return sharedRoomCardStage(sharedOccupancy, staysById, selectedDate);
  }
  return stays[0]
    ? hotelRoomBoardDogStatus(stays[0], selectedDate).stage
    : null;
}

function stayRoomId(stay: HotelStay, selectedInstant?: string) {
  return currentHotelAllocation(stay, selectedInstant)?.roomId ?? null;
}

function DraggableStayCard({
  stay,
  selectedDate,
  disabled,
  dragging,
  returning,
  settling,
  variant,
  mobile = false,
  onOpen,
  onSelectForDrop,
  onDragStart,
  onPointerStart,
}: {
  stay: HotelStay;
  selectedDate: string;
  disabled: boolean;
  dragging: boolean;
  returning: boolean;
  settling: boolean;
  variant: "waiting" | "arrival" | "room";
  mobile?: boolean;
  onOpen: () => void;
  onSelectForDrop: (stayId: string) => void;
  onDragStart: (event: DragEvent<HTMLDivElement>, stayId: string) => void;
  onPointerStart: (stayId: string) => void;
}) {
  const pointerOriginRef = useRef<{ x: number; y: number } | null>(null);
  const dragGestureRef = useRef(false);
  const suppressOpenRef = useRef(false);
  useEffect(() => {
    if (dragging || !suppressOpenRef.current) return;
    const timer = window.setTimeout(() => {
      suppressOpenRef.current = false;
      dragGestureRef.current = false;
    }, 0);
    return () => window.clearTimeout(timer);
  }, [dragging]);
  const dogStatus = hotelRoomBoardDogStatus(stay, selectedDate);
  const stage = dogStatus.stage;
  const unspecified = hotelStayUnspecifiedState(stay);
  const draggable = !disabled && hotelRoomBoardDropAction(stay) !== null;
  const roomType =
    stay.capacityReservation?.roomTypeCode ??
    stay.capacityReservation?.roomTypeName ??
    "객실 미정";
  const overdueLabel = selectedDate === seoulInputParts(new Date().toISOString()).date ? hotelOverdueCheckoutLabel(stay) : null;
  const overdue = overdueLabel !== null;
  const phaseTime = overdueLabel ?? hotelRoomBoardPhaseTime(stay, selectedDate);
  return (
    <div
      draggable={draggable}
      onDragStart={(event) => {
        if (!draggable) return;
        dragGestureRef.current = true;
        suppressOpenRef.current = true;
        onDragStart(event, stay.id);
      }}
      onPointerDown={(event) => {
        if (!draggable) return;
        pointerOriginRef.current = { x: event.clientX, y: event.clientY };
        dragGestureRef.current = false;
      }}
      onPointerMove={(event: ReactPointerEvent<HTMLDivElement>) => {
        const origin = pointerOriginRef.current;
        if (!draggable || !origin || dragGestureRef.current) return;
        if (
          !isHotelRoomBoardDragGesture(
            event.clientX - origin.x,
            event.clientY - origin.y,
          )
        ) {
          return;
        }
        dragGestureRef.current = true;
        suppressOpenRef.current = true;
        onPointerStart(stay.id);
      }}
      onPointerUp={() => {
        pointerOriginRef.current = null;
      }}
      onPointerCancel={() => {
        pointerOriginRef.current = null;
      }}
      data-testid={`hotel-room-board-stay-${stay.id}`}
      data-room-phase={variant === "arrival" ? "arrival" : stage}
      className={cn(
        "hotel-room-card-settle group relative select-none rounded-xl border shadow-sm transition-[transform,box-shadow,opacity] duration-200 ease-out will-change-transform",
        variant === "arrival"
          ? cn("border-slate-200 bg-white text-slate-950", mobile ? "px-3 py-2.5" : "px-3 py-2")
          : variant === "waiting"
          ? cn(
              "border-amber-300 bg-amber-50 text-amber-950",
              mobile ? "px-3 py-2.5" : "px-2.5 py-1.5",
            )
          : cn(mobile ? "px-3 py-2.5" : "px-2 py-1", stageClass(stage)),
        draggable &&
          "cursor-grab hover:-translate-y-0.5 hover:shadow-lg active:cursor-grabbing",
        dragging &&
          "z-10 rotate-[1.25deg] scale-[1.04] cursor-grabbing opacity-40 shadow-[0_26px_54px_rgb(15_23_42_/_0.34)] ring-2 ring-white/80",
        returning && "hotel-room-card-return",
        settling && "hotel-room-card-absorb",
        disabled && "opacity-60",
      )}
    >
      {dragging ? (
        <div className="pointer-events-none absolute inset-1 rounded-lg border border-dashed border-slate-500/50 bg-white/35" />
      ) : null}
      <div className="relative flex min-h-9 w-full items-start gap-1">
        <button
          type="button"
          aria-label={`${stay.dogName} 호실 이동 시작`}
          disabled={!draggable}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            if (draggable) onSelectForDrop(stay.id);
          }}
          className="-m-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl opacity-70 transition hover:bg-white/70 hover:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed sm:-m-1 sm:h-8 sm:w-8 sm:rounded-lg sm:opacity-45"
        >
          <GripVertical size={17} />
        </button>
        <button
          type="button"
          onClick={(event) => {
            if (suppressOpenRef.current || dragGestureRef.current) {
              event.preventDefault();
              event.stopPropagation();
              suppressOpenRef.current = false;
              dragGestureRef.current = false;
              return;
            }
            onOpen();
          }}
          className="min-w-0 flex-1 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <span className="min-w-0 flex-1">
            <span className={cn("hotel-dog-name pm-d-room-entity block truncate font-extrabold tracking-[-0.015em] text-slate-950", mobile ? "text-base leading-6" : "text-[15px] leading-5")}>
              {stay.dogName}
            </span>
            {variant !== "arrival" ? <span className="mt-0.5 block">
              <span
                className={cn(
                  "hotel-status inline-flex rounded-full px-1.5 py-px font-extrabold ring-1 ring-inset",
                  mobile ? "text-xs leading-5" : "text-[9px] leading-[0.875rem]",
                  stageBadgeClass(stage, variant === "waiting" || dogStatus.label === "퇴실 지연"),
                )}
              >
                {variant === "waiting"
                  ? "호실 미배정"
                  : dogStatus.label}
              </span>
            </span> : null}
            {overdue && (variant === "waiting" || dogStatus.label !== "퇴실 지연") ? <span className="block text-xs font-bold text-amber-800" role="status">퇴실 지연</span> : null}
            {stay.checkedInAt ? <span className="hotel-actual-time"><small>실제 입실</small><time dateTime={stay.checkedInAt}>{seoulInputParts(stay.checkedInAt).date} {seoulInputParts(stay.checkedInAt).time}</time></span> : null}
            {phaseTime ? (
              <span className={cn("mt-0.5 flex min-w-0 items-center gap-1 truncate font-bold tabular-nums text-slate-800", mobile ? "text-xs leading-5" : "text-[11px]")}>
                <Clock3 className="shrink-0" size={12} />{!overdue ? <span className="hotel-planned-label">{variant === "arrival" ? "입실 예정" : "예정"}</span> : null}
                <span className={overdue ? "min-w-0 flex-1 whitespace-normal break-words" : undefined}>{variant !== "room"
                  ? formatHotelScheduleTime(stay, "check_in")
                  : phaseTime}</span>
              </span>
            ) : null}
            {variant !== "room" || unspecified.roomType || !["DELUXE", "STANDARD"].includes(roomType) ? <span className={cn("block truncate font-semibold text-slate-500", mobile ? "text-xs leading-5" : "text-[10px]")}>
              {unspecified.roomType ? "객실 유형 미정" : roomType}
            </span> : null}
          </span>
        </button>
      </div>
    </div>
  );
}

export function SharedRoomCard({
  occupancy,
  staysById,
  selectedDate,
  onOpen,
  mobile = false,
  draggable = false,
  dragging = false,
  onDragStart,
}: {
  occupancy: SharedHotelOccupancy;
  staysById: ReadonlyMap<string, HotelStay>;
  selectedDate: string;
  onOpen: () => void;
  mobile?: boolean;
  draggable?: boolean;
  dragging?: boolean;
  onDragStart?: (event: DragEvent<HTMLDivElement>, occupancy: SharedHotelOccupancy) => void;
}) {
  const activeMembers = occupancy.members.filter((member) => member.status === "active");
  const cardStage = sharedRoomCardStage(occupancy, staysById, selectedDate);
  return (
    <div
      draggable={draggable}
      onDragStart={(event) => {
        if (!draggable) {
          event.preventDefault();
          return;
        }
        onDragStart?.(event, occupancy);
      }}
      className={cn(draggable && "cursor-grab active:cursor-grabbing", dragging && "opacity-60")}
    >
    <button
      type="button"
      data-testid={`shared-room-card-${occupancy.id}`}
      data-room-phase={cardStage ?? "unknown"}
      onClick={onOpen}
      className={cn(
        "w-full rounded-xl border text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-primary",
        mobile ? "px-3 py-3" : "px-2 py-2",
        cardStage ? stageClass(cardStage) : "border-slate-300 bg-slate-50 text-slate-950",
      )}
    >
      <span className="hotel-shared-label flex items-center justify-between gap-1">
        <strong className="truncate text-sm">같은 방 투숙</strong>
        <Badge tone="blue">공유</Badge>
      </span>
      <span className="mt-1 grid gap-1">
        {activeMembers.map((member) => {
          const stay = staysById.get(member.hotelStayId);
          const status = stay ? hotelRoomBoardDogStatus(stay, selectedDate) : null;
          const overdueLabel = stay && selectedDate === seoulInputParts(new Date().toISOString()).date ? hotelOverdueCheckoutLabel(stay) : null;
          const overdue = overdueLabel !== null;
          const phaseTime = overdueLabel ?? (stay ? hotelRoomBoardPhaseTime(stay, selectedDate) : null);
          return (
            <span key={member.id} className="hotel-shared-member pm-d-shared-member grid min-w-0 grid-cols-[1fr_auto] items-center gap-x-1.5">
              <span className={cn("hotel-dog-name pm-d-room-entity truncate font-extrabold", mobile ? "text-sm leading-5" : "text-xs")}>{member.dogName}</span>
              {status ? (
                <span className={cn("hotel-status shrink-0 rounded-full px-1.5 py-px font-extrabold ring-1 ring-inset", mobile ? "text-xs leading-5" : "text-[9px] leading-[0.875rem]", stageBadgeClass(status.stage, status.label === "퇴실 지연"))}>
                  {status.label}
                </span>
              ) : <span className={cn("font-bold text-slate-500", mobile ? "text-xs" : "text-[9px]")}>일정 확인</span>}
              {overdue && status?.label !== "퇴실 지연" ? <span className="col-span-2 text-xs font-bold text-amber-800">퇴실 지연</span> : null}
              {phaseTime ? <span className={cn("col-span-2 font-semibold tabular-nums text-slate-600", overdue ? "whitespace-normal break-words" : "truncate", mobile ? "text-xs leading-5" : "text-[9px]")}>{phaseTime}</span> : null}
            </span>
          );
        })}
      </span>
      <span className={cn("hotel-shared-caption mt-1 block font-semibold", mobile ? "text-xs" : "text-[11px]")}>함께 투숙 · {activeMembers.length}마리 · 객실 1실</span>
    </button>
    </div>
  );
}

function UnassignedSharedRoomCard({
  group,
  arrivalLabel,
  arrival = false,
  disabled,
  dragging,
  mobile,
  onSelectForDrop,
  onDragStart,
  onPointerStart,
  onDaycarePointerRelease,
  onCancel,
  serviceLabel = "함께 투숙",
  roomTypeCode = "DELUXE",
  daycare = false,
}: {
  group: Pick<UnassignedSharedRoomGroup, "sharedRoomGroupId" | "dogCount" | "reservedFrom" | "reservedUntil"> & { dogMembers: readonly { dogName: string }[] };
  arrivalLabel?: string;
  arrival?: boolean;
  disabled: boolean;
  dragging: boolean;
  mobile: boolean;
  onSelectForDrop: (sharedRoomGroupId: string) => void;
  onDragStart: (event: DragEvent<HTMLDivElement>, sharedRoomGroupId: string) => void;
  onPointerStart: (sharedRoomGroupId: string) => void;
  onDaycarePointerRelease?: (sharedRoomGroupId: string, roomId: string | null) => void;
  onCancel?: (sharedRoomGroupId: string) => void;
  serviceLabel?: string;
  roomTypeCode?: string;
  daycare?: boolean;
}) {
  const pointerOriginRef = useRef<{ x: number; y: number } | null>(null);
  const draggable = !disabled;
  const daycarePointerMoved = useRef(false);
  const daycarePointerCleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => daycarePointerCleanup.current?.(), []);
  const format = (value: string) => new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(value));
  return (
    <div
      draggable={draggable && !daycare}
      data-testid={daycare ? `hotel-room-board-unassigned-${group.sharedRoomGroupId}` : `hotel-room-board-unassigned-shared-${group.sharedRoomGroupId}`}
      onDragStart={(event) => draggable && onDragStart(event, group.sharedRoomGroupId)}
      onPointerDown={(event) => {
        if (daycare) {
          daycarePointerCleanup.current?.();
          daycarePointerMoved.current = false;
          // Use mouse events across the board, not a native Safari drag session
          // or a movement listener limited to the card's original bounds.
          if (!draggable || event.pointerType !== "mouse" || event.button !== 0) return;
          const { clientX: x, clientY: y, pointerId } = event;
          const board = event.currentTarget.closest('[data-testid="hotel-room-board"]');
          const clear = () => {
            window.removeEventListener("pointermove", move, true);
            window.removeEventListener("pointerup", release, true);
            window.removeEventListener("pointercancel", cancel, true);
            window.removeEventListener("blur", cancel);
            daycarePointerCleanup.current = null;
          };
          const move = (pointer: PointerEvent) => {
            if (pointer.pointerId !== pointerId || daycarePointerMoved.current
              || !isHotelRoomBoardDragGesture(pointer.clientX - x, pointer.clientY - y)) return;
            daycarePointerMoved.current = true;
            onPointerStart(group.sharedRoomGroupId);
          };
          const cancel = () => {
            clear();
            if (daycarePointerMoved.current) onDaycarePointerRelease?.(group.sharedRoomGroupId, null);
          };
          const release = (pointer: PointerEvent) => {
            if (pointer.pointerId !== pointerId) return;
            // Some fast drags have no intervening pointermove on the source.
            move(pointer);
            clear();
            if (!daycarePointerMoved.current) return;
            const target = pointer.target instanceof Element ? pointer.target.closest("[data-daycare-drop-room]") : null;
            onDaycarePointerRelease?.(group.sharedRoomGroupId,
              target && board?.contains(target) ? target.getAttribute("data-daycare-drop-room") : null);
          };
          daycarePointerCleanup.current = clear;
          window.addEventListener("pointermove", move, true);
          window.addEventListener("pointerup", release, true);
          window.addEventListener("pointercancel", cancel, true);
          window.addEventListener("blur", cancel);
          return;
        }
        if (draggable) pointerOriginRef.current = { x: event.clientX, y: event.clientY };
      }}
      onPointerMove={(event) => {
        const origin = pointerOriginRef.current;
        if (!origin || !draggable) return;
        if (isHotelRoomBoardDragGesture(event.clientX - origin.x, event.clientY - origin.y)) {
          pointerOriginRef.current = null;
          onPointerStart(group.sharedRoomGroupId);
        }
      }}
      onPointerUp={() => { pointerOriginRef.current = null; }}
      onPointerCancel={() => { pointerOriginRef.current = null; }}
      className={cn(
        "group relative select-none rounded-xl border transition",
        arrival ? "border-slate-200 bg-white text-slate-950" : "border-indigo-300 bg-indigo-50 text-indigo-950 shadow-sm",
        mobile ? "px-3 py-3" : "px-3 py-2.5",
        draggable && "cursor-grab hover:-translate-y-0.5 hover:shadow-lg active:cursor-grabbing",
        dragging && "scale-[1.03] opacity-40 ring-2 ring-indigo-300",
        disabled && "opacity-60",
      )}
    >
      <div className="flex items-start gap-1.5">
        <button
          type="button"
          aria-label={`${group.dogMembers.map((member) => member.dogName).join(" · ")} 객실 배정 시작`}
          disabled={!draggable}
          onPointerDown={(event) => { if (!daycare) event.stopPropagation(); }}
          onClick={(event) => {
            event.stopPropagation();
            if (draggable && !(daycare && daycarePointerMoved.current && event.detail > 0)) onSelectForDrop(group.sharedRoomGroupId);
          }}
          className="-m-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl opacity-60 hover:bg-white/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <GripVertical size={17} />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <strong className="break-keep text-sm font-extrabold leading-5">
              {group.dogMembers.map((member) => member.dogName).join(" · ")}
            </strong>
            <Badge tone="blue">{serviceLabel}</Badge>
          </div>
          <p className="mt-1 text-xs font-bold text-indigo-800">{roomTypeCode}{!arrival ? " · 호실 미배정" : ""}</p>
          <p className="mt-0.5 text-xs font-semibold tabular-nums text-indigo-700">
            {arrivalLabel ?? `${format(group.reservedFrom)} → ${format(group.reservedUntil)}`}
          </p>
          <p className="mt-0.5 text-[11px] font-bold text-indigo-700">{group.dogCount}마리 · 객실 1실</p>
          {onCancel ? <button
            type="button"
            disabled={disabled}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onCancel(group.sharedRoomGroupId);
            }}
            className="mt-2 min-h-10 rounded-lg border border-red-300 bg-white px-3 text-xs font-extrabold text-red-700 transition hover:bg-red-50 disabled:opacity-50"
          >
            예약 취소
          </button> : null}
        </div>
      </div>
    </div>
  );
}

type CurrentRoomCellProps = {
  room: HotelRoomSnapshot;
  stays: HotelStay[];
  plannedArrivals: HotelStay[];
  sharedOccupancy: SharedHotelOccupancy | null;
  daycareReservation: DaycareReservation | null;
  staysById: ReadonlyMap<string, HotelStay>;
  selectedDate: string;
  draggedStay: HotelStay | null;
  draggedSharedGroup: UnassignedSharedRoomGroup | null;
  draggedDaycareKey: string | null;
  canDropDaycare: boolean;
  showDaycareDropButton: boolean;
  draggedSharedOccupancyId: string | null;
  draggedStayId: string | null;
  draggedSharedGroupId: string | null;
  returningStayId: string | null;
  settlingStayId: string | null;
  hoveredRoomId: string | null;
  preassignEligibility?: SingleRoomEligibility | null;
  recommended: boolean;
  settling: boolean;
  processing: boolean;
  allowCrossTypeChange: boolean;
  allowCheckInReversal: boolean;
  onOpenStay: (stayId: string) => void;
  onOpenSharedOccupancy: (occupancyId: string) => void;
  onDropStay: (
    stayId: string,
    roomId: string,
    requiresRoomTypeChange: boolean,
  ) => void;
  onDropSharedGroup: (sharedRoomGroupId: string, roomId: string) => void;
  onDragStart: (event: DragEvent<HTMLDivElement>, stayId: string) => void;
  onSelectForDrop: (stayId: string) => void;
  onPointerDrop: (roomId: string) => void;
  onPointerStart: (stayId: string) => void;
  onSharedOccupancyDragStart: (
    event: DragEvent<HTMLDivElement>,
    occupancy: SharedHotelOccupancy,
  ) => void;
  onTargetHover: (roomId: string | null) => void;
  mobile?: boolean;
};
type HistoricalRoomCellProps = {historyRoom: HistoricalBoard["rooms"][number]; selectedDate:string; mobile?:boolean; onOpenStay:(id:string)=>void};
function RoomCell(props: CurrentRoomCellProps | HistoricalRoomCellProps) {
  if ("historyRoom" in props) {
    const {historyRoom:room,selectedDate,mobile=false,onOpenStay}=props;
    return <RoomBoardCellFrame mobile={mobile} data-testid={`hotel-room-board-room-${room.roomId}`} data-room-phase={historicalRoomPhase(room.segments)??"empty"} data-room-content={room.segments.length ? "occupied" : "empty"} className={roomStageClass(historicalRoomPhase(room.segments))}>
      <div className="mb-1 flex min-w-0 items-center justify-between gap-1.5 px-0.5"><b className="whitespace-nowrap text-sm font-extrabold text-text-primary">{room.roomName}</b></div>
      {room.segments.length?<HistoricalOccupants segments={room.segments} onOpenStay={onOpenStay} mobile={mobile} date={selectedDate}/>:<div aria-hidden="true" className="min-h-8"/>}
    </RoomBoardCellFrame>;
  }
  const {
  room,
  stays,
  plannedArrivals,
  sharedOccupancy,
  daycareReservation,
  staysById,
  selectedDate,
  draggedStay,
  draggedSharedGroup,
  draggedDaycareKey,
  canDropDaycare,
  showDaycareDropButton,
  draggedSharedOccupancyId,
  draggedStayId,
  draggedSharedGroupId,
  returningStayId,
  settlingStayId,
  hoveredRoomId,
  recommended,
  preassignEligibility,
  settling,
  processing,
  allowCrossTypeChange,
  allowCheckInReversal,
  onOpenStay,
  onOpenSharedOccupancy,
  onDropStay,
  onDropSharedGroup,
  onDragStart,
  onSelectForDrop,
  onPointerDrop,
  onPointerStart,
  onSharedOccupancyDragStart,
  onTargetHover,
  mobile = false,
} = props;
  const targetState = draggedStay
    ? (!activeHotelAllocation(draggedStay) && !draggedStay.checkedInAt
      ? preassignEligibility?.rooms.find(r => r.roomId === room.id)?.eligible ? "same_type" : "blocked"
      : hotelRoomBoardRoomTarget(draggedStay, room, stays.length > 0 || Boolean(sharedOccupancy) || Boolean(daycareReservation)))
    : "blocked";
  const occupied = stays.length > 0 || Boolean(sharedOccupancy) || Boolean(daycareReservation);
  const acceptsDraggedSharedGroup = Boolean(
    draggedSharedGroup &&
    hotelRoomBoardSharedGroupCanDrop(draggedSharedGroup, room, occupied),
  );
  const acceptsDraggedStay = canDropDaycare || acceptsDraggedSharedGroup || (
    targetState !== "blocked" &&
    (targetState !== "change_type" || allowCrossTypeChange)
  );
  const requiresRoomTypeChange = targetState === "change_type";
  const isHoveredDropTarget = acceptsDraggedStay && hoveredRoomId === room.id;
  const roomStage = daycareReservation && !mobile
    ? null
    : roomBoardRoomStage(
        stays,
        sharedOccupancy,
        daycareReservation,
        staysById,
        selectedDate,
      );
  return (
    <RoomBoardCellFrame mobile={mobile}
      data-testid={`hotel-room-board-room-${room.id}`}
      data-room-phase={roomStage ?? "empty"}
      data-room-content={occupied ? "occupied" : "empty"}
      data-daycare-drop-room={room.id}
      onPointerDown={() => {
        if (acceptsDraggedStay) onPointerDrop(room.id);
      }}
      onDragEnter={(event) => {
        if (acceptsDraggedStay) {
          event.preventDefault();
          onTargetHover(room.id);
        }
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          onTargetHover(null);
        }
      }}
      onDragOver={(event) => {
        if (acceptsDraggedStay) {
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
          onTargetHover(room.id);
        }
      }}
      onDrop={(event) => {
        event.preventDefault();
        onTargetHover(null);
        const payload = parseHotelRoomBoardDragPayload(
          event.dataTransfer.getData("application/x-hotel-room-board-drag"),
        );
        if (payload?.kind === "daycare" || draggedDaycareKey) {
          const daycareKey = payload?.kind === "daycare" ? daycareBoardKey(payload.scheduleId)
            : event.dataTransfer.getData("text/plain");
          if (canDropDaycare && draggedDaycareKey && daycareKey === draggedDaycareKey) {
            onDropSharedGroup(draggedDaycareKey, room.id);
          }
          return;
        }
        const sharedRoomGroupId =
          (payload?.kind === "shared_group" ? payload.sharedRoomGroupId : "") ||
          event.dataTransfer.getData("application/x-hotel-shared-group-id") ||
          draggedSharedGroupId;
        const stayId =
          (payload?.kind === "stay" ? payload.stayId : "") ||
          event.dataTransfer.getData("application/x-hotel-stay-id") ||
          event.dataTransfer.getData("text/plain") ||
          draggedStayId;
        if (sharedRoomGroupId && acceptsDraggedSharedGroup) {
          onDropSharedGroup(sharedRoomGroupId, room.id);
        } else if (stayId && acceptsDraggedStay) {
          onDropStay(stayId, room.id, requiresRoomTypeChange);
        }
      }}
      onPointerEnter={() => {
        if (acceptsDraggedStay) onTargetHover(room.id);
      }}
      onPointerLeave={() => {
        if (hoveredRoomId === room.id) onTargetHover(null);
      }}
      onPointerUp={() => onPointerDrop(room.id)}
      className={cn(
        roomStageClass(roomStage),
        Boolean(daycareReservation) && !mobile && "border-cyan-200 bg-cyan-50/55",
        acceptsDraggedStay &&
          (requiresRoomTypeChange
            ? "border-dashed border-amber-500/70 bg-amber-50/60"
            : "border-dashed border-primary/55 bg-primary-subtle/20"),
        isHoveredDropTarget &&
          (requiresRoomTypeChange
            ? "z-10 scale-[1.015] border-2 border-solid border-amber-600 bg-amber-50 shadow-[0_14px_30px_rgb(180_83_9_/_0.22)]"
            : "z-10 scale-[1.015] border-2 border-solid border-primary bg-primary-subtle shadow-[0_14px_30px_rgb(39_76_119_/_0.22),inset_0_0_0_1px_rgb(39_76_119_/_0.22)]"),
        Boolean(draggedStay || draggedSharedGroup || draggedDaycareKey) && !acceptsDraggedStay && "opacity-55",
        recommended &&
          acceptsDraggedStay &&
          !isHoveredDropTarget &&
          "border-emerald-400/75 bg-emerald-50/35 ring-2 ring-emerald-300/45 ring-offset-1",
        settling &&
          "hotel-room-drop-settle border-primary/70 bg-primary-subtle/70 shadow-[0_14px_28px_rgb(39_76_119_/_0.18)]",
      )}
    >
      <div className="mb-1 flex min-w-0 items-center justify-between gap-1.5 px-0.5">
        <b className="whitespace-nowrap text-sm font-extrabold text-text-primary">
          {room.name}
        </b>
        {recommended && acceptsDraggedStay ? (
          <span className={cn("group/reason relative flex items-center gap-1 rounded-full bg-emerald-100/70 px-1.5 py-0.5 font-extrabold text-emerald-800", mobile ? "text-xs" : "text-[10px]")}>
            <Sparkles size={10} /> 추천
            <span
              role="tooltip"
              className="pointer-events-none absolute right-0 top-full z-30 mt-1 w-max max-w-44 translate-y-1 rounded-lg bg-slate-900 px-2 py-1.5 text-[10px] font-semibold leading-4 text-white opacity-0 shadow-lg transition duration-200 ease-out group-hover/reason:translate-y-0 group-hover/reason:opacity-100"
            >
              같은 유형에서 가장 가까운 빈 호실
            </span>
          </span>
        ) : null}
      </div>

      {showDaycareDropButton && canDropDaycare && draggedDaycareKey ? <button
        type="button"
        className="mb-1 w-full rounded-lg border border-primary/55 bg-white px-2 py-1.5 text-xs font-bold text-primary"
        aria-label={`${room.name}에 데이케어 배정`}
        onPointerDown={event=>event.stopPropagation()}
        onPointerUp={event=>event.stopPropagation()}
        onClick={()=>onDropSharedGroup(draggedDaycareKey, room.id)}
      >이 객실에 배정</button> : null}
      {daycareReservation ? (
        <button
          type="button"
          className={cn("w-full rounded-lg border border-cyan-200 bg-white text-left shadow-sm", mobile ? "px-3 py-2.5" : "px-2.5 py-2")}
          aria-label={`${daycareDogNames(daycareReservation)} 데이케어`}
        >
          <span className={cn("block font-extrabold text-cyan-950", daycareReservation.dogs?.length === 2 ? "break-all" : "truncate", mobile ? "text-sm leading-5" : "text-xs")}>{daycareDogNames(daycareReservation)}</span>
          <span className={cn("mt-1 block font-bold text-cyan-700", mobile ? "text-xs leading-5" : "text-[10px]")}>데이케어{daycareReservation.dogs?.length === 2 ? " · 2마리" : ""} · {daycareOperationalStatus(daycareReservation)?.label ?? '입퇴실 확인 필요'}</span>
          <span className={cn("mt-0.5 block text-cyan-800", mobile ? "text-xs leading-5" : "text-[10px]")}>퇴실 {new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(daycareReservation.endsAt))}</span>
        </button>
      ) : sharedOccupancy ? (
        <SharedRoomCard
          occupancy={sharedOccupancy}
          staysById={staysById}
          selectedDate={selectedDate}
          onOpen={() => onOpenSharedOccupancy(sharedOccupancy.id)}
          mobile={mobile}
          draggable={
            !mobile &&
            !processing &&
            Boolean(sharedHotelOccupancyRoomUnassignMode(sharedOccupancy, staysById)) &&
            (sharedHotelOccupancyRoomUnassignMode(sharedOccupancy, staysById) === "pre_check_in" || allowCheckInReversal)
          }
          dragging={draggedSharedOccupancyId === sharedOccupancy.id}
          onDragStart={onSharedOccupancyDragStart}
        />
      ) : stays.length ? (
        <div className="space-y-2">
          {stays.map((stay) => (
            <DraggableStayCard
              key={stay.id}
              stay={stay}
              selectedDate={selectedDate}
              disabled={processing}
              dragging={draggedStayId === stay.id}
              returning={returningStayId === stay.id}
              settling={settlingStayId === stay.id}
              variant="room"
              mobile={mobile}
              onOpen={() => onOpenStay(stay.id)}
              onSelectForDrop={onSelectForDrop}
              onDragStart={onDragStart}
              onPointerStart={onPointerStart}
            />
          ))}
        </div>
      ) : (
        <div className={cn("flex min-h-8 items-center justify-center px-2 text-center font-medium text-slate-400/70", mobile ? "text-xs" : "text-[9px]")}>
          {plannedArrivals.length ? "현재 점유 없음" : "빈 호실"}
        </div>
      )}

      {plannedArrivals.map(stay => <button key={stay.id} type="button"
        data-testid={`hotel-room-planned-${stay.id}`}
        className="mt-2 block min-h-11 w-full min-w-0 rounded-lg border border-dashed border-indigo-300 bg-indigo-50 px-2 py-2 text-left"
        onPointerDown={event => event.stopPropagation()} onPointerUp={event => event.stopPropagation()}
        onClick={() => onOpenStay(stay.id)}>
        <b className="block break-words text-sm text-indigo-950">{stay.dogName}</b>
        <span className="block text-xs text-indigo-800">{hotelAssignedArrivalLabel(stay)}</span>
      </button>)}

      <div
        aria-hidden={!isHoveredDropTarget}
        className={cn(
          "pointer-events-none absolute inset-1.5 flex items-center justify-center rounded-xl border-2 border-dashed border-primary bg-white/95 text-sm font-extrabold text-primary shadow-lg transition-[opacity,transform] duration-200 ease-out",
          isHoveredDropTarget
            ? "scale-100 opacity-100"
            : "scale-95 opacity-0",
        )}
      >
        {draggedSharedGroup
          ? "함께 투숙 배정"
          : requiresRoomTypeChange ? "유형 변경 후 배정" : "여기에 배정"}
      </div>
    </RoomBoardCellFrame>
  );
}

export function HotelRoomBoard({
  attention, mobileTimeline, attentionCount = 0,
  completedSharedStays = [], completedSharedError, historicalBoard, historicalBoardError,
  dateMode: explicitDateMode,
  eventRoomProjections,
  snapshot,
  sharedOccupancies = [],
  unassignedSharedGroups = [],
  unassignedSharedGroupsError = "",
  unassignedSharedGroupsLoading = false,
  sharedMemberStays = [],
  daycareReservations = [],
  selectedDate,
  selectedDateIsToday,
  processing: operationProcessing,
  processingStayId = null,
  allowCrossTypeChange,
  onOpenStay,
  onOpenSharedOccupancy = () => undefined,
  onDropStay: requestOnDropStay,
  onDropSharedGroup: requestOnDropSharedGroup = () => undefined,
  onDropDaycare,
  onCheckInDaycare,
  onRetryUnassignedSharedGroups = () => undefined,
  onCancelSharedGroup: requestOnCancelSharedGroup = () => undefined,
  onUnassignStay: requestOnUnassignStay,
  onUnassignSharedOccupancy: requestOnUnassignSharedOccupancy = () => undefined,
  allowCheckInReversal = false,
}: {
  attention?: ReactNode; mobileTimeline?: ReactNode; attentionCount?: number;
  completedSharedStays?: readonly CompletedSharedStay[]; completedSharedError?: string; historicalBoard?: HistoricalBoard; historicalBoardError?: string;
  eventRoomProjections?: HotelEventRoomProjections;
  dateMode?: HotelRoomBoardDateMode;
  snapshot: HotelOperationsSnapshot;
  sharedOccupancies?: readonly SharedHotelOccupancy[];
  unassignedSharedGroups?: readonly UnassignedSharedRoomGroup[];
  unassignedSharedGroupsError?: string;
  unassignedSharedGroupsLoading?: boolean;
  sharedMemberStays?: readonly HotelStay[];
  daycareReservations?: readonly DaycareReservation[];
  selectedDate: string;
  selectedDateIsToday: boolean;
  processing: boolean;
  processingStayId?: string | null;
  allowCrossTypeChange: boolean;
  onOpenStay: (stayId: string) => void;
  onOpenSharedOccupancy?: (occupancyId: string) => void;
  onDropStay: (
    stayId: string,
    roomId: string,
    requiresRoomTypeChange: boolean,
  ) => void;
  onDropSharedGroup?: (sharedRoomGroupId: string, roomId: string) => void;
  onCheckInDaycare?: (scheduleId: string) => void;
  onDropDaycare?: (reservation: DaycareReservation, roomId: string) => void;
  onRetryUnassignedSharedGroups?: () => void;
  onCancelSharedGroup?: (sharedRoomGroupId: string) => void;
  onUnassignStay: (stayId: string) => void;
  onUnassignSharedOccupancy?: (occupancyId: string, expectedVersion: number) => void;
  allowCheckInReversal?: boolean;
}) {
  const dateMode = explicitDateMode ?? (selectedDateIsToday ? "TODAY" : hotelRoomBoardDateMode(selectedDate));
  const readOnly = dateMode === "PAST";
  const processing = operationProcessing || readOnly;
  const onDropStay = (...args: Parameters<typeof requestOnDropStay>) => { if (!readOnly) requestOnDropStay(...args); };
  const onDropSharedGroup = (...args: Parameters<typeof requestOnDropSharedGroup>) => { if (!readOnly) requestOnDropSharedGroup(...args); };
  const onCancelSharedGroup = (...args: Parameters<typeof requestOnCancelSharedGroup>) => { if (!readOnly) requestOnCancelSharedGroup(...args); };
  const onUnassignStay = (...args: Parameters<typeof requestOnUnassignStay>) => { if (!readOnly) requestOnUnassignStay(...args); };
  const onUnassignSharedOccupancy = (...args: Parameters<typeof requestOnUnassignSharedOccupancy>) => { if (!readOnly) requestOnUnassignSharedOccupancy(...args); };
  const [draggedStayId, setDraggedStayId] = useState<string | null>(null);
  const [draggedSharedGroupId, setDraggedSharedGroupId] = useState<string | null>(null);
  const [draggedSharedOccupancyId, setDraggedSharedOccupancyId] = useState<string | null>(null);
  const [hoveredRoomId, setHoveredRoomId] = useState<string | null>(null);
  const [settlingRoomId, setSettlingRoomId] = useState<string | null>(null);
  const [settlingStayId, setSettlingStayId] = useState<string | null>(null);
  const [returningStayId, setReturningStayId] = useState<string | null>(null);
  const [arrivalDropOver, setArrivalDropOver] = useState(false);
  const [showFutureUnassigned, setShowFutureUnassigned] = useState(true);
  const [showCompletedCheckouts, setShowCompletedCheckouts] = useState(false);
  const supportId = useId();
  const supportRef = useRef<HTMLElement>(null);
  const unassignedRef = useRef<HTMLDivElement>(null);
  const arrivalRef = useRef<HTMLElement>(null);
  const futureRef = useRef<HTMLElement>(null);
  const completedRef = useRef<HTMLElement>(null);
  const historyRef = useRef<HTMLDivElement>(null);
  const revealSupport = (target: HTMLElement | null) => {
    if (!target) return;
    target.querySelector('details')?.setAttribute('open', '');
    target.scrollIntoView({block: 'start', behavior: 'instant'});
    target.focus({preventScroll: true});
  };

  const [roomDetailId, setRoomDetailId] = useState<string | null>(null);
  useEffect(() => setRoomDetailId(null), [selectedDate]);
  const [mobileFilter, setMobileFilter] = useState<MobileRoomFilter>("all");
  const [mobileAccordionState, setMobileAccordionState] = useState<
    Partial<Record<"DELUXE" | "STANDARD", boolean>>
  >({});
  const mobileProjection = useMobileRoomBoardProjection();
  const [clock, setClock] = useState(() => new Date().toISOString());
  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date().toISOString()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const boardInstant = selectedDateIsToday ? clock : undefined;
  const draggedStayIdRef = useRef<string | null>(null);
  const draggedSharedGroupIdRef = useRef<string | null>(null);
  const draggedSharedOccupancyRef = useRef<{
    occupancyId: string;
    expectedVersion: number;
  } | null>(null);
  const dragModeRef = useRef<"pointer" | "selected" | null>(null);
  const dropCommittedRef = useRef(false);
  const previousRoomByStayRef = useRef<Map<string, string | null> | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const returnTimerRef = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current);
      if (returnTimerRef.current) window.clearTimeout(returnTimerRef.current);
    },
    [],
  );
  useEffect(() => {
    setShowFutureUnassigned(true);
    setShowCompletedCheckouts(false);
    setMobileFilter("all");
    setMobileAccordionState({});
  }, [selectedDate]);
  const stays = snapshot.stays;
  const staysById = useMemo(
    () => new Map([...snapshot.unassignedFuture, ...sharedMemberStays, ...snapshot.stays].map((stay) => [stay.id, stay])),
    [sharedMemberStays, snapshot.stays, snapshot.unassignedFuture],
  );
  const sharedMemberStayIds = useMemo(
    () => new Set([
      ...sharedOccupancies.flatMap((occupancy) => occupancy.members.map((member) => member.hotelStayId)),
      ...unassignedSharedGroups.flatMap((group) => group.dogMembers.map((member) => member.hotelStayId)),
    ]),
    [sharedOccupancies, unassignedSharedGroups],
  );
  const boardStays = useMemo(() => {
    const byId = new Map<string, HotelStay>();
    [...stays, ...snapshot.unassignedFuture].forEach((stay) =>
      !sharedMemberStayIds.has(stay.id) && byId.set(stay.id, stay),
    );
    return [...byId.values()];
  }, [sharedMemberStayIds, snapshot.unassignedFuture, stays]);
  const unassigned = useMemo(
    () => hotelRoomBoardUnassigned(boardStays, boardInstant),
    [boardInstant, boardStays],
  );
  const unassignedGroups = useMemo(
    () => hotelRoomBoardUnassignedGroups(boardStays, selectedDate, boardInstant),
    [boardInstant, boardStays, selectedDate],
  );
  const futureUnassigned = hotelFutureUnassignedPresentation(boardStays, unassignedSharedGroups, selectedDate);
  const futureSingles = [...futureUnassigned.stays].sort(compareUnassignedStay);
  const futureCount = futureSingles.length + futureUnassigned.groups.length;
  const classifiedUnassigned = hotelUnassignedClassificationPresentation(snapshot, selectedDate);
  const currentSharedGroups = [...new Map(unassignedSharedGroups.map(group => [group.sharedRoomGroupId, group])).values()]
    .filter(group => !futureUnassigned.groupIds.has(group.sharedRoomGroupId));
  const allKnownStays = useMemo(() => {
    const byId = new Map<string, HotelStay>();
    [...snapshot.stays, ...snapshot.unassignedFuture, ...sharedMemberStays]
      .forEach((stay) => byId.set(stay.id, stay));
    return [...byId.values()];
  }, [sharedMemberStays, snapshot.stays, snapshot.unassignedFuture]);
  const completedCheckouts = useMemo(
    () => [...new Map([...hotelRoomBoardCompletedCheckouts(allKnownStays, selectedDate), ...completedSharedStays].map(stay => [stay.id, stay])).values()],
    [allKnownStays, selectedDate, completedSharedStays],
  );
  const draggedStay =
    boardStays.find((stay) => stay.id === draggedStayId) ?? null;
  const preassignKey = draggedStay && !draggedStay.checkedInAt && !activeHotelAllocation(draggedStay)
    ? `${draggedStay.id}:${draggedStay.version}:${selectedDate}` : null;
  const prefetchStays = classifiedUnassigned.groups.ARRIVAL
    .filter(item => item.kind === "single")
    .map(item => staysById.get(item.canonicalId))
    .filter((stay): stay is HotelStay => Boolean(stay && !stay.checkedInAt && !activeHotelAllocation(stay) && !sharedMemberStayIds.has(stay.id)));
  const eligibilityCache = useHotelPreassignEligibility(snapshot, selectedDate, !readOnly,
    [...prefetchStays, ...(preassignKey && draggedStay ? [draggedStay] : [])]);
  const preassignEntry = preassignKey && draggedStay ? eligibilityCache.get(draggedStay.id, draggedStay.version) : undefined;
  const preassignEligibility = preassignEntry?.data ?? null;
  const draggedSharedGroup =
    unassignedSharedGroups.find((group) => group.sharedRoomGroupId === draggedSharedGroupId) ?? null;
  const unassignedDaycare = !readOnly && onDropDaycare
    ? daycareReservations.filter(reservation => daycareNeedsBoardAssignment(reservation, selectedDate))
    : [];
  const assignedDaycareArrivals = !readOnly && selectedDateIsToday && onCheckInDaycare
    ? daycareReservations.filter(reservation => reservation.roomAllocation && daycareIsBoardArrival(reservation, selectedDate))
    : [];
  const draggedDaycare = unassignedDaycare.find(reservation => daycareBoardKey(reservation.operationScheduleId) === draggedSharedGroupId);
  const groupAssignmentActive = Boolean(draggedSharedGroup || draggedDaycare);
  const canAssignDaycare = (reservation: DaycareReservation, room: HotelRoomSnapshot) =>
    daycareCanDropOnRoom(reservation, room, boardStays, sharedOccupancies, daycareReservations, boardInstant);
  const draggedSharedOccupancy =
    sharedOccupancies.find((occupancy) => occupancy.id === draggedSharedOccupancyId) ?? null;
  // Upper destination is only for a selected-date Single arrival, never a reversal.
  const upperArrivalEligible = Boolean(!readOnly && !processing && draggedStay
    && processingStayId !== draggedStay.id && !draggedStay.archivedAt
    && !sharedMemberStayIds.has(draggedStay.id)
    && hotelStayRoomUnassignMode(draggedStay) === "pre_check_in"
    && hotelStayScheduleDate(draggedStay, "check_in") === selectedDate);
  const lowerUnassignActive = Boolean(!readOnly && !processing && !upperArrivalEligible && (
    (draggedStay && canDropHotelStayToUnassigned(draggedStay)
      && (hotelStayRoomUnassignMode(draggedStay) === "pre_check_in" || allowCheckInReversal))
    || (draggedSharedOccupancy && sharedHotelOccupancyRoomUnassignMode(draggedSharedOccupancy, staysById)
      && (sharedHotelOccupancyRoomUnassignMode(draggedSharedOccupancy, staysById) === "pre_check_in" || allowCheckInReversal))
  ));
  const roomStays = useMemo(() => {
    const entries = new Map<string, HotelStay[]>();
    stays.forEach((stay) => {
      if (sharedMemberStayIds.has(stay.id)) return;
      if (!hotelRoomBoardOccupiesRoom(stay, boardInstant)) return;
      const roomId = stayRoomId(stay, boardInstant);
      if (!roomId) return;
      entries.set(roomId, [...(entries.get(roomId) ?? []), stay]);
    });
    // A future/preassigned arrival must not cover the guest still physically inside.
    if (selectedDateIsToday) entries.forEach((items, roomId) => {
      const physical = items.filter(stay => hotelStayHasPhysicalHold(stay, boardInstant));
      if (physical.length) entries.set(roomId, physical);
    });
    return entries;
  }, [boardInstant, selectedDateIsToday, sharedMemberStayIds, stays]);
  const sharedByRoom = useMemo(
    () => new Map(sharedOccupancies.filter((occupancy) => occupancy.status === "active"
      && (!boardInstant || (new Date(occupancy.occupiedFrom).getTime() <= new Date(boardInstant).getTime()
        && new Date(occupancy.occupiedUntil).getTime() > new Date(boardInstant).getTime())
        || occupancy.members.some(member => member.status === "active"
          && Boolean(staysById.get(member.hotelStayId) && hotelStayHasPhysicalHold(staysById.get(member.hotelStayId)!, boardInstant))))
      && (!selectedDateIsToday || !roomStays.get(occupancy.roomId)?.some(stay => hotelStayHasPhysicalHold(stay, boardInstant))))
      .map((occupancy) => [occupancy.roomId, occupancy])),
    [boardInstant, roomStays, selectedDateIsToday, sharedOccupancies, staysById],
  );
  const daycareByRoom = useMemo(
    () => new Map(daycareReservations
      .filter((reservation) => reservation.roomAllocation && reservation.lifecycleStatus !== "completed" && reservation.lifecycleStatus !== "cancelled"
        && (!selectedDateIsToday || reservation.lifecycleStatus === "checked_in"
          || (!roomStays.get(reservation.roomAllocation.roomId)?.some(stay => hotelStayHasPhysicalHold(stay, boardInstant))
            && !sharedByRoom.get(reservation.roomAllocation.roomId)?.members.some(member => {
              const stay = staysById.get(member.hotelStayId);
              return member.status === "active" && Boolean(stay && hotelStayHasPhysicalHold(stay, boardInstant));
            }))))
      .map((reservation) => [reservation.roomAllocation!.roomId, reservation])),
    [boardInstant, daycareReservations, roomStays, selectedDateIsToday, sharedByRoom, staysById],
  );
  // Presentation only: never feed pending arrivals into physical occupancy or drop eligibility.
  const assignedArrivals = useMemo(() => selectedDateIsToday
    ? hotelAssignedArrivals(allKnownStays, sharedOccupancies, selectedDate)
    : new Map<string, HotelStay[]>(), [allKnownStays, sharedOccupancies, selectedDate, selectedDateIsToday]);
  const additionalArrivals = (roomId: string) => {
    const visibleIds = new Set(daycareByRoom.has(roomId) ? [] : sharedByRoom.has(roomId)
      ? sharedByRoom.get(roomId)!.members.filter(member => member.status === 'active').map(member => member.hotelStayId)
      : (roomStays.get(roomId) ?? []).map(stay => stay.id));
    return (assignedArrivals.get(roomId) ?? []).filter(stay => !visibleIds.has(stay.id));
  };
  const activeRooms = useMemo(
    () =>
      snapshot.rooms
        .filter((room) => room.isActive)
        .sort(
          (left, right) =>
            left.sortOrder - right.sortOrder ||
            left.name.localeCompare(right.name),
        ),
    [snapshot.rooms],
  );
  const occupiedRoomIds = useMemo(
    () => new Set([...roomStays.keys(), ...sharedByRoom.keys(), ...daycareByRoom.keys()]),
    [daycareByRoom, roomStays, sharedByRoom],
  );
  const boardSummary = useMemo(() => {
    const phases = boardStays.map((stay) => hotelStayDayPhase(stay, selectedDate));
    return {
      empty: Math.max(activeRooms.length - occupiedRoomIds.size, 0),
      unassigned: unassigned.length + unassignedSharedGroups.length,
      checkIn: phases.filter(
        (phase) => phase === "입실" || phase === "입실·퇴실",
      ).length + unassignedDaycare.length + assignedDaycareArrivals.length,
      inHouse: phases.filter((phase) => phase === "이용중").length + sharedOccupancies.reduce((count, occupancy) => count + occupancy.members.filter((member) => member.status === "active").length, 0),
      checkOut: phases.filter(
        (phase) => phase === "퇴실" || phase === "입실·퇴실",
      ).length,
    };
  }, [activeRooms.length, boardStays, occupiedRoomIds.size, selectedDate, sharedOccupancies, unassigned.length, unassignedSharedGroups.length, unassignedDaycare.length, assignedDaycareArrivals.length]);
  useEffect(() => {
    const current = new Map(
      stays.map((stay) => [stay.id, stayRoomId(stay, boardInstant)] as const),
    );
    const previous = previousRoomByStayRef.current;
    previousRoomByStayRef.current = current;
    if (!previous) return;
    const moved = [...current.entries()].find(
      ([stayId, roomId]) => roomId && previous.get(stayId) !== roomId,
    );
    if (!moved?.[1]) return;
    setSettlingStayId(moved[0]);
    setSettlingRoomId(moved[1]);
    if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current);
    settleTimerRef.current = window.setTimeout(
      () => {
        setSettlingRoomId(null);
        setSettlingStayId(null);
      },
      240,
    );
  }, [boardInstant, stays]);
  const recommendedRoomId = useMemo(
    () =>
      preassignKey ? preassignEligibility?.rooms.find(r => r.recommended && r.eligible)?.roomId ?? null : draggedStay
        ? (hotelRoomBoardRecommendedRoom(
            draggedStay,
            activeRooms,
            occupiedRoomIds,
          )?.id ?? null)
        : null,
    [activeRooms, draggedStay, occupiedRoomIds, preassignKey, preassignEligibility],
  );
  const beginPointerDrag = (stayId: string) => {
    dropCommittedRef.current = false;
    dragModeRef.current = "pointer";
    draggedStayIdRef.current = stayId;
    draggedSharedGroupIdRef.current = null;
    draggedSharedOccupancyRef.current = null;
    setDraggedStayId(stayId);
    setDraggedSharedGroupId(null);
    setDraggedSharedOccupancyId(null);
  };
  const selectForDrop = (stayId: string) => {
    if (
      dragModeRef.current === "selected" &&
      draggedStayIdRef.current === stayId
    ) {
      dragModeRef.current = null;
      draggedStayIdRef.current = null;
      setDraggedStayId(null);
      return;
    }
    dropCommittedRef.current = false;
    dragModeRef.current = "selected";
    draggedStayIdRef.current = stayId;
    draggedSharedGroupIdRef.current = null;
    draggedSharedOccupancyRef.current = null;
    setDraggedStayId(stayId);
    setDraggedSharedGroupId(null);
    setDraggedSharedOccupancyId(null);
  };
  const beginNativeDrag = (
    event: DragEvent<HTMLDivElement>,
    stayId: string,
  ) => {
    beginPointerDrag(stayId);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData(
      "application/x-hotel-room-board-drag",
      serializeHotelRoomBoardDragPayload({ kind: "stay", stayId }),
    );
    event.dataTransfer.setData("application/x-hotel-stay-id", stayId);
    event.dataTransfer.setData("text/plain", stayId);
    const preview = event.currentTarget.cloneNode(true) as HTMLElement;
    preview.style.position = "fixed";
    preview.style.left = "-1000px";
    preview.style.top = "-1000px";
    const bounds = event.currentTarget.getBoundingClientRect();
    const previewScale = 1.04;
    preview.style.width = `${Math.min(bounds.width, 240)}px`;
    preview.style.opacity = "0.92";
    preview.style.transform = `rotate(1.25deg) scale(${previewScale})`;
    preview.style.transformOrigin = "top left";
    preview.style.boxShadow = "0 28px 58px rgb(15 23 42 / 0.34)";
    preview.style.borderRadius = "12px";
    preview.style.pointerEvents = "none";
    document.body.appendChild(preview);
    const offsetX = Math.max(
      12,
      Math.min((event.clientX - bounds.left) * previewScale, bounds.width - 12),
    );
    const offsetY = Math.max(
      10,
      Math.min((event.clientY - bounds.top) * previewScale, bounds.height - 10),
    );
    event.dataTransfer.setDragImage(preview, offsetX, offsetY);
    requestAnimationFrame(() => preview.remove());
  };
  const beginSharedGroupPointerDrag = (sharedRoomGroupId: string) => {
    dropCommittedRef.current = false;
    dragModeRef.current = "pointer";
    draggedStayIdRef.current = null;
    draggedSharedGroupIdRef.current = sharedRoomGroupId;
    draggedSharedOccupancyRef.current = null;
    setDraggedStayId(null);
    setDraggedSharedGroupId(sharedRoomGroupId);
    setDraggedSharedOccupancyId(null);
  };
  const selectSharedGroupForDrop = (sharedRoomGroupId: string) => {
    if (
      dragModeRef.current === "selected" &&
      draggedSharedGroupIdRef.current === sharedRoomGroupId
    ) {
      dragModeRef.current = null;
      draggedSharedGroupIdRef.current = null;
      setDraggedSharedGroupId(null);
      return;
    }
    dropCommittedRef.current = false;
    dragModeRef.current = "selected";
    draggedStayIdRef.current = null;
    draggedSharedGroupIdRef.current = sharedRoomGroupId;
    draggedSharedOccupancyRef.current = null;
    setDraggedStayId(null);
    setDraggedSharedGroupId(sharedRoomGroupId);
    setDraggedSharedOccupancyId(null);
  };
  const beginSharedGroupNativeDrag = (
    event: DragEvent<HTMLDivElement>,
    sharedRoomGroupId: string,
  ) => {
    beginSharedGroupPointerDrag(sharedRoomGroupId);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData(
      "application/x-hotel-room-board-drag",
      serializeHotelRoomBoardDragPayload(sharedRoomGroupId.startsWith("daycare:")
        ? { kind: "daycare", scheduleId: sharedRoomGroupId.slice("daycare:".length) }
        : { kind: "shared_group", sharedRoomGroupId }),
    );
    if (!sharedRoomGroupId.startsWith("daycare:")) {
      event.dataTransfer.setData("application/x-hotel-shared-group-id", sharedRoomGroupId);
    }
    event.dataTransfer.setData("text/plain", sharedRoomGroupId);
  };
  const beginSharedOccupancyNativeDrag = (
    event: DragEvent<HTMLDivElement>,
    occupancy: SharedHotelOccupancy,
  ) => {
    if (
      processing ||
      !sharedHotelOccupancyRoomUnassignMode(occupancy, staysById)
      || (sharedHotelOccupancyRoomUnassignMode(occupancy, staysById) === "reverse_check_in_and_unassign" && !allowCheckInReversal)
    ) {
      event.preventDefault();
      return;
    }
    dropCommittedRef.current = false;
    dragModeRef.current = "pointer";
    draggedStayIdRef.current = null;
    draggedSharedGroupIdRef.current = null;
    draggedSharedOccupancyRef.current = {
      occupancyId: occupancy.id,
      expectedVersion: occupancy.version,
    };
    setDraggedStayId(null);
    setDraggedSharedGroupId(null);
    setDraggedSharedOccupancyId(occupancy.id);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData(
      "application/x-hotel-room-board-drag",
      serializeHotelRoomBoardDragPayload({
        kind: "shared_occupancy",
        occupancyId: occupancy.id,
        expectedVersion: occupancy.version,
      }),
    );
    event.dataTransfer.setData("application/x-hotel-shared-occupancy-id", occupancy.id);
  };
  const commitDrop = (stayId: string, roomId: string) => {
    if (dropCommittedRef.current) return;
    dropCommittedRef.current = true;
    const stay = boardStays.find((item) => item.id === stayId);
    const room = activeRooms.find((item) => item.id === roomId);
    if (!stay || !room) return;
    const targetState = !stay.checkedInAt && !activeHotelAllocation(stay)
      ? (preassignEligibility?.stayId === stay.id && preassignEligibility.rooms.some(r => r.roomId === room.id && r.eligible) ? "same_type" : "blocked")
      : hotelRoomBoardRoomTarget(
      stay,
      room,
      (roomStays.get(room.id) ?? []).length > 0,
    );
    if (targetState === "blocked") return;
    onDropStay(stayId, roomId, targetState === "change_type");
  };
  const commitSharedGroupDrop = (sharedRoomGroupId: string, roomId: string) => {
    if (dropCommittedRef.current || processing) return;
    const daycare = unassignedDaycare.find(item => daycareBoardKey(item.operationScheduleId) === sharedRoomGroupId);
    if (daycare) {
      const room = activeRooms.find(item => item.id === roomId);
      if (draggedSharedGroupIdRef.current !== sharedRoomGroupId || !room || !canAssignDaycare(daycare, room)) return;
      dropCommittedRef.current = true;
      onDropDaycare?.(daycare, roomId);
      endDrag();
      return;
    }
    const group = unassignedSharedGroups.find((item) => item.sharedRoomGroupId === sharedRoomGroupId);
    const room = activeRooms.find((item) => item.id === roomId);
    if (!group || !room || !hotelRoomBoardSharedGroupCanDrop(group, room, occupiedRoomIds.has(room.id))) return;
    dropCommittedRef.current = true;
    onDropSharedGroup(sharedRoomGroupId, roomId);
  };
  const commitPointerDrop = (roomId: string) => {
    const sharedRoomGroupId = draggedSharedGroupIdRef.current;
    if (sharedRoomGroupId?.startsWith("daycare:")) {
      commitSharedGroupDrop(sharedRoomGroupId, roomId);
      return;
    }
    const sharedGroup = unassignedSharedGroups.find((item) => item.sharedRoomGroupId === sharedRoomGroupId);
    const sharedRoom = activeRooms.find((item) => item.id === roomId);
    if (sharedRoomGroupId && sharedGroup && sharedRoom) {
      if (!processing && hotelRoomBoardSharedGroupCanDrop(sharedGroup, sharedRoom, occupiedRoomIds.has(roomId))) {
        commitSharedGroupDrop(sharedRoomGroupId, roomId);
      }
      return;
    }
    const stayId = draggedStayIdRef.current;
    const stay = boardStays.find((item) => item.id === stayId);
    const room = activeRooms.find((item) => item.id === roomId);
    if (
      !stayId ||
      !stay ||
      !room ||
      processing ||
      (!stay.checkedInAt && !activeHotelAllocation(stay)
        ? !(preassignEligibility?.stayId === stay.id && preassignEligibility.rooms.some(r => r.roomId === room.id && r.eligible))
        : hotelRoomBoardRoomTarget(
          stay,
          room,
          (roomStays.get(room.id) ?? []).length > 0,
        ) === "blocked")
    ) {
      return;
    }
    commitDrop(stayId, roomId);
  };
  const commitUnassignDrop = (event?: DragEvent<HTMLDivElement>) => {
    const payload = event
      ? parseHotelRoomBoardDragPayload(
          event.dataTransfer.getData("application/x-hotel-room-board-drag"),
        )
      : null;
    const sharedAttempt = payload?.kind === "shared_occupancy"
      ? {
          occupancyId: payload.occupancyId,
          expectedVersion: payload.expectedVersion,
        }
      : draggedSharedOccupancyRef.current;
    if (sharedAttempt) {
      const occupancy = sharedOccupancies.find(
        (item) => item.id === sharedAttempt.occupancyId,
      );
      if (
        !occupancy ||
        processing ||
        occupancy.version !== sharedAttempt.expectedVersion ||
        !sharedHotelOccupancyRoomUnassignMode(occupancy, staysById) ||
        (sharedHotelOccupancyRoomUnassignMode(occupancy, staysById) === "reverse_check_in_and_unassign" && !allowCheckInReversal) ||
        dropCommittedRef.current
      ) {
        return;
      }
      dropCommittedRef.current = true;
      onUnassignSharedOccupancy(occupancy.id, occupancy.version);
      return;
    }
    const stayId = draggedStayIdRef.current;
    const stay = boardStays.find((item) => item.id === stayId);
    if (
      !stayId ||
      !stay ||
      processing ||
      processingStayId === stayId ||
      !canDropHotelStayToUnassigned(stay) ||
      (hotelStayRoomUnassignMode(stay) === "reverse_check_in_and_unassign" && !allowCheckInReversal) ||
      dropCommittedRef.current
    ) {
      return;
    }
    dropCommittedRef.current = true;
    onUnassignStay(stayId);
  };
  const commitArrivalUnassign = (event?: DragEvent<HTMLElement>) => {
    if (!upperArrivalEligible) return;
    if (event) {
      const payload = parseHotelRoomBoardDragPayload(event.dataTransfer.getData("application/x-hotel-room-board-drag"));
      if (!payload || payload.kind !== "stay" || payload.stayId !== draggedStayIdRef.current) return;
    }
    commitUnassignDrop();
  };
  const endDrag = () => {
    setArrivalDropOver(false);
    if (dragModeRef.current === "selected" && !dropCommittedRef.current) return;
    const returningId = !dropCommittedRef.current
      ? draggedStayIdRef.current
      : null;
    dragModeRef.current = null;
    draggedStayIdRef.current = null;
    draggedSharedGroupIdRef.current = null;
    draggedSharedOccupancyRef.current = null;
    setDraggedStayId(null);
    setDraggedSharedGroupId(null);
    setDraggedSharedOccupancyId(null);
    setHoveredRoomId(null);
    if (returningId) {
      setReturningStayId(returningId);
      if (returnTimerRef.current) window.clearTimeout(returnTimerRef.current);
      returnTimerRef.current = window.setTimeout(
        () => setReturningStayId(null),
        260,
      );
    }
  };
  const renderUnassignedCards = (items: HotelStay[], arrival = false) => (
    <div className={cn(
      mobileProjection
        ? "grid grid-cols-1 gap-2"
        : "flex gap-3 overflow-x-auto overscroll-x-contain pb-1.5",
    )}>
      {items.map((stay) => {
        const roomTypeReady = Boolean(stay.capacityReservation?.roomTypeId);
        return (
          <div
            key={stay.id}
            className={cn(!mobileProjection && !arrival && "min-w-[240px] max-w-[280px] flex-[0_0_260px]")}
          >
            <DraggableStayCard
              stay={stay}
              selectedDate={selectedDate}
              disabled={
                processing ||
                processingStayId === stay.id ||
                !roomTypeReady
              }
              dragging={draggedStayId === stay.id}
              returning={returningStayId === stay.id}
              settling={settlingStayId === stay.id}
              variant={arrival ? "arrival" : "waiting"}
              mobile={mobileProjection}
              onOpen={() => onOpenStay(stay.id)}
              onSelectForDrop={selectForDrop}
              onDragStart={beginNativeDrag}
              onPointerStart={beginPointerDrag}
            />
            {!readOnly && arrival && !stay.checkedInAt && !activeHotelAllocation(stay) && eligibilityCache.get(stay.id, stay.version)?.status !== "ready" ? (
              <p role="status" className="mt-1 px-1 text-xs text-text-secondary">
                {eligibilityCache.get(stay.id, stay.version)?.status === "error" ? <>객실 확인 실패 · 배정 전 다시 확인해 주세요. <button type="button" className="underline" onClick={() => eligibilityCache.retry(stay.id, stay.version)}>다시 확인</button></> : "객실 확인 중…"}
              </p>
            ) : null}
            {!roomTypeReady ? (
              <p className={cn("mt-1 px-1 font-medium text-amber-700", mobileProjection ? "text-xs" : "text-[11px]")}>
                객실 유형을 먼저 확정해 주세요.
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
  const renderUnassignedSharedGroups = (groups = currentSharedGroups, future = false, arrival = false, item?: HotelUnassignedItem) => (
    <div className={cn(
      mobileProjection
        ? "grid grid-cols-1 gap-2"
        : "flex gap-3 overflow-x-auto overscroll-x-contain pb-1.5",
    )}>
      {groups.map((group) => (
        <div
          key={group.sharedRoomGroupId}
          className={cn(!mobileProjection && !arrival && "min-w-[260px] max-w-[320px] flex-[0_0_290px]")}
        >
          <UnassignedSharedRoomCard
            group={group}
            arrival={arrival}
            arrivalLabel={arrival && item?.canonicalArrivalAt ? `${seoulInputParts(item.canonicalArrivalAt).date} · ${item.arrivalTimeUnspecified ? "시간 미정" : seoulInputParts(item.canonicalArrivalAt).time}${item.canonicalArrivalUntil && item.canonicalArrivalUntil !== item.canonicalArrivalAt && !item.arrivalTimeUnspecified ? `–${seoulInputParts(item.canonicalArrivalUntil).time}` : ""}` : future ? (() => {
              const member = group.dogMembers.map(item => staysById.get(item.hotelStayId))
                .find(stay => stay && hotelStayScheduleEvent(stay, "check_in"));
              return member ? formatHotelScheduleTime(member, "check_in")
                : `${seoulInputParts(group.reservedFrom).date} · 시간 확인 필요`;
            })() : undefined}
            disabled={processing}
            dragging={draggedSharedGroupId === group.sharedRoomGroupId}
            mobile={mobileProjection}
            onSelectForDrop={selectSharedGroupForDrop}
            onDragStart={beginSharedGroupNativeDrag}
            onPointerStart={beginSharedGroupPointerDrag}
            onCancel={onCancelSharedGroup}
          />
          <p className="mt-1 px-1 text-[11px] font-medium text-indigo-700">
            함께 투숙 예약은 객실 배정 전 개별 수정할 수 없습니다.
          </p>
        </div>
      ))}
    </div>
  );
  const renderClassifiedItems = (items: HotelUnassignedItem[], arrival = false) => (
    <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {items.map(item => {
        const stay = item.kind === "single" ? staysById.get(item.canonicalId) : undefined;
        const group = item.kind === "shared" ? unassignedSharedGroups.find(group => group.sharedRoomGroupId === item.canonicalId) : undefined;
        return <div key={`${item.kind}:${item.canonicalId}`} className="min-w-0">
          {stay ? (arrival || !stay.checkedInAt ? renderUnassignedCards([stay], arrival) :
            <button type="button" className="w-full rounded-xl border border-amber-200 bg-white p-3 text-left text-sm font-bold focus-visible:outline-2 focus-visible:outline-primary" onClick={() => onOpenStay(stay.id)}>{stay.dogName}<span className="mt-1 block text-xs font-normal text-text-secondary">입실 완료 기록 · 예약 상세 확인</span></button>)
            : group ? renderUnassignedSharedGroups([group], false, arrival, item)
            : <p role="status" className="text-sm text-text-secondary">예약 상세 정보 확인 필요</p>}
        </div>;
      })}
      {arrival && assignedDaycareArrivals.map(reservation => <button
        key={daycareBoardKey(reservation.operationScheduleId)} type="button"
        className="min-h-11 rounded-xl border border-cyan-200 bg-cyan-50 p-3 text-left text-sm font-bold text-cyan-950 focus-visible:outline-2 focus-visible:outline-primary"
        disabled={processing} onClick={() => onCheckInDaycare?.(reservation.operationScheduleId)}
      ><span className="block">{daycareDogNames(reservation)}</span><span className="mt-1 block text-xs text-cyan-800">데이케어 · {reservation.roomAllocation?.roomName} · 입실 처리</span></button>)}
      {arrival && unassignedDaycare.map(reservation => {
        const key = daycareBoardKey(reservation.operationScheduleId);
        return <UnassignedSharedRoomCard key={key}
          group={{sharedRoomGroupId:key, dogMembers:(reservation.dogs?.length ? reservation.dogs : [reservation.dog]).map(dog => ({dogName:dog.name})),
            dogCount:reservation.dogs?.length || 1, reservedFrom:reservation.startsAt, reservedUntil:reservation.endsAt}}
          daycare serviceLabel="데이케어" roomTypeCode={reservation.roomTypeCode}
          arrival arrivalLabel={`${seoulInputParts(reservation.startsAt).time}–${seoulInputParts(reservation.endsAt).time}`}
          disabled={processing} dragging={draggedSharedGroupId === key} mobile={mobileProjection}
          onSelectForDrop={selectSharedGroupForDrop} onDragStart={beginSharedGroupNativeDrag} onPointerStart={beginSharedGroupPointerDrag}
          onDaycarePointerRelease={(id, roomId) => {
            if (roomId) commitSharedGroupDrop(id, roomId);
            endDrag();
          }}/>;
      })}
    </div>
  );
  const arrivalCount = classifiedUnassigned.groups.ARRIVAL.length + unassignedDaycare.length + assignedDaycareArrivals.length;
  const arrivalDropOnly = arrivalCount === 0 && upperArrivalEligible;
  const nonArrivalCount = classifiedUnassigned.items.length - classifiedUnassigned.groups.ARRIVAL.length;
  const classificationTrusted = classifiedUnassigned.available && classifiedUnassigned.items.every(item =>
    item.classification && Object.hasOwn(classifiedUnassigned.groups, item.classification));
  const needsClassificationReview = !classificationTrusted && (
    (snapshot.selectedDateUnassigned?.count ?? 0) > 0 ||
    unassignedGroups.today.length + unassignedGroups.overdue.length + currentSharedGroups.length > 0
  );
  const arrivalTitle = `${selectedDateIsToday ? "오늘" : "선택일"} 입실${assignedDaycareArrivals.length ? "" : " · 객실 배정 필요"}`;
  const arrivalDropTitle = `${selectedDateIsToday ? "오늘" : "선택일"} 입실로 되돌리기`;
  const renderRoomCell = (room: {id:string}, mobile = false) => {
    if (readOnly) {
      const historicalRoom = historicalBoard?.rooms.find(item=>item.roomId===room.id);
      return historicalRoom?<RoomCell key={room.id} historyRoom={historicalRoom} selectedDate={selectedDate} mobile={mobile} onOpenStay={onOpenStay}/>:null;
    }
    const physicalRoom=activeRooms.find(item=>item.id===room.id)!;
    return (
    <RoomCell
      key={room.id}
      room={physicalRoom}
      stays={roomStays.get(room.id) ?? []}
      plannedArrivals={additionalArrivals(room.id)}
      sharedOccupancy={sharedByRoom.get(room.id) ?? null}
      daycareReservation={daycareByRoom.get(room.id) ?? null}
      staysById={staysById}
      selectedDate={selectedDate}
      preassignEligibility={preassignEligibility}
      draggedStay={draggedStay}
      draggedSharedGroup={draggedSharedGroup}
      draggedDaycareKey={draggedDaycare ? daycareBoardKey(draggedDaycare.operationScheduleId) : null}
      canDropDaycare={Boolean(draggedDaycare && !processing && canAssignDaycare(draggedDaycare, physicalRoom))}
      showDaycareDropButton={dragModeRef.current === "selected" || mobile}
      draggedSharedOccupancyId={draggedSharedOccupancyId}
      draggedStayId={draggedStayId}
      draggedSharedGroupId={draggedSharedGroupId}
      returningStayId={returningStayId}
      settlingStayId={settlingStayId}
      hoveredRoomId={hoveredRoomId}
      recommended={recommendedRoomId === room.id}
      settling={settlingRoomId === room.id}
      processing={
        processing ||
        (processingStayId !== null && processingStayId === draggedStayId)
      }
      allowCrossTypeChange={allowCrossTypeChange}
      allowCheckInReversal={allowCheckInReversal}
      onOpenStay={onOpenStay}
      onOpenSharedOccupancy={onOpenSharedOccupancy}
      onDropStay={commitDrop}
      onDropSharedGroup={commitSharedGroupDrop}
      onDragStart={beginNativeDrag}
      onSelectForDrop={selectForDrop}
      onPointerDrop={commitPointerDrop}
      onPointerStart={beginPointerDrag}
      onSharedOccupancyDragStart={beginSharedOccupancyNativeDrag}
      onTargetHover={setHoveredRoomId}
      mobile={mobile}
    />
  );
  };

  const checkoutReview = selectedDateIsToday
    ? allKnownStays.filter(stay => hotelStayNeedsCheckoutReview(stay, clock)) : [];
  const checkoutReviewPanel = checkoutReview.length ? (
    <section aria-label="퇴실 처리 확인" data-testid="hotel-checkout-review" className="rounded-xl border border-amber-200 p-4">
      <h3 className="font-bold text-text-primary">퇴실 처리 확인 · {checkoutReview.length}건</h3>
      <p className="mb-3 text-xs text-text-secondary">기존 입실 기록입니다. 실제 퇴실 여부를 확인한 후 상세에서 처리해 주세요. 현재 객실 점유로 자동 반영하지 않습니다.</p>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {checkoutReview.map(stay => {
          const occupancy = sharedOccupancies.find(item => item.members.some(member => member.hotelStayId === stay.id && member.status === "active"));
          return <button key={stay.id} type="button" disabled={processing} className="min-h-11 rounded-lg border border-border px-3 py-2 text-left focus-visible:ring-2 focus-visible:ring-primary"
            onClick={() => occupancy ? onOpenSharedOccupancy(occupancy.id) : onOpenStay(stay.id)}>
            <strong className="block text-sm">{stay.dogName}</strong>
            <span className="text-xs text-text-secondary">{formatHotelScheduleTime(stay, "check_out")} 퇴실 예정 · {occupancy ? "공유 객실 상세" : "상세 확인"}</span>
          </button>;
        })}
      </div>
    </section>
  ) : null;

  const completedPanel = (completedCheckouts.length ? (
            <section
              aria-label="퇴실 완료 명단"
              id={`${supportId}-completed`} ref={completedRef} tabIndex={-1}
              data-testid="hotel-room-board-completed-checkouts"
              data-board-content="completed" data-board-phase="auxiliary"
              className="hotel-board-completed rounded-2xl border border-emerald-200 bg-emerald-50/45 px-4 py-3.5"
            >
              <button
                type="button"
                aria-expanded={!mobileProjection || showCompletedCheckouts}
                disabled={!mobileProjection}
                onClick={() => setShowCompletedCheckouts((current) => !current)}
                className={cn(
                  "flex w-full items-center justify-between gap-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                  (!mobileProjection || showCompletedCheckouts) && "mb-3",
                  mobileProjection && "min-h-11",
                )}
              >
                <span>
                  <span className="block text-base font-extrabold text-text-primary">퇴실 완료</span>
                  <span className="mt-0.5 block text-xs text-text-secondary">선택한 날짜의 실제 퇴실 처리 명단입니다.</span>
                </span>
                <span className="flex items-center gap-2">
                  <Badge tone="green">{completedCheckouts.length}건</Badge>
                  {mobileProjection ? <ChevronDown className={cn("transition-transform", showCompletedCheckouts && "rotate-180")} size={20} /> : null}
                </span>
              </button>
              {!mobileProjection || showCompletedCheckouts ? <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {completedCheckouts.map((stay) => {
                  const roomName = hotelEventRoomLabel(stay, "check_out", eventRoomProjections);
                  const checkedOutTime = stay.checkedOutAt
                    ? seoulInputParts(stay.checkedOutAt).time
                    : "-";
                  return (
                    <button
                      key={stay.id}
                      type="button"
                      onClick={() => onOpenStay(stay.id)}
                      className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-white px-3 py-2 text-left transition hover:border-emerald-300 hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <span className="min-w-0">
                        <strong className="block truncate text-sm text-text-primary">{stay.dogName}</strong>
                        <span className={cn("block truncate font-medium text-text-secondary", mobileProjection ? "text-xs" : "text-[11px]")}>
                          {roomName}
                        </span>
                      </span>
                      <span className="shrink-0 text-sm font-extrabold tabular-nums text-emerald-800">{checkedOutTime}</span>
                    </button>
                  );
                })}
              </div> : null}
            </section>
          ) : null);
  // Room catalogue metadata only; no historical segment is converted to a current stay.
  const presentationRooms = readOnly
    ? (historicalBoardError ? [] : historicalBoard?.rooms.map(room=>({id:room.roomId,roomTypeCode:room.roomType}))??[])
    : activeRooms;
  const presentationOccupied = readOnly
    ? new Set(historicalBoard?.rooms.filter(room=>room.segments.length).map(room=>room.roomId)??[])
    : occupiedRoomIds;
  const historicalSegments=historicalBoard?.rooms.flatMap(room=>room.segments)??[];
  const historicalCount=(event?:'check_in'|'check_out')=>new Set(historicalSegments.filter(segment=>!event||segment.selectedDayEvents.includes(event)).map(segment=>segment.stayId)).size;
  const historicalWarningCount = new Set(historicalBoard?.unavailable.map(item => item.stayId) ?? []).size;

  const floorplanStayStatus = (stay: HotelStay) => {
    const label = hotelRoomBoardDogStatus(stay, selectedDate).label;
    const explicit = label === '입실' ? (stay.checkedInAt ? '입실 완료' : '입실 예정') : label === '퇴실' ? (stay.checkedOutAt ? '퇴실 완료' : '퇴실 예정') : label === '완료' ? '퇴실 완료' : label;
    const unknown = hotelStayUnspecifiedState(stay);
    return `${explicit}${unknown.checkInTime || unknown.checkOutTime ? ' · 시간 미정' : ''}`;
  };
  const renderFloorplanRoom = (room: {id:string;roomTypeCode:string}) => {
    const history = readOnly ? historicalBoard?.rooms.find(item => item.roomId === room.id) : undefined;
    const physical = activeRooms.find(item => item.id === room.id);
    const name = history?.roomName ?? physical?.name ?? room.id;
    const shared = readOnly ? undefined : sharedByRoom.get(room.id);
    const daycare = readOnly ? undefined : daycareByRoom.get(room.id);
    const occupants = readOnly ? [] : roomStays.get(room.id) ?? [];
    const pending = readOnly ? [] : additionalArrivals(room.id);
    const currentPeople = history ? history.segments.map(segment => ({id:segment.stayId,name:segment.dogName,status:segment.selectedDayEvents.includes('check_out')?'당일 퇴실':segment.selectedDayEvents.includes('check_in')?'당일 입실':'투숙 기록'}))
      : daycare ? [{id:daycare.operationScheduleId,name:daycareDogNames(daycare),status:`데이케어 · ${daycareOperationalStatus(daycare)?.label ?? '확인 필요'}`}]
      : shared ? shared.members.filter(member=>member.status==='active').map(member=>({id:member.hotelStayId,name:member.dogName,status:staysById.get(member.hotelStayId)?floorplanStayStatus(staysById.get(member.hotelStayId)!):'일정 확인'}))
      : occupants.map(stay=>({id:stay.id,name:stay.dogName,status:floorplanStayStatus(stay)}));
    const people = [...currentPeople, ...pending.map(stay => ({id: stay.id, name: stay.dogName, status: hotelAssignedArrivalLabel(stay)}))];
    const phase = history ? historicalRoomPhase(history.segments) : roomBoardRoomStage(occupants,shared??null,daycare??null,staysById,selectedDate);
    const emptyLabel = readOnly ? '확인된 기록 없음' : '빈 호실';
    const label = `${name} · ${people.map(item=>`${item.name} ${item.status}`).join(' · ') || emptyLabel}${shared ? ' · 함께 투숙 · 객실 1실' : ''} · 상세 보기`;
    return <button type="button" className="hotel-floorplan-room" data-testid={`hotel-room-board-room-${room.id}`} data-room-phase={phase??'empty'} data-room-content={currentPeople.length?'occupied':'empty'} data-planned-arrival-count={pending.length} aria-label={label} title={label} onClick={()=>{
      if(pending.length && currentPeople.length) setRoomDetailId(room.id);
      else if(shared) onOpenSharedOccupancy(shared.id);
      else if(!daycare && people.length===1) onOpenStay(people[0].id);
      else setRoomDetailId(room.id);
    }}>
      <strong>{name}</strong>
      {people.length ? people.slice(0,2).map((item,index)=><span className="hotel-floorplan-dog" key={`${item.id}-${index}`}><b>{item.name}</b><small>{item.status}</small></span>) : <span className="hotel-floorplan-empty">{emptyLabel}</span>}
      {people.length>2 ? <small>외 {people.length-2}마리 · 상세</small> : null}
      {shared ? <small>{currentPeople.length}마리 · 1실</small> : null}
    </button>;
  };
  const detailRoom = presentationRooms.find(room=>room.id===roomDetailId);

  return (
    <Card
      className="hotel-board-surface pm-d-board mb-6 overflow-hidden"
    >
      <RoomBoardMotion date={selectedDate}>
      <div data-testid="hotel-room-board"
        onDragEnd={readOnly ? undefined : endDrag}
        onPointerUp={readOnly ? undefined : endDrag}
        onPointerCancel={readOnly ? undefined : endDrag}
      >
        {mobileProjection && <div className="hotel-mobile-summary" aria-label="호텔 모바일 업무 요약"><span>{readOnly?'당일':selectedDateIsToday?'오늘':'선택일'} 입실<b>{readOnly?historicalCount('check_in'):boardSummary.checkIn}</b></span><span>퇴실<b>{readOnly?historicalCount('check_out'):boardSummary.checkOut}</b></span><span>처리 필요<b>{attentionCount}</b></span></div>}
        <div className="hotel-board-desktop-overview hotel-board-overview pm-d-operational-strip border-b border-border px-4 py-4 sm:px-5 lg:px-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className={cn("font-extrabold uppercase tracking-[0.16em] text-primary", mobileProjection ? "text-xs" : "text-[11px]")}>
                Room Board
              </p>
              <h2 className="mt-1 text-xl font-extrabold text-text-primary">
                {readOnly ? "객실 운영 현황" : hotelRoomBoardDateCopy[dateMode].title}
              </h2>
              <p className="mt-0.5 text-xs text-text-secondary">
                {readOnly ? "선택한 날짜의 투숙 현황 · 조회 전용" : hotelRoomBoardDateCopy[dateMode].description}
              </p>
            </div>
          </div>
          {readOnly ? <>
          <div className="hotel-board-room-total pm-d-room-total"><span>{readOnly ? "선택일 사용 기록" : selectedDateIsToday ? "현재 배정·이용 객실" : "선택일 배정 계획"}</span><strong>{presentationOccupied.size}<small>실</small></strong><p>{readOnly ? "확인된 투숙 구간 기준 · 공실 여부를 의미하지 않습니다" : "사전 배정 포함 · 실제 투숙 여부는 각 객실에서 확인"}</p></div>
          <dl className="hotel-board-summary hotel-board-pulse pm-d-count-strip" aria-label={readOnly ? "선택일 투숙 요약" : "객실 운영 요약"}>
            {(readOnly ? [
              ["투숙견", historicalCount()],
              ["당일 입실", historicalCount("check_in")],
              ["당일 퇴실", historicalCount("check_out")],
            ] : [
              ["빈방", boardSummary.empty],
              [selectedDateIsToday ? "오늘 입실" : "입실", boardSummary.checkIn],
              [selectedDateIsToday ? "오늘 퇴실" : "퇴실", boardSummary.checkOut],
            ]).map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd data-board-content={`summary:${label}`} data-board-phase="summary">{value}</dd>
              </div>
            ))}
          </dl>
          </> : <HotelSelectedDateSummary snapshot={snapshot} selectedDate={selectedDate} assigned={new Set([...presentationOccupied, ...assignedArrivals.keys()]).size} checkIn={boardSummary.checkIn} checkOut={boardSummary.checkOut} />}
          <nav className="hotel-board-support-links" aria-label="보조 운영 바로가기">
            {!readOnly ? <>
              {arrivalCount > 0 ? <button type="button" data-active aria-controls={`${supportId}-arrival`} onClick={() => revealSupport(arrivalRef.current)}>
                {selectedDateIsToday ? "오늘" : "선택일"} 입실{assignedDaycareArrivals.length ? "" : " · 배정 필요"} <b>{arrivalCount}</b>
              </button> : null}
              {needsClassificationReview ? <button type="button" data-active aria-controls={`${supportId}-unassigned`} onClick={() => revealSupport(unassignedRef.current)}>
                미배정 확인 필요
              </button> : nonArrivalCount > 0 ? <button type="button" data-active aria-controls={`${supportId}-unassigned`} onClick={() => revealSupport(unassignedRef.current)}>
                확인 필요 <b>{nonArrivalCount}</b>
              </button> : null}
              <button type="button" data-active={futureCount > 0 || undefined} disabled={!futureCount} aria-controls={futureCount ? `${supportId}-future` : undefined} onClick={() => { setShowFutureUnassigned(true); revealSupport(futureRef.current); }}>
                향후 입실 · 객실 미배정 <b>{futureCount}</b>
              </button>
            </> : <button type="button" aria-controls={supportId} onClick={() => revealSupport(supportRef.current)}>부분 기록 · 안내</button>}
            <button type="button" data-active={completedCheckouts.length > 0 || undefined} disabled={!completedCheckouts.length} aria-controls={completedCheckouts.length ? `${supportId}-completed` : undefined} onClick={() => { setShowCompletedCheckouts(true); revealSupport(completedRef.current); }}>
              퇴실 완료 <b>{completedCheckouts.length}</b>
            </button>
            {readOnly ? <button type="button" data-active={historicalWarningCount > 0 || !!historicalBoardError || undefined} disabled={!historicalWarningCount && !historicalBoardError} aria-controls={`${supportId}-history`} onClick={() => revealSupport(historyRef.current)}>
              확인 필요 <b>{historicalBoardError ? "조회 오류" : historicalWarningCount}</b>
            </button> : null}
          </nav>
          {draggedDaycare && (dragModeRef.current === "selected" || mobileProjection) ? (
            <p role="status" className="mt-2 rounded-lg bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-800">
              {activeRooms.some(room => canAssignDaycare(draggedDaycare, room))
                ? `${daycareDogNames(draggedDaycare)} · 예약 시간에 비어 있는 ${draggedDaycare.roomTypeCode} 객실을 선택하세요.`
                : "예약 시간에 배정 가능한 객실이 없습니다."}
            </p>
          ) : draggedSharedGroup ? (
            <p role="status" className="mt-2 rounded-lg bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-800">
              같은 객실 투숙은 디럭스 객실에만 배정할 수 있습니다.
            </p>
          ) : null}
        </div>

        <div className="hotel-board-mobile-body flex flex-col gap-5 p-4 sm:p-5 lg:p-6">
          {assignedArrivals.size > 0 ? <section aria-label="오늘 입실 · 객실 배정 완료" className="min-w-0 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4">
            <h3 className="text-base font-extrabold text-text-primary">오늘 입실 · 객실 배정 완료</h3>
            <p className="mb-3 mt-1 text-xs text-text-secondary">입실 시간 전에도 표시됩니다. 실제 이용중인 반려견과는 별도이며, 도착 후 기존 입실 절차로 처리하세요.</p>
            <div className="grid min-w-0 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {[...assignedArrivals].flatMap(([roomId, arrivals]) => arrivals.map(stay => <button type="button" key={stay.id}
                data-testid={`hotel-assigned-arrival-${stay.id}`}
                className="min-h-11 min-w-0 rounded-xl border border-indigo-200 bg-white px-3 py-2 text-left"
                onClick={() => onOpenStay(stay.id)}>
                <b className="block break-words text-sm">{stay.dogName} · {snapshot.rooms.find(room => room.id === roomId)?.name ?? '객실 확인 필요'}</b>
                <span className="block text-xs text-indigo-800">{hotelAssignedArrivalLabel(stay)}</span>
              </button>))}
            </div>
          </section> : null}
          {!readOnly && (arrivalCount > 0 || upperArrivalEligible) ? <section data-testid="hotel-room-board-arrival-drop-zone"
            data-arrival-mode={arrivalDropOnly ? "DROP_ONLY" : "ARRIVAL"}
            data-drop-active={arrivalDropOver && upperArrivalEligible || undefined}
            onDragOver={(event) => { if (upperArrivalEligible) { event.preventDefault(); event.dataTransfer.dropEffect = "move"; setArrivalDropOver(true); } }}
            onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setArrivalDropOver(false); }}
            onDrop={(event) => { event.preventDefault(); setArrivalDropOver(false); commitArrivalUnassign(event); }}
            onPointerUp={() => { commitArrivalUnassign(); }}
            id={`${supportId}-arrival`} ref={arrivalRef} tabIndex={-1} aria-label={arrivalDropOnly ? arrivalDropTitle : arrivalTitle} className={cn("hotel-board-arrivals min-w-0 rounded-2xl border border-slate-200 bg-white", arrivalDropOnly ? "p-3" : "p-4")}>
            <h3 className="text-base font-extrabold text-text-primary">{arrivalDropOnly ? arrivalDropTitle : arrivalTitle}{!arrivalDropOnly ? <span className="ml-2 text-sm font-semibold text-primary">{arrivalCount}건</span> : null}</h3>
            {!arrivalDropOnly ? <p className="mb-3 mt-1 text-xs text-text-secondary">{assignedDaycareArrivals.length ? "객실을 배정하고, 도착한 데이케어는 입실을 처리하세요." : "입실 예정이며 아직 객실이 정해지지 않았습니다."}</p> : null}
            {upperArrivalEligible && (arrivalDropOnly || arrivalDropOver || dragModeRef.current === "selected") ? <button type="button" className="hotel-arrival-unassign-action" onClick={() => { commitArrivalUnassign(); endDrag(); }}>여기에 놓으면 객실 배정이 해제됩니다{arrivalDropOnly ? "." : ""}</button> : null}
            {!arrivalDropOnly ? <>
              {renderClassifiedItems(classifiedUnassigned.groups.ARRIVAL, true)}
              <p className="mt-2 text-xs text-text-muted">{mobileProjection ? "이동 아이콘을 누른 뒤 아래 객실을 선택하세요" : "아래 객실로 끌어 배정"}</p>
            </> : null}
          </section> : null}
          {!readOnly && preassignKey && preassignEntry?.status !== "ready" ? <div role="status" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-text-secondary">
            {preassignEntry?.status === "error" ? <>객실 확인에 실패했습니다. 배정은 실행되지 않습니다. <button type="button" className="font-semibold underline" onClick={() => draggedStay && eligibilityCache.retry(draggedStay.id, draggedStay.version)}>객실 다시 확인</button></> : "객실 확인 중… 확인이 끝나면 배정 가능한 객실이 표시됩니다."}
          </div> : null}
          {mobileProjection && !draggedStay && !groupAssignmentActive ? <div className="hotel-board-map-first"><HotelMobileFloorplan rooms={presentationRooms} renderRoom={renderFloorplanRoom}/></div> : mobileProjection ? (
            <div className="min-w-0 space-y-4" data-testid="hotel-room-board-mobile-projection">
              <div className="hotel-board-filter-control" aria-label="객실 표시 제어">
                {readOnly ? <p className="flex min-h-11 items-center text-xs text-text-muted">조회 전용 · 확인된 투숙 표시</p> : <>
                <div className="grid grid-cols-5 gap-1.5" role="group" aria-label="객실 상태">
                  {([
                    ["all", "전체"],
                    ["check_in", "입실"],
                    ["in_house", "이용중"],
                    ["check_out", "퇴실"],
                    ["empty", "빈방"],
                  ] as const).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={!draggedStay && !groupAssignmentActive && mobileFilter === value}
                      disabled={Boolean(draggedStay || groupAssignmentActive)}
                      onClick={() => setMobileFilter(value)}
                      className={cn(
                        "min-h-11 rounded-xl border px-1.5 text-xs font-extrabold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                        !draggedStay && !groupAssignmentActive && mobileFilter === value
                          ? "border-primary bg-primary text-white"
                          : "border-slate-200 bg-white text-slate-700",
                        Boolean(draggedStay || groupAssignmentActive) && "opacity-50",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                </>}
              </div>


              {(["DELUXE", "STANDARD"] as const).map((roomTypeCode) => {
                const rooms = presentationRooms.filter((room) => room.roomTypeCode === roomTypeCode);
                const occupied = rooms.filter((room) => presentationOccupied.has(room.id));
                const empty = rooms.filter((room) => !presentationOccupied.has(room.id));
                const defaultExpanded = readOnly || occupied.length > 0;
                const expanded = Boolean(draggedStay || groupAssignmentActive) ||
                  (mobileAccordionState[roomTypeCode] ?? defaultExpanded);
                const effectiveFilter = readOnly || draggedStay || groupAssignmentActive ? "all" : mobileFilter;
                const visibleOccupied = occupied.filter((room) => {
                  if (effectiveFilter === "all") return true;
                  if (effectiveFilter === "empty") return false;
                  return roomBoardRoomStage(
                    roomStays.get(room.id) ?? [],
                    sharedByRoom.get(room.id) ?? null,
                    daycareByRoom.get(room.id) ?? null,
                    staysById,
                    selectedDate,
                  ) === effectiveFilter;
                });
                const visibleEmpty = effectiveFilter === "all" || effectiveFilter === "empty"
                  ? empty
                  : [];

                return (
                  <RoomBoardMobileGroup key={roomTypeCode} type={roomTypeCode} summary={readOnly ? null : <>{occupied.length} 사용 / {empty.length} 빈방</>} expanded={expanded} onToggle={() => setMobileAccordionState(current => ({...current,[roomTypeCode]:!expanded}))}>
                        <div className="hotel-room-mobile-slots grid grid-cols-3 gap-2">
                          {rooms.map(room=>{const isOccupied=visibleOccupied.some(item=>item.id===room.id); const visible=isOccupied||visibleEmpty.some(item=>item.id===room.id);return <div key={room.id} hidden={!visible} style={{order:isOccupied?0:1}} data-room-slot={isOccupied?"occupied":"empty"} className={isOccupied?"col-span-3":"col-span-1"}>{renderRoomCell(room,true)}</div>;})}
                        </div>
                        {!visibleOccupied.length && !visibleEmpty.length ? (
                          <p className="rounded-xl bg-slate-50 px-3 py-4 text-center text-xs font-medium text-text-muted">선택한 상태의 객실이 없습니다.</p>
                        ) : null}
                  </RoomBoardMobileGroup>
                );
              })}
            </div>
          ) : (
            <div className="min-w-0 space-y-6 overflow-x-auto overscroll-x-contain pb-2" data-testid="hotel-room-board-desktop-projection">
              {(["DELUXE", "STANDARD"] as const).map((roomTypeCode) => {
                const rooms = presentationRooms.filter((room) => room.roomTypeCode === roomTypeCode);
                const usedCount = rooms.filter((room) => presentationOccupied.has(room.id)).length;
                const remainingCount = Math.max(rooms.length - usedCount, 0);

                return (
                  <RoomBoardDesktopGroup key={roomTypeCode} type={roomTypeCode} summary={readOnly ? null : <>{usedCount} / {rooms.length} 사용</>} badge={readOnly ? undefined : <Badge tone={remainingCount ? "green" : "amber"}>{remainingCount}실 잔여</Badge>}>
                    {rooms.map(room => renderRoomCell(room))}
                  </RoomBoardDesktopGroup>
                );
              })}
            </div>
          )}

          {mobileProjection ? <div className="hotel-board-mobile-navigation"><HotelMobileWorkspaceNavigation/></div> : null}
          {mobileProjection && mobileTimeline ? <div className="hotel-board-mobile-timeline">{mobileTimeline}</div> : null}
          {dateMode === "TODAY" ? attention : null}

          <section className="hotel-board-support space-y-4" aria-label="보조 운영 정보" id={supportId} ref={supportRef} tabIndex={-1}>
          <div className={cn("mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 font-medium text-text-muted", mobileProjection ? "text-xs" : "text-[11px]")}>
            <span>카드를 눌러 상세 보기</span>
            {!readOnly ? <><span className="sm:hidden">이동 아이콘을 누른 뒤 대상 호실을 누르세요</span>
            <span className="hidden sm:inline">끌어서 호실 배정·이동</span></> : null}
          </div>
          {readOnly ? <p role="note" className="mt-2 text-xs text-text-muted">확인된 투숙만 표시합니다. 표시가 없어도 당시 빈 객실이었다는 의미는 아닙니다.</p> : null}
          {dateMode === "FUTURE" ? <p className="mt-3 text-sm text-text-secondary">{FUTURE_ROOM_BOARD_NOTICE}</p> : null}
          {mobileProjection ? <div className="hotel-board-mobile-filters">              {!readOnly ? <section aria-label="객실 표시 안내">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-extrabold text-text-primary">{dateMode === "TODAY" ? "현재 객실" : "선택일 관련 예약·배정"}</h3>
                    <p className="mt-0.5 text-xs font-medium text-text-secondary">{dateMode === "TODAY" ? "현재 예약·배정 상태" : "현재 운영 데이터에 남아 있는 관련 기록입니다."}</p>
                  </div>
                  {draggedStay || groupAssignmentActive ? <Badge tone="blue">이동할 호실 선택</Badge> : null}
                </div>

              </section> : null}</div> : null}
          {!readOnly ? <div
            hidden={!lowerUnassignActive && !nonArrivalCount && !needsClassificationReview && !unassignedSharedGroupsError && !unassignedSharedGroupsLoading}
            data-testid="hotel-room-board-unassigned-drop-zone"
            id={`${supportId}-unassigned`} ref={unassignedRef} tabIndex={-1}
            data-board-content="unassigned" data-board-phase="auxiliary"
            onDragEnter={(event) => {
              if (lowerUnassignActive) {
                event.preventDefault();
              }
            }}
            onDragOver={(event) => {
              if (lowerUnassignActive) {
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
              }
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (lowerUnassignActive) commitUnassignDrop(event);
            }}
            onPointerUp={() => { if (lowerUnassignActive) commitUnassignDrop(); }}
            className={cn(
              "hotel-board-unassigned hotel-board-classified-unassigned min-w-0 rounded-xl border border-slate-200 bg-white px-4",
              unassigned.length || unassignedSharedGroups.length || unassignedSharedGroupsError || unassignedSharedGroupsLoading
                ? "py-3.5"
                : "py-2.5",
              lowerUnassignActive &&
                "border-dashed border-amber-500 bg-amber-50 ring-2 ring-amber-200",
            )}
          >
            {lowerUnassignActive ? <p role="status" className="text-xs text-text-secondary">
              {draggedSharedOccupancy || (draggedStay && canDropHotelStayToUnassigned(draggedStay))
                ? ((draggedStay && hotelStayRoomUnassignMode(draggedStay) === "reverse_check_in_and_unassign") || (draggedSharedOccupancy && sharedHotelOccupancyRoomUnassignMode(draggedSharedOccupancy, staysById) === "reverse_check_in_and_unassign")
                  ? "여기에 놓으면 입실 완료가 취소되고 객실 배정이 해제됩니다" : "여기에 놓으면 객실 배정이 해제됩니다")
                : "배정 해제는 예약 상세에서 확인하세요."}
            </p> : null}
            {!classifiedUnassigned.available ? <p role="status" className="mt-1 text-xs text-amber-800">선택일 분류 확인 필요</p> : null}
            {unassignedSharedGroupsError ? (
              <div
                role="alert"
                className="mb-3 flex flex-col gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-900 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="font-extrabold">{unassignedSharedGroupsError}</p>
                  <p className="mt-0.5 text-xs font-medium text-red-800">
                    다른 관련 기록은 계속 확인할 수 있습니다. 함께 투숙 예약만 다시 확인해 주세요.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onRetryUnassignedSharedGroups}
                  className="min-h-10 shrink-0 rounded-lg border border-red-300 bg-white px-3 py-2 text-xs font-extrabold text-red-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                >
                  다시 시도
                </button>
              </div>
            ) : null}
            {(["CHECKED_IN_UNRESOLVED", "LONG_STAY_RETURN", "LATE_ARRIVAL", "PLANNED_STAY_UNASSIGNED", "OTHER"] as const).map(kind => classifiedUnassigned.groups[kind].length > 0 ? (
              <section key={kind} aria-label={hotelUnassignedLabels[kind]} className="mt-3 border-t border-slate-200 pt-3">
                <h3 className="mb-2 text-sm font-bold text-text-primary">{hotelUnassignedLabels[kind]} <span className="ml-1 text-text-secondary">{classifiedUnassigned.groups[kind].length}건</span></h3>
                {renderClassifiedItems(classifiedUnassigned.groups[kind])}
              </section>
            ) : null)}
            {!classifiedUnassigned.available && (unassignedGroups.today.length + unassignedGroups.overdue.length + currentSharedGroups.length > 0) ? <section aria-label="분류 미확인 예약" className="mt-3">
              <h3 className="mb-2 text-sm font-bold">객실 배정 확인 필요</h3>
              {renderUnassignedCards([...unassignedGroups.today, ...unassignedGroups.overdue].filter(stay => !classifiedUnassigned.singleIds.has(stay.id)))}
              {renderUnassignedSharedGroups(currentSharedGroups.filter(group => !classifiedUnassigned.groupIds.has(group.sharedRoomGroupId)))}
            </section> : null}
          </div> : null}

          {!readOnly && futureCount ? (
            <section
              aria-label="향후 입실 미배정"
              id={`${supportId}-future`} ref={futureRef} tabIndex={-1}
              data-board-content="future" data-board-phase="auxiliary"
              className="hotel-board-future rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3"
            >
              <div className={cn("flex items-center justify-between gap-3", showFutureUnassigned && "mb-3")}>
                <div>
                  <h3 className="text-sm font-extrabold text-text-primary">향후 입실 · 객실 미배정 <span className="ml-1">{futureCount}건</span></h3>
                  <p className="mt-0.5 text-xs text-text-muted">선택한 날짜 이후 입실 예정이며 아직 객실이 정해지지 않은 예약입니다.</p>
                </div>
                <button
                  type="button"
                  aria-expanded={showFutureUnassigned}
                  onClick={() => setShowFutureUnassigned((current) => !current)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {showFutureUnassigned ? "접기" : `${futureCount}건 펼쳐보기`}
                </button>
              </div>
              {showFutureUnassigned ? <>{renderUnassignedCards(futureSingles)}{renderUnassignedSharedGroups(futureUnassigned.groups, true)}</> : null}
            </section>
          ) : null}

          {readOnly ? <div id={`${supportId}-history`} ref={historyRef} tabIndex={-1}>
            {historicalBoardError ? <p role="alert">{historicalBoardError}</p> : null}
            {historicalBoard ? <HistoricalBoardWarning history={historicalBoard} onOpenStay={onOpenStay}/> : null}
          </div> : null}
          {completedSharedError ? <p role="alert">{completedSharedError}</p> : null}
          {checkoutReviewPanel}
          {completedPanel}
          </section>

        </div>
      </div>
      </RoomBoardMotion>
      <Modal open={mobileProjection && Boolean(detailRoom)} title="객실 상세" description={detailRoom ? (activeRooms.find(room=>room.id===detailRoom.id)?.name ?? historicalBoard?.rooms.find(room=>room.roomId===detailRoom.id)?.roomName) : undefined} onClose={()=>setRoomDetailId(null)}>
        {detailRoom ? renderRoomCell(detailRoom,true) : null}
        <p className="mt-3 text-sm text-text-secondary">{readOnly ? '확인된 과거 기록입니다. 기록이 없다고 빈 객실을 의미하지 않습니다.' : '현재 객실 표시입니다. 예약 가능 여부는 전체 숙박 기간을 기준으로 확인해 주세요.'}</p>
      </Modal>
    </Card>
  );
}
