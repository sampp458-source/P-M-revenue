import { daycareIsBoardArrival, daycareNeedsBoardAssignment } from "./daycareBoardAssignment";
import { daycareDogNames } from "./daycareReservationPresentation";
import {GuardianMessageShortcut} from "../guardianMessages/GuardianMessageShortcut";
import {HotelRateCalculatorModal} from "./HotelRateCalculatorModal";
import {useScheduleOperationalRefresh} from './useScheduleOperationalRefresh';
import { hotelUnassignedClassificationPresentation } from "./hotelUnassignedClassificationPresentation";
import { hotelFutureUnassignedPresentation } from "./hotelFutureUnassignedPresentation";
import "../design-system-v2.css";
import "../hotel-design-v2.css";
import { HistoricalBoardWarning } from "./HotelHistoricalRoomGrid";
import { HotelOperationsWorkspace } from "./HotelOperationsWorkspace";
import { HotelAttentionQueue } from "./HotelAttentionQueue";
import { HotelDayOperationsTimeline, type HotelTimelineItem } from "./HotelDayOperationsTimeline";
import { HotelMissedCheckInRecoveryModal } from "./HotelMissedCheckInRecoveryModal";
import { needsMissedCheckInRecovery } from "./hotelMissedCheckInRecovery";
import { HotelSingleActualCheckInModal } from "./HotelSingleActualCheckInModal";
import { checkInUnassignedHotelStay } from "./hotelOperationsRepository";
import {HotelDateTransition} from './HotelDateTransition';
import { fetchHistoricalBoard, type HistoricalBoard } from './hotelHistoricalBoardRepository';
import { fetchCompletedSharedStays, type CompletedSharedStay } from "./sharedHotelHistoryRepository";
import { hotelRoomBoardDateMode, hotelRoomBoardDateCopy, PAST_ROOM_BOARD_NOTICE } from "./hotelRoomBoardDateMode";
import { CURRENT_ROOM_UNAVAILABLE, fetchCurrentHotelRoomLabel } from "./hotelCurrentPhysicalPresentation";
import {
  BedDouble,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  DoorOpen,
  Hotel,
  MoveRight,
  RotateCcw,
  Settings,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import {
  Badge,
  Button,
  Card,
  ConfirmModal,
  EmptyState,
  ErrorState,
  Field,
  Input,
  LoadingState,
  Modal,
  PageHeader,
  ResponsiveActionGroup,
  Toast,
  cn,
} from "../components/ui";
import {
  CheckInModal,
  CheckOutModal,
  CompleteCheckInModal,
  MoveRoomModal,
  PlannedCheckoutChangeModal,
  RoomAssignModal,
  RoomReassignModal,
  SettingsModal,
  canChangeCheckedInHotelPlannedCheckout,
} from "./HotelOperationsModals";
import { HotelRoomBoard, hotelRoomBoardUnassigned } from "./HotelRoomBoard";
import {
  hotelStayRoomUnassignMode,
  sharedHotelOccupancyRoomUnassignMode,
  type HotelRoomUnassignMode,
} from "./hotelRoomBoardUnassign";
import {
  canManageHotelSettings,
  canOperateHotel,
} from "./hotelOperationCapabilities";
import { OverdueDaycarePanel } from "./OverdueDaycarePanel";
import { DaycareBoardCheckInModal } from "./DaycareBoardCheckInModal";
import { DaycareOperationsPanel } from "./DaycareOperationsPanel";
import { DaycareReservationForm } from "./DaycareReservationModal";
import {
  assignDaycareRoom,
  completeDaycareCheckIn,
  fetchDaycareOperationsForDate,
  type DaycareReservation,
} from "./daycareOperationsRepository";
import {
  ExistingStaySharedRoomMergeModal,
  SharedHotelRoomModal,
  existingStaySharedRoomCandidates,
} from "./SharedHotelRoomModal";
import { LongStayOperationsPanel } from "./LongStayOperationsPanel";
import { LongStayRegistrationForm } from "./LongStayRegistrationForm";
import {
  resolveSharedRoomAssignmentAttempt,
  type SharedHotelOccupancy,
  type UnassignedSharedRoomGroup,
} from "../platform/multiDogSharedRoomContract";
import {
  sharedHotelRoomErrorMessage,
  sharedHotelRoomRepository,
} from "../platform/multiDogSharedRoomRepository";
import {
  recoverMissedHotelCheckIn,
  assignHotelRoom,
  cancelHotelReservation,
  changeRoomTypeAfterCheckIn,
  changeRoomTypeBeforeCheckIn,
  completeHotelCheckIn,
  completeHotelCheckOut,
  finalizeAndCompleteHotelCheckIn,
  finalizeAndCompleteHotelCheckOut,
  fetchHotelOperationsSnapshot,
  fetchHotelEventRoomProjections,
  type HotelEventRoomProjections,
  fetchHotelStay,
  HotelOperationsRepositoryError,
  moveHotelRoomSameType,
  reassignHotelRoomBeforeCheckIn,
  reverseHotelCheckIn,
  reverseCheckInAndUnassignHotelRoom,
  unassignHotelRoomBeforeCheckIn,
  updateHotelOperationSettings,
  updateCheckedInHotelPlannedCheckout,
  updateHotelReservation,
  type HotelOperationsSnapshot,
  type HotelReservationInput,
  type HotelStay,
} from "./hotelOperationsRepository";
import {
  activeHotelAllocation,
  currentAllocatedRoomName,
  hotelEventRoomLabel,
  hotelStayEventRoomSummary,
  formatHotelDateTime,
  formatHotelScheduleTime,
  hotelStayAssigneeIds,
  hotelStayCalendarContract,
  hotelStayDayPhase,
  hotelStayDayTitle,
  hotelStayMemo,
  hotelStayNeedsCheckInFinalization,
  hotelStayNeedsPhysicalRoomReview,
  hotelStayStatus,
  hotelStayScheduleEvent,
  hotelStayUnspecifiedState,
  isValidHotelSnapshotDate,
  matchesHotelQuickFilter,
  seoulInputParts,
  type HotelQuickFilter,
} from "./hotelOperationsUi";
import {
  ScheduleFormModal,
  createNewScheduleFromForm,
  emptyForm,
  hotelReservationInputFromForm,
  initializeHotelScheduleForm,
  resolveScheduleCreateAttempt,
  type CalendarCreateProduct,
  type ScheduleCreateAttempt,
  type ScheduleForm,
} from "./OperationsToday";
import {
  fetchCurrentOperationRole,
  fetchOperationScheduleOptions,
  seoulDateKey,
  type OperationRole,
  type OperationScheduleOptions,
} from "./operationsScheduleRepository";

type ModalName =
  | "reservation"
  | "assign"
  | "reassign"
  | "move"
  | "checkin"
  | "checkout"
  | "reverse_checkin"
  | "planned_checkout"
  | "cancel"
  | "merge_shared_room"
  | "settings"
  | null;

type PendingRoomBoardAction =
  | {
      kind: "unassign";
      stayId: string;
      mode: HotelRoomUnassignMode;
      requestId: string;
    }
  | {
      kind: "change_type";
      stayId: string;
      roomId: string;
      effectiveAt: string | null;
      useCurrentTime: boolean;
      reason: string;
    };

const emptyOptions: OperationScheduleOptions = {
  calendars: [],
  scheduleTypes: [],
  assignees: [],
  customers: [],
  dogs: [],
};

function errorMessage(error: unknown) {
  if (error instanceof HotelOperationsRepositoryError) return error.message;
  if (error instanceof Error) return error.message;
  return "호텔 운영 요청을 처리하지 못했습니다.";
}

type HotelToast = {
  message: string;
  title?: string;
  description?: string;
  tone: "success" | "error";
};

type RoomBoardUndo = {
  stayId: string;
  dogName: string;
  roomName: string;
  roomId: string | null;
  kind:
    | "unassign"
    | "assign"
    | "reassign"
    | "move"
    | "change_before"
    | "change_after";
};

function roomDropErrorToast(error: unknown): HotelToast {
  if (error instanceof HotelOperationsRepositoryError) {
    if (error.kind === "room_conflict") {
      return {
        title: "호실을 변경할 수 없습니다",
        message: error.message,
        description: error.diagnostics ? `확인 코드: ${error.diagnostics.requestId} · ${error.code ?? "UNKNOWN"}` : undefined,
        tone: "error",
      };
    }
    if (error.kind === "conflict") {
      return {
        title: "최신 상태를 다시 확인해 주세요",
        message: "다른 사용자가 먼저 변경했습니다. 카드 위치를 새로고침했습니다.",
        tone: "error",
      };
    }
    if (error.code === "PGRST202") {
      return {
        title: "서버 기능 적용이 필요합니다",
        message: error.message,
        tone: "error",
      };
    }
    if (error.kind === "unavailable") {
      return {
        title: "호실 변경 요청을 전송하지 못했습니다",
        message: "네트워크 연결을 확인한 뒤 다시 시도해 주세요. 카드 위치는 변경되지 않았습니다.",
        tone: "error",
      };
    }
  }
  return {
    title: "호실을 변경할 수 없습니다",
    message: errorMessage(error),
    tone: "error",
  };
}

function plannedCheckoutErrorToast(error: unknown): HotelToast {
  if (error instanceof HotelOperationsRepositoryError) {
    if (error.kind === "room_conflict") {
      return {
        title: "퇴실 예정일을 변경할 수 없습니다",
        message: "해당 기간에 이 객실의 다음 예약이 있어 연장할 수 없습니다.",
        tone: "error",
      };
    }
    if (error.kind === "capacity_conflict") {
      return {
        title: "퇴실 예정일을 변경할 수 없습니다",
        message: "해당 기간에 예약 가능한 객실 수가 부족합니다.",
        tone: "error",
      };
    }
    if (error.kind === "conflict") {
      return {
        title: "최신 상태를 다시 확인해 주세요",
        message: "다른 사용자가 먼저 변경했습니다. 최신 퇴실 예정 정보를 불러왔습니다.",
        tone: "error",
      };
    }
  }
  return {
    title: "퇴실 예정일을 변경할 수 없습니다",
    message: errorMessage(error),
    tone: "error",
  };
}

function requestId() {
  return crypto.randomUUID();
}

function statusTone(status: ReturnType<typeof hotelStayStatus>) {
  if (status === "퇴실 완료") return "gray" as const;
  if (status === "호실 미배정") return "amber" as const;
  if (status === "입실 완료" || status === "사용 중" || status === "객실 이동") {
    return "green" as const;
  }
  return "blue" as const;
}

export function scheduleFormFromHotelStay(stay: HotelStay): ScheduleForm {
  const capacity = stay.capacityReservation;
  const checkInSchedule = hotelStayScheduleEvent(stay, "check_in");
  const checkOutSchedule = hotelStayScheduleEvent(stay, "check_out");
  const checkIn = checkInSchedule
    ? seoulInputParts(checkInSchedule.startsAt)
    : { date: seoulDateKey(), time: "15:00" };
  const checkOut = checkOutSchedule
    ? seoulInputParts(checkOutSchedule.startsAt)
    : { date: seoulDateKey(), time: "11:00" };
  const contract = hotelStayCalendarContract(stay);
  const checkInTimeUnspecified = Boolean(checkInSchedule?.timeUnspecified);
  const checkOutTimeUnspecified = Boolean(checkOutSchedule?.timeUnspecified);
  return {
    ...emptyForm(),
    hotelScheduleMode: "reservation",
    calendarId: contract.calendarId,
    scheduleTypeId: contract.scheduleTypeId,
    date: checkIn.date,
    startTime: checkInTimeUnspecified ? "" : checkIn.time,
    endDate: checkOut.date,
    endTime: checkOut.time,
    hotelCheckOutDate: checkOut.date,
    hotelCheckOutTime: checkOutTimeUnspecified ? "" : checkOut.time,
    hotelCheckInTimeUnspecified: checkInTimeUnspecified,
    hotelCheckOutTimeUnspecified: checkOutTimeUnspecified,
    hotelRoomTypeId: capacity?.roomTypeId ?? "",
    dogIds: [stay.dogId],
    customerIds: stay.customerId ? [stay.customerId] : [],
    assigneeIds: hotelStayAssigneeIds(stay),
    title: "",
    memo: hotelStayMemo(stay),
  };
}

export function HotelOperationsPage() {
  const [rateCalculatorOpen, setRateCalculatorOpen] = useState(false);
  const { profile } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const directStayHandledRef = useRef<string | null>(null);
  const roomBoardLoadSequenceRef = useRef(0);
  const sharedGroupLoadSequenceRef = useRef(0);
  const [dateRequest, setDateRequest] = useState(() => ({date: seoulDateKey(), generation: 0}));
  const dateRequestRef = useRef(dateRequest);
  const selectedDate = dateRequest.date;
  const requestGeneration = dateRequest.generation;
  const retryGenerationRef = useRef<number | null>(null);
  const [retryInFlight, setRetryInFlight] = useState(false);
  const [completedLoadGeneration, setCompletedLoadGeneration] = useState<number | null>(null);
  const setSelectedDate = (date: string) => {
    if (date === dateRequestRef.current.date) return;
    const next = {date, generation: dateRequestRef.current.generation + 1};
    dateRequestRef.current = next;
    retryGenerationRef.current = null;
    setRetryInFlight(false);
    setDateRequest(next);
  };
  const [quickFilter, setQuickFilter] = useState<HotelQuickFilter>("all");
  const [showSupportDetails, setShowSupportDetails] = useState(false);
  const dateMode = hotelRoomBoardDateMode(selectedDate);
  const isPast = dateMode === "PAST";
  const [snapshot, setSnapshot] = useState<HotelOperationsSnapshot | null>(null);
  const [snapshotDate, setSnapshotDate] = useState<string | null>(null);
  const [snapshotGeneration, setSnapshotGeneration] = useState<number | null>(null);
  const [daycareReservations, setDaycareReservations] =
    useState<DaycareReservation[]>([]);
  const [sharedOccupancies, setSharedOccupancies] = useState<readonly SharedHotelOccupancy[]>([]);
  const [unassignedSharedGroups, setUnassignedSharedGroups] = useState<readonly UnassignedSharedRoomGroup[]>([]);
  const [unassignedSharedGroupsError, setUnassignedSharedGroupsError] = useState("");
  const [unassignedSharedGroupsLoading, setUnassignedSharedGroupsLoading] = useState(false);
  const [sharedMemberStays, setSharedMemberStays] = useState<readonly HotelStay[]>([]);
  const [selectedSharedOccupancyId, setSelectedSharedOccupancyId] = useState<string | null>(null);
  const [cancelSharedGroupId, setCancelSharedGroupId] = useState<string | null>(null);
  const [options, setOptions] = useState<OperationScheduleOptions>(emptyOptions);
  const [operationRole, setOperationRole] = useState<OperationRole | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [selectedStayId, setSelectedStayId] = useState<string | null>(null);
  const [detail, setDetail] = useState<HotelStay | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [currentRoomResult, setCurrentRoomResult] = useState<{ stay: HotelStay; label: string } | null>(null);
  useEffect(() => {
    if (!detail || detail.checkedOutAt || detail.archivedAt) return;
    let cancelled = false;
    void fetchCurrentHotelRoomLabel(detail.id).then(label => {
      if (!cancelled) setCurrentRoomResult({ stay: detail, label });
    });
    return () => { cancelled = true; };
  }, [detail]);
  const currentRoomLabel = currentRoomResult?.stay === detail ? currentRoomResult?.label : undefined;

  const [sharedReads, setSharedReads] = useState<{snapshot: HotelOperationsSnapshot; date: string; completed: CompletedSharedStay[]; history?: HistoricalBoard; error?: string; historyError?: string} | null>(null);
  useEffect(() => {
    if (!snapshot || snapshotDate !== selectedDate || snapshotGeneration !== requestGeneration || requestGeneration !== dateRequestRef.current.generation) return;
    let cancelled = false;
    void Promise.allSettled([fetchCompletedSharedStays(selectedDate), isPast ? fetchHistoricalBoard(selectedDate) : Promise.resolve(undefined)]).then(([completed, history]) => {
      if (!cancelled && requestGeneration === dateRequestRef.current.generation) setSharedReads({snapshot,date:selectedDate,completed:completed.status === 'fulfilled' ? completed.value : [],error:completed.status === 'rejected' ? '완료된 함께 투숙 기록을 확인하지 못했습니다.' : undefined,history:history.status === 'fulfilled' ? history.value : undefined,historyError:history.status === 'rejected' ? '선택일 실제 객실 기록을 확인하지 못했습니다.' : undefined});
    });
    return () => {cancelled = true;};
  }, [snapshot,snapshotDate,snapshotGeneration,requestGeneration,selectedDate,isPast]);
  const currentSharedReads = snapshotGeneration === requestGeneration && snapshotDate === selectedDate && sharedReads?.snapshot === snapshot && sharedReads?.date === selectedDate ? sharedReads : null;
  const projectionStays = useMemo(() => [
    ...(snapshot?.stays ?? []), ...(snapshot?.unassignedFuture ?? []),
    ...sharedMemberStays, ...(currentSharedReads?.completed ?? []), ...(detail ? [detail] : []),
  ], [snapshot, sharedMemberStays, detail, currentSharedReads]);
  const [eventRoomResult, setEventRoomResult] = useState<{
    stays: typeof projectionStays;
    projections: HotelEventRoomProjections;
  } | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (!currentSharedReads || requestGeneration !== dateRequestRef.current.generation) return;
    void fetchHotelEventRoomProjections(projectionStays).then((projections) => {
      if (!cancelled && requestGeneration === dateRequestRef.current.generation) setEventRoomResult({ stays: projectionStays, projections });
    });
    return () => { cancelled = true; };
  }, [projectionStays, currentSharedReads, requestGeneration]);
  // Never display an earlier snapshot's event result while a fresh batch is pending.
  const eventRoomProjections = eventRoomResult?.stays === projectionStays
    ? eventRoomResult.projections : undefined;

  const [modal, setModal] = useState<ModalName>(null);
  const [calendarCreateProduct, setCalendarCreateProduct] = useState<CalendarCreateProduct | null>(null);
  const reservationFormVersionRef = useRef(0);
  const [longStayContractRevision, setLongStayContractRevision] = useState(0);
  const [processing, setProcessing] = useState(false);
  const createAttemptRef = useRef<ScheduleCreateAttempt | null>(null);
  const createInFlightRef = useRef(false);
  const [processingStayId, setProcessingStayId] = useState<string | null>(null);
  const [pendingRoomBoardAction, setPendingRoomBoardAction] =
    useState<PendingRoomBoardAction | null>(null);
  const [pendingSharedRoomUnassign, setPendingSharedRoomUnassign] = useState<{
    occupancyId: string;
    expectedVersion: number;
    mode: HotelRoomUnassignMode;
    requestId: string;
  } | null>(null);
  const [scheduleForm, setScheduleForm] = useState<ScheduleForm>(() =>
    emptyForm(),
  );
  const [titleManuallyEdited, setTitleManuallyEdited] = useState(false);
  const [formError, setFormError] = useState("");
  const [roomTypeChangeConfirmationOpen, setRoomTypeChangeConfirmationOpen] =
    useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [reverseCheckInReason, setReverseCheckInReason] = useState("");
  const reverseCheckInRequestIdRef = useRef<string | null>(null);
  const [toast, setToast] = useState<HotelToast | null>(null);
  const [roomBoardUndo, setRoomBoardUndo] = useState<RoomBoardUndo | null>(
    null,
  );
  const roomBoardUndoTimerRef = useRef<number | null>(null);
  const latestRoomBoardStayRef = useRef<Map<string, HotelStay>>(new Map());
  const roomBoardInFlightRef = useRef<Set<string>>(new Set());
  const sharedGroupDropInFlightRef = useRef<Set<string>>(new Set());
  const sharedGroupDropAttemptRef = useRef<Map<string, { roomId: string; requestId: string }>>(new Map());
  const sharedGroupCancelAttemptRef = useRef<Map<string, string>>(new Map());

  const rememberLatestRoomBoardStay = useCallback((stay: HotelStay) => {
    const remembered = latestRoomBoardStayRef.current.get(stay.id);
    if (!remembered || stay.version >= remembered.version) {
      latestRoomBoardStayRef.current.set(stay.id, stay);
    }
  }, []);

  const clearRoomBoardUndo = useCallback(() => {
    if (roomBoardUndoTimerRef.current) {
      window.clearTimeout(roomBoardUndoTimerRef.current);
      roomBoardUndoTimerRef.current = null;
    }
    setRoomBoardUndo(null);
  }, []);

  const offerRoomBoardUndo = useCallback((undo: RoomBoardUndo) => {
    if (roomBoardUndoTimerRef.current) {
      window.clearTimeout(roomBoardUndoTimerRef.current);
    }
    setRoomBoardUndo(undo);
    roomBoardUndoTimerRef.current = window.setTimeout(() => {
      setRoomBoardUndo(null);
      roomBoardUndoTimerRef.current = null;
    }, 5000);
  }, []);

  useEffect(
    () => () => {
      if (roomBoardUndoTimerRef.current) {
        window.clearTimeout(roomBoardUndoTimerRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    latestRoomBoardStayRef.current.clear();
  }, [selectedDate]);

  useEffect(() => {
    [...(snapshot?.stays ?? []), ...(snapshot?.unassignedFuture ?? [])].forEach(
      rememberLatestRoomBoardStay,
    );
  }, [rememberLatestRoomBoardStay, snapshot]);

  const loadSharedMemberStays = useCallback(async (occupancies: readonly SharedHotelOccupancy[]) => {
    const stayIds = [...new Set(occupancies.flatMap((occupancy) =>
      occupancy.members.map((member) => member.hotelStayId),
    ))];
    return Promise.all(stayIds.map((stayId) => fetchHotelStay(stayId)));
  }, []);

  const loadUnassignedSharedGroups = useCallback(async (date: string) => {
    const loadSequence = ++sharedGroupLoadSequenceRef.current;
    setUnassignedSharedGroups([]);
    setUnassignedSharedGroupsError("");
    setUnassignedSharedGroupsLoading(true);
    try {
      const [selected, future] = await Promise.allSettled([
        sharedHotelRoomRepository.listUnassigned(date),
        date < seoulDateKey() ? Promise.resolve([]) : sharedHotelRoomRepository.listFutureUnassigned(date),
      ]);
      if (loadSequence !== sharedGroupLoadSequenceRef.current) return;
      setUnassignedSharedGroups([
        ...(selected.status === "fulfilled" ? selected.value : []),
        ...(future.status === "fulfilled" ? future.value : []),
      ]);
      if (selected.status === "rejected" || future.status === "rejected") {
        setUnassignedSharedGroupsError(
          selected.status === "rejected"
            ? "함께 투숙 미배정 예약을 모두 불러오지 못했습니다."
            : "향후 함께 투숙 미배정 예약을 불러오지 못했습니다.",
        );
      }
    } finally {
      if (loadSequence === sharedGroupLoadSequenceRef.current) {
        setUnassignedSharedGroupsLoading(false);
      }
    }
  }, []);

  const loadSnapshot = useCallback(async (date: string) => {
    if (!isValidHotelSnapshotDate(date)) return null;
    const generation = dateRequestRef.current.generation;
    const [value, shared, daycare] = await Promise.all([
      fetchHotelOperationsSnapshot(date),
      sharedHotelRoomRepository.listForDate(date),
      fetchDaycareOperationsForDate(date),
    ]);
    const memberStays = await loadSharedMemberStays(shared);
    if (generation !== dateRequestRef.current.generation || date !== dateRequestRef.current.date) return value;
    setSnapshot(value);
    setSnapshotDate(date);
    setSnapshotGeneration(generation);
    setSharedOccupancies(shared);
    setSharedMemberStays(memberStays);
    setDaycareReservations(daycare);
    await loadUnassignedSharedGroups(date);
    return value;
  }, [loadSharedMemberStays, loadUnassignedSharedGroups]);

  const loadPage = useCallback(async () => {
    if (!profile || !isValidHotelSnapshotDate(selectedDate)) return;
    const loadSequence = ++roomBoardLoadSequenceRef.current;
    setLoading(true);
    setLoadError("");
    void loadUnassignedSharedGroups(selectedDate);
    try {
      const [nextSnapshot, nextShared, nextDaycare, nextOptions, nextRole] = await Promise.all([
        fetchHotelOperationsSnapshot(selectedDate),
        sharedHotelRoomRepository.listForDate(selectedDate),
        fetchDaycareOperationsForDate(selectedDate),
        fetchOperationScheduleOptions(),
        fetchCurrentOperationRole(profile.id),
      ]);
      const nextSharedMemberStays = await loadSharedMemberStays(nextShared);
      if (loadSequence !== roomBoardLoadSequenceRef.current || requestGeneration !== dateRequestRef.current.generation) return;
      setSnapshot(nextSnapshot);
      setSnapshotDate(selectedDate);
      setSnapshotGeneration(requestGeneration);
      setSharedOccupancies(nextShared);
      setSharedMemberStays(nextSharedMemberStays);
      setDaycareReservations(nextDaycare);
      setOptions(nextOptions);
      setOperationRole(nextRole);
    } catch (error) {
      if (loadSequence === roomBoardLoadSequenceRef.current && requestGeneration === dateRequestRef.current.generation) {
        setLoadError(errorMessage(error));
      }
    } finally {
      if (loadSequence === roomBoardLoadSequenceRef.current && requestGeneration === dateRequestRef.current.generation) {
        setLoading(false);
        setCompletedLoadGeneration(requestGeneration);
      }
    }
  }, [loadSharedMemberStays, loadUnassignedSharedGroups, profile, selectedDate, requestGeneration]);

  useScheduleOperationalRefresh(loadPage);

  useEffect(() => {
    void loadPage();
  }, [loadPage]);

  useEffect(() => {
    const stayId = searchParams.get("stayId");
    if (!stayId || loading || !snapshot || directStayHandledRef.current === stayId) {
      return;
    }
    directStayHandledRef.current = stayId;
    setSelectedStayId(stayId);
    setDetailLoading(true);
    void fetchHotelStay(stayId)
      .then((stay) => {
        setDetail(stay);
        const nextParams = new URLSearchParams(searchParams);
        const mode = nextParams.get("mode");
        nextParams.delete("stayId");
        nextParams.delete("mode");
        setSearchParams(nextParams, { replace: true });
        if (mode === "edit") {
          if (stay.archivedAt || stay.checkedInAt || stay.checkedOutAt) {
            setToast({
              message: "현재 상태에서는 예약을 수정할 수 없어 상세 정보로 열었습니다.",
              tone: "error",
            });
            return;
          }
          reservationFormVersionRef.current += 1;
          setCalendarCreateProduct(null);
          setScheduleForm(scheduleFormFromHotelStay(stay));
          setTitleManuallyEdited(true);
          setFormError("");
          setModal("reservation");
        }
      })
      .catch((error) => {
        setSelectedStayId(null);
        setDetail(null);
        setToast({ message: errorMessage(error), tone: "error" });
      })
      .finally(() => setDetailLoading(false));
  }, [loading, searchParams, setSearchParams, snapshot]);

  const openStay = async (stayId: string) => {
    setSelectedStayId(stayId);
    setDetailLoading(true);
    try {
      setDetail(await fetchHotelStay(stayId));
    } catch (error) {
      if (
        error instanceof HotelOperationsRepositoryError &&
        error.kind === "conflict" &&
        detail
      ) {
        try {
          const [latestStay] = await Promise.all([
            fetchHotelStay(detail.id),
            loadSnapshot(selectedDate),
          ]);
          setDetail(latestStay);
        } catch {
          // 원래 충돌 안내를 유지하고 사용자가 재시도할 수 있게 Modal을 닫지 않는다.
        }
      }
      setToast({ message: errorMessage(error), tone: "error" });
      setSelectedStayId(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const closeDetail = () => {
    if (processing) return;
    setSelectedStayId(null);
    setDetail(null);
  };

  const refreshAfterMutation = async (
    stayId: string,
    successMessage: string,
  ) => {
    const latestStay = await fetchHotelStay(stayId);
    setDetail(latestStay);
    await loadSnapshot(selectedDate);
    setToast({ message: successMessage, tone: "success" });
    setModal(null);
  };

  const runStayMutation = async (
    action: () => Promise<HotelStay>,
    successMessage: string,
    closeDetailAfter = false,
  ): Promise<boolean> => {
    if (isPast) return false;
    clearRoomBoardUndo();
    setProcessing(true);
    try {
      const result = await action();
      await refreshAfterMutation(result.id, successMessage);
      if (closeDetailAfter) {
        setSelectedStayId(null);
        setDetail(null);
      }
      return true;
    } catch (error) {
      setToast({ message: errorMessage(error), tone: "error" });
      return false;
    } finally {
      setProcessing(false);
    }
  };

  const changePlannedCheckout = async (
    stay: HotelStay,
    checkOutDate: string,
    checkOutTime: string | null,
    timeUnspecified: boolean,
  ) => {
    if (isPast) return false;
    setProcessing(true);
    try {
      const result = await updateCheckedInHotelPlannedCheckout(
        stay.id,
        stay.version,
        checkOutDate,
        checkOutTime,
        timeUnspecified,
        requestId(),
      );
      await refreshAfterMutation(result.id, "퇴실 예정일을 변경했습니다.");
      return true;
    } catch (error) {
      if (
        error instanceof HotelOperationsRepositoryError &&
        error.kind === "conflict"
      ) {
        const latestStay = await fetchHotelStay(stay.id).catch(() => null);
        if (latestStay) setDetail(latestStay);
        await loadSnapshot(selectedDate).catch(() => null);
      }
      setToast(plannedCheckoutErrorToast(error));
      return false;
    } finally {
      setProcessing(false);
    }
  };

  const openNewSchedule = () => {
    reservationFormVersionRef.current += 1;
    createAttemptRef.current = null;
    createInFlightRef.current = false;
    const initial = emptyForm();
    initial.date = selectedDate;
    initial.endDate = selectedDate;
    initial.assigneeIds = profile?.id ? [profile.id] : [];
    setScheduleForm(initializeHotelScheduleForm(initial, options, snapshot!));
    setCalendarCreateProduct("hotel");
    setTitleManuallyEdited(false);
    setFormError("");
    setDetail(null);
    setModal("reservation");
  };

  const openReservationEdit = () => {
    if (!detail) return;
    reservationFormVersionRef.current += 1;
    setCalendarCreateProduct(null);
    setScheduleForm(scheduleFormFromHotelStay(detail));
    setTitleManuallyEdited(true);
    setFormError("");
    setModal("reservation");
  };

  const updateReservation = (
    input: HotelReservationInput,
    roomTypeChanged = false,
  ) => {
    if (!detail) return;
    setRoomTypeChangeConfirmationOpen(false);
    void runStayMutation(
      () =>
        updateHotelReservation(
          detail.id,
          detail.version,
          input,
          requestId(),
        ),
      roomTypeChanged
        ? "호텔 예약을 수정했습니다. 새 객실 유형에 맞는 호실을 배정해 주세요."
        : "호텔 예약을 수정했습니다.",
    );
  };

  const saveReservation = (event: FormEvent) => {
    if (isPast) return;
    event.preventDefault();
    setFormError("");
    if (!detail) {
      if (createInFlightRef.current) return;
      const attempt = resolveScheduleCreateAttempt(
        createAttemptRef.current,
        scheduleForm,
      );
      createAttemptRef.current = attempt;
      createInFlightRef.current = true;
      setProcessing(true);
      void createNewScheduleFromForm(
        scheduleForm,
        options,
        snapshot,
        attempt.requestId,
      )
        .then(async (created) => {
          if (created.kind === "hotel") {
            await refreshAfterMutation(
              created.hotelStayId,
              "호텔 예약과 입·퇴실 일정을 등록했습니다.",
            );
            setDetail(null);
            createAttemptRef.current = null;
          } else {
            setToast({ message: "새 일정을 등록했습니다.", tone: "success" });
            setModal(null);
          }
        })
        .catch((error) =>
          setFormError(
            error instanceof Error
              ? error.message
              : "일정을 저장하지 못했습니다.",
          ),
        )
        .finally(() => {
          createInFlightRef.current = false;
          setProcessing(false);
        });
      return;
    }
    const prepared = hotelReservationInputFromForm(
      scheduleForm,
      options,
      snapshot,
    );
    if (!prepared.input) {
      setFormError(prepared.error);
      return;
    }
    if (detail) {
      const allocation = activeHotelAllocation(detail);
      const roomTypeChanged =
        detail.capacityReservation?.roomTypeId !== prepared.input.roomTypeId;
      if (allocation && roomTypeChanged) {
        setRoomTypeChangeConfirmationOpen(true);
        return;
      }
      updateReservation(prepared.input, roomTypeChanged);
      return;
    }
  };

  const allSnapshotStays = () => {
    const current = [
      ...(snapshot?.stays ?? []),
      ...(snapshot?.unassignedFuture ?? []),
    ];
    return current.map((stay) => {
      const remembered = latestRoomBoardStayRef.current.get(stay.id);
      return remembered && remembered.version >= stay.version
        ? remembered
        : stay;
    });
  };

  const currentRoomBoardStay = (stayId: string) =>
    allSnapshotStays().find((row) => row.id === stayId) ?? null;

  const refreshRoomBoardStay = async (
    stayId: string,
    returnedStay?: HotelStay,
  ) => {
    if (returnedStay) rememberLatestRoomBoardStay(returnedStay);
    const latestStay = await fetchHotelStay(stayId);
    rememberLatestRoomBoardStay(latestStay);
    await loadSnapshot(selectedDate);
    if (detail?.id === stayId) setDetail(latestStay);
    return latestStay;
  };

  const refreshRoomBoardAfterFailure = async (stayId: string) => {
    const latestStay = await fetchHotelStay(stayId).catch(() => null);
    if (latestStay) {
      rememberLatestRoomBoardStay(latestStay);
      if (detail?.id === stayId) setDetail(latestStay);
    }
    await loadSnapshot(selectedDate);
  };

  const executeRoomBoardAction = async (
    stay: HotelStay,
    action: () => Promise<HotelStay>,
    success: HotelToast,
    afterSuccess?: (latestStay: HotelStay) => void,
  ) => {
    if (roomBoardInFlightRef.current.has(stay.id)) return;
    roomBoardInFlightRef.current.add(stay.id);
    clearRoomBoardUndo();
    setProcessing(true);
    setProcessingStayId(stay.id);
    try {
      const returnedStay = await action();
      rememberLatestRoomBoardStay(returnedStay);
      const latestStay = await refreshRoomBoardStay(stay.id, returnedStay);
      setToast(success);
      setModal(null);
      setPendingRoomBoardAction(null);
      afterSuccess?.(latestStay);
    } catch (error) {
      await refreshRoomBoardAfterFailure(stay.id).catch(() => undefined);
      setToast(roomDropErrorToast(error));
    } finally {
      roomBoardInFlightRef.current.delete(stay.id);
      setProcessing(false);
      setProcessingStayId(null);
    }
  };

  const dropStayOnRoom = (
    stayId: string,
    roomId: string,
    requiresRoomTypeChange = false,
  ) => {
    if (isPast) return;
    const stay = currentRoomBoardStay(stayId);
    const room = snapshot?.rooms.find((row) => row.id === roomId);
    if (
      !stay ||
      !room ||
      processing ||
      roomBoardInFlightRef.current.has(stayId)
    ) {
      return;
    }
    if (
      requiresRoomTypeChange ||
      stay.capacityReservation?.roomTypeId !== room.roomTypeId
    ) {
      if (!activeHotelAllocation(stay)) return;
      setPendingRoomBoardAction({
        kind: "change_type",
        stayId,
        roomId,
        effectiveAt: null,
        useCurrentTime: Boolean(stay.checkedInAt),
        reason: "",
      });
      return;
    }
    const allocation = activeHotelAllocation(stay);
    if (allocation?.roomId === roomId) return;
    const previousRoomId = allocation?.roomId ?? null;
    const previousRoomName = allocation?.roomName ?? "호실 미배정";
    const operationRequestId = requestId();
    const action = !allocation
      ? () => assignHotelRoom(stay.id, stay.version, roomId, "Room Board 드래그 배정", operationRequestId)
      : stay.checkedInAt
        ? () => moveHotelRoomSameType(stay.id, stay.version, roomId, new Date().toISOString(), "Room Board 드래그 이동", operationRequestId, allocation?.id)
        : () => reassignHotelRoomBeforeCheckIn(stay.id, stay.version, roomId, "Room Board 드래그 재배정", operationRequestId);
    void executeRoomBoardAction(
      stay,
      action,
      {
        title: `${stay.dogName} · ${room.name}`,
        message: allocation ? "호실을 변경했습니다." : "호실을 배정했습니다.",
        tone: "success",
      },
      (latestStay) => {
        offerRoomBoardUndo({
          stayId: latestStay.id,
          dogName: latestStay.dogName,
          roomName: previousRoomName,
          roomId: previousRoomId,
          kind: !allocation
            ? "unassign"
            : stay.checkedInAt
              ? "move"
              : "reassign",
        });
      },
    );
  };

  const [boardDaycareEntry, setBoardDaycareEntry] = useState<{ id: string; generation: number } | null>(null);
  const daycareAssignmentAttempt = useRef<{ key: string; id: ReturnType<typeof requestId> } | null>(null);
  const daycareAssignmentInFlight = useRef(false);
  const dropDaycareOnRoom = (candidate: DaycareReservation, roomId: string) => {
    const booking = daycareReservations.find(item => item.operationScheduleId === candidate.operationScheduleId);
    const room = snapshot?.rooms.find(item => item.id === roomId && item.isActive);
    if (isPast || !presentationReady || processing || daycareAssignmentInFlight.current || !booking || !room
      || booking.version !== candidate.version || !daycareNeedsBoardAssignment(booking, selectedDate)
      || room.roomTypeId !== booking.roomTypeId || (booking.dogs?.length === 2 && room.roomTypeCode.trim().toUpperCase() !== "DELUXE")) return;
    const key = `${booking.operationScheduleId}:${booking.version}:${roomId}`;
    if (daycareAssignmentAttempt.current?.key !== key) daycareAssignmentAttempt.current = { key, id: requestId() };
    const attempt = daycareAssignmentAttempt.current;
    const generation = dateRequestRef.current.generation;
    daycareAssignmentInFlight.current = true;
    setProcessing(true);
    void (async () => {
      try {
        await assignDaycareRoom(booking.operationScheduleId, booking.version, roomId, "객실 배치도에서 데이케어 배정", attempt.id);
        daycareAssignmentAttempt.current = null;
        if (selectedDate === seoulDateKey() && generation === dateRequestRef.current.generation) {
          setBoardDaycareEntry({ id: booking.operationScheduleId, generation });
        }
        setToast({ tone: "success", title: daycareDogNames(booking), message: `${room.name}에 데이케어 객실을 배정했습니다.` });
      } catch (error) {
        setToast({ tone: "error", message: error instanceof Error ? error.message : "데이케어 객실을 배정하지 못했습니다." });
      } finally {
        try { await loadSnapshot(selectedDate); }
        catch { setToast({ tone: "error", message: "객실 현황을 새로고침해 배정 결과를 확인해 주세요." }); }
        daycareAssignmentInFlight.current = false;
        setProcessing(false);
      }
    })();
  };

  const dropSharedGroupOnRoom = (sharedRoomGroupId: string, roomId: string) => {
    if (isPast) return;
    const group = unassignedSharedGroups.find(
      (item) => item.sharedRoomGroupId === sharedRoomGroupId,
    );
    const room = snapshot?.rooms.find((item) => item.id === roomId);
    if (!group || !room || processing || sharedGroupDropInFlightRef.current.has(sharedRoomGroupId)) {
      return;
    }
    if (
      room.roomTypeCode.trim().toUpperCase() !== "DELUXE" ||
      room.roomTypeId !== group.roomTypeId
    ) {
      setToast({
        tone: "error",
        message: "같은 객실 투숙은 디럭스 객실에만 배정할 수 있습니다.",
      });
      return;
    }
    const attempt = resolveSharedRoomAssignmentAttempt(
      sharedGroupDropAttemptRef.current.get(sharedRoomGroupId),
      roomId,
      requestId,
    );
    sharedGroupDropAttemptRef.current.set(sharedRoomGroupId, attempt);
    sharedGroupDropInFlightRef.current.add(sharedRoomGroupId);
    setProcessing(true);
    void (async () => {
      try {
        await sharedHotelRoomRepository.create(
          sharedRoomGroupId,
          roomId,
          attempt.requestId,
        );
        sharedGroupDropAttemptRef.current.delete(sharedRoomGroupId);
        await loadSnapshot(selectedDate);
        setToast({
          tone: "success",
          title: group.dogMembers.map((member) => member.dogName).join(" · "),
          message: `${room.name}에 함께 투숙하도록 배정했습니다.`,
        });
      } catch (error) {
        await loadSnapshot(selectedDate).catch(() => undefined);
        setToast({
          tone: "error",
          message: sharedHotelRoomErrorMessage(error),
        });
      } finally {
        sharedGroupDropInFlightRef.current.delete(sharedRoomGroupId);
        setProcessing(false);
      }
    })();
  };

  const cancelSharedGroup = () => {
    if (isPast) return;
    const group = unassignedSharedGroups.find((item) => item.sharedRoomGroupId === cancelSharedGroupId);
    if (!group || processing) return;
    const operationRequestId = sharedGroupCancelAttemptRef.current.get(group.sharedRoomGroupId) ?? requestId();
    sharedGroupCancelAttemptRef.current.set(group.sharedRoomGroupId, operationRequestId);
    setProcessing(true);
    void sharedHotelRoomRepository.cancel(
      group.sharedRoomGroupId,
      group.version,
      "함께 투숙 예약 취소",
      operationRequestId,
    ).then(async () => {
      sharedGroupCancelAttemptRef.current.delete(group.sharedRoomGroupId);
      setCancelSharedGroupId(null);
      await loadSnapshot(selectedDate);
      setToast({ tone: "success", message: "함께 투숙 예약을 취소했습니다." });
    }).catch((error) => {
      setToast({ tone: "error", message: sharedHotelRoomErrorMessage(error) });
    }).finally(() => setProcessing(false));
  };

  const requestUnassignRoom = (stayId: string) => {
    if (isPast) return;
    const stay = currentRoomBoardStay(stayId);
    const mode = stay ? hotelStayRoomUnassignMode(stay) : null;
    if (
      !stay ||
      !mode ||
      (mode === "reverse_check_in_and_unassign" && !isHotelOperator) ||
      processing ||
      roomBoardInFlightRef.current.has(stayId)
    ) {
      return;
    }
    setPendingRoomBoardAction({ kind: "unassign", stayId, mode, requestId: requestId() });
  };

  const requestUnassignSharedOccupancy = (
    occupancyId: string,
    expectedVersion: number,
  ) => {
    if (isPast) return;
    const occupancy = sharedOccupancies.find((item) => item.id === occupancyId);
    const staysById = new Map(sharedMemberStays.map((stay) => [stay.id, stay]));
    const mode = occupancy ? sharedHotelOccupancyRoomUnassignMode(occupancy, staysById) : null;
    if (
      !occupancy ||
      occupancy.version !== expectedVersion ||
      processing ||
      !mode ||
      (mode === "reverse_check_in_and_unassign" && !isHotelOperator)
    ) {
      return;
    }
    setPendingSharedRoomUnassign({
      occupancyId,
      expectedVersion,
      mode,
      requestId: requestId(),
    });
  };

  const confirmSharedRoomUnassign = () => {
    if (isPast) return;
    if (!pendingSharedRoomUnassign || processing) return;
    const occupancy = sharedOccupancies.find(
      (item) => item.id === pendingSharedRoomUnassign.occupancyId,
    );
    const staysById = new Map(sharedMemberStays.map((stay) => [stay.id, stay]));
    const mode = occupancy ? sharedHotelOccupancyRoomUnassignMode(occupancy, staysById) : null;
    if (
      !occupancy ||
      occupancy.version !== pendingSharedRoomUnassign.expectedVersion ||
      !mode ||
      mode !== pendingSharedRoomUnassign.mode ||
      (mode === "reverse_check_in_and_unassign" && !isHotelOperator)
    ) {
      setPendingSharedRoomUnassign(null);
      setToast({
        tone: "error",
        message: "최신 객실 상태를 다시 확인해 주세요.",
      });
      void loadSnapshot(selectedDate);
      return;
    }
    setProcessing(true);
    const action = mode === "reverse_check_in_and_unassign"
      ? sharedHotelRoomRepository.reverseCheckInAndUnassign
      : sharedHotelRoomRepository.unassign;
    void action(
      occupancy.id,
      occupancy.version,
      "Room Board 공유 객실 배정 해제",
      pendingSharedRoomUnassign.requestId,
    ).then(async () => {
      setPendingSharedRoomUnassign(null);
      setSelectedSharedOccupancyId(null);
      await loadSnapshot(selectedDate);
      setToast({
        tone: "success",
        message: "객실 배정을 해제했습니다. 예약은 미배정 상태로 유지됩니다.",
      });
    }).catch(async (error) => {
      await loadSnapshot(selectedDate).catch(() => undefined);
      setToast({ tone: "error", message: sharedHotelRoomErrorMessage(error) });
    }).finally(() => setProcessing(false));
  };

  const confirmPendingRoomBoardAction = () => {
    if (isPast) return;
    if (!pendingRoomBoardAction || processing || !snapshot) return;
    const stay = currentRoomBoardStay(pendingRoomBoardAction.stayId);
    if (!stay) return;
    if (pendingRoomBoardAction.kind === "unassign") {
      const mode = hotelStayRoomUnassignMode(stay);
      if (
        !mode ||
        mode !== pendingRoomBoardAction.mode ||
        (mode === "reverse_check_in_and_unassign" && !isHotelOperator)
      ) {
        setPendingRoomBoardAction(null);
        setToast({
          tone: "error",
          message: "최신 객실 상태를 다시 확인해 주세요.",
        });
        void loadSnapshot(selectedDate);
        return;
      }
      const previousAllocation = activeHotelAllocation(stay);
      const previousRoom = previousAllocation?.roomName ?? "현재 호실";
      void executeRoomBoardAction(
        stay,
        () =>
          (mode === "reverse_check_in_and_unassign"
            ? reverseCheckInAndUnassignHotelRoom
            : unassignHotelRoomBeforeCheckIn)(
            stay.id,
            stay.version,
            mode === "reverse_check_in_and_unassign"
              ? "Room Board 입실 완료 취소 및 호실 배정 해제"
              : "Room Board 호실 배정 해제",
            pendingRoomBoardAction.requestId,
          ),
        {
          title: `${stay.dogName} · 호실 미배정`,
          message: `${previousRoom} 배정을 해제했습니다. 객실 유형 예약은 유지됩니다.`,
          tone: "success",
        },
        mode === "pre_check_in" ? (latestStay) =>
          offerRoomBoardUndo({
            stayId: latestStay.id,
            dogName: latestStay.dogName,
            roomName: previousRoom,
            roomId: previousAllocation?.roomId ?? null,
            kind: "assign",
          }) : undefined,
      );
      return;
    }
    const room = snapshot.rooms.find(
      (row) => row.id === pendingRoomBoardAction.roomId,
    );
    if (!room) return;
    const effectiveAt = pendingRoomBoardAction.useCurrentTime
      ? new Date().toISOString()
      : pendingRoomBoardAction.effectiveAt;
    const previousAllocation = activeHotelAllocation(stay);
    const previousRoomName = previousAllocation?.roomName ?? "이전 호실";
    const operationRequestId = requestId();
    void executeRoomBoardAction(
      stay,
      () =>
        effectiveAt
          ? changeRoomTypeAfterCheckIn(
              stay.id,
              stay.version,
              room.id,
              effectiveAt,
              pendingRoomBoardAction.reason || "Room Board 객실 유형 변경 및 이동",
              operationRequestId,
            )
          : changeRoomTypeBeforeCheckIn(
              stay.id,
              stay.version,
              room.id,
              pendingRoomBoardAction.reason || "Room Board 객실 유형 변경 및 배정",
              operationRequestId,
            ),
      {
        title: `${stay.dogName} · ${room.name}`,
        message: `${room.roomTypeCode} 유형으로 변경하고 호실을 배정했습니다.`,
        tone: "success",
      },
      (latestStay) =>
        offerRoomBoardUndo({
          stayId: latestStay.id,
          dogName: latestStay.dogName,
          roomName: previousRoomName,
          roomId: previousAllocation?.roomId ?? null,
          kind: effectiveAt ? "change_after" : "change_before",
        }),
    );
  };

  const undoLastRoomBoardDrop = async () => {
    if (isPast) return;
    const undo = roomBoardUndo;
    if (!undo || processing) return;
    clearRoomBoardUndo();
    setModal(null);
    try {
      const latestStay = await fetchHotelStay(undo.stayId);
      if (!undo.roomId && undo.kind !== "unassign") {
        throw new Error("되돌릴 이전 호실을 확인할 수 없습니다.");
      }
      const action =
        undo.kind === "unassign"
          ? () =>
              unassignHotelRoomBeforeCheckIn(
                latestStay.id,
                latestStay.version,
                "Room Board 직전 배정 취소",
                requestId(),
              )
          : undo.kind === "assign"
            ? () =>
                assignHotelRoom(
                  latestStay.id,
                  latestStay.version,
                  undo.roomId!,
                  "Room Board 배정 해제 되돌리기",
                  requestId(),
                )
            : undo.kind === "reassign"
              ? () =>
                  reassignHotelRoomBeforeCheckIn(
                    latestStay.id,
                    latestStay.version,
                    undo.roomId!,
                    "Room Board 재배정 되돌리기",
                    requestId(),
                  )
              : undo.kind === "move"
                ? () =>
                    moveHotelRoomSameType(
                      latestStay.id,
                      latestStay.version,
                      undo.roomId!,
                      new Date().toISOString(),
                      "Room Board 호실 이동 되돌리기",
                      requestId(),
                      activeHotelAllocation(latestStay)?.id,
                    )
                : undo.kind === "change_before"
                  ? () =>
                      changeRoomTypeBeforeCheckIn(
                        latestStay.id,
                        latestStay.version,
                        undo.roomId!,
                        "Room Board 객실 유형 변경 되돌리기",
                        requestId(),
                      )
                  : () =>
                      changeRoomTypeAfterCheckIn(
                        latestStay.id,
                        latestStay.version,
                        undo.roomId!,
                        new Date().toISOString(),
                        "Room Board 객실 유형 이동 되돌리기",
                        requestId(),
                      );
      await executeRoomBoardAction(latestStay, action, {
        title: `${undo.dogName} · ${undo.roomName}`,
        message: "직전 호실 배정을 되돌렸습니다.",
        tone: "success",
      });
    } catch (error) {
      await loadSnapshot(selectedDate).catch(() => undefined);
      setToast(roomDropErrorToast(error));
    }
  };

  const stays = useMemo(() => snapshot?.stays ?? [], [snapshot?.stays]);
  const filterCounts = useMemo(
    () => ({
      all: stays.length,
      check_in: stays.filter((stay) =>
        matchesHotelQuickFilter(stay, selectedDate, "check_in"),
      ).length,
      in_house: stays.filter((stay) =>
        matchesHotelQuickFilter(stay, selectedDate, "in_house"),
      ).length,
      check_out: stays.filter((stay) =>
        matchesHotelQuickFilter(stay, selectedDate, "check_out"),
      ).length,
    }),
    [selectedDate, stays],
  );
  const filteredStays = useMemo(
    () =>
      stays.filter((stay) =>
        matchesHotelQuickFilter(stay, selectedDate, quickFilter),
      ),
    [quickFilter, selectedDate, stays],
  );
  const selectedDateIsToday = selectedDate === seoulDateKey();
  const isHotelOperator = canOperateHotel(operationRole);
  const isHotelSettingsManager = canManageHotelSettings(operationRole);
  const showScheduleProductChooser = !detail && isHotelOperator;
  const reservationFormVersion = reservationFormVersionRef.current;
  const closeReservationForm = () => {
    // A submitted embedded form can finish after another draft is open.
    if (processing || reservationFormVersion !== reservationFormVersionRef.current) return;
    reservationFormVersionRef.current += 1;
    createAttemptRef.current = null;
    createInFlightRef.current = false;
    setRoomTypeChangeConfirmationOpen(false);
    setCalendarCreateProduct(null);
    setModal(null);
  };
  const changeScheduleProduct = (product: CalendarCreateProduct | null) => {
    if (processing || product === calendarCreateProduct || (product === "long-stay" && !isHotelSettingsManager)) return;
    reservationFormVersionRef.current += 1;
    setCalendarCreateProduct(product);
  };

  const presentationError = loadError || currentSharedReads?.historyError;
  const presentationReady = !loading && !presentationError && snapshotGeneration === requestGeneration && snapshotDate === selectedDate
    && currentSharedReads !== null && eventRoomProjections !== undefined && !unassignedSharedGroupsLoading;
  useEffect(() => {
    if (retryGenerationRef.current !== requestGeneration || completedLoadGeneration !== requestGeneration || loading) return;
    if (presentationError || presentationReady) {
      retryGenerationRef.current = null;
      setRetryInFlight(false);
    }
  }, [requestGeneration, completedLoadGeneration, loading, presentationError, presentationReady]);
  const retryPresentation = () => {
    if (retryGenerationRef.current !== null || !isValidHotelSnapshotDate(selectedDate)) return;
    const next = {date: selectedDate, generation: dateRequestRef.current.generation + 1};
    retryGenerationRef.current = next.generation;
    dateRequestRef.current = next;
    setRetryInFlight(true);
    setDateRequest(next);
  };
  if (loading && !snapshot) return <LoadingState />;
  if (!snapshot) {
    return <ErrorState title={loadError || "호텔 현황을 불러오지 못했습니다."} retry={retryPresentation} />;
  }
  const boardDaycareBooking = selectedDateIsToday && snapshotDate === selectedDate && snapshotGeneration === requestGeneration
    && boardDaycareEntry?.generation === requestGeneration
    ? daycareReservations.find(booking => booking.operationScheduleId === boardDaycareEntry.id && booking.roomAllocation
      && daycareIsBoardArrival(booking, selectedDate))
    : undefined;
  const detailSharedOccupancy = detail
    ? sharedOccupancies.find((occupancy) =>
        occupancy.members.some((member) => member.hotelStayId === detail.id),
      ) ?? null
    : null;
  const mergeCandidates = detail
    ? existingStaySharedRoomCandidates(detail, allSnapshotStays(), sharedOccupancies)
    : [];

  const workspaceStays = [...new Map([...allSnapshotStays(), ...sharedMemberStays].map(stay => [stay.id, stay])).values()];
  const sharedIds = new Set([...sharedOccupancies.flatMap(group => group.members.map(member => member.hotelStayId)), ...unassignedSharedGroups.flatMap(group => group.dogMembers.map(member => member.hotelStayId))]);
  const futureUnassigned = hotelFutureUnassignedPresentation(workspaceStays.filter(stay => !sharedIds.has(stay.id)), unassignedSharedGroups, selectedDate);
  const classifiedUnassigned = hotelUnassignedClassificationPresentation(snapshot, selectedDate);
  const classifiedStayIds = new Set([...classifiedUnassigned.singleIds,
    ...unassignedSharedGroups.filter(group => classifiedUnassigned.groupIds.has(group.sharedRoomGroupId))
      .flatMap(group => group.dogMembers.map(member => member.hotelStayId))]);
  const attentionItems = (isPast ? [] : hotelRoomBoardUnassigned(workspaceStays.filter(stay => !sharedIds.has(stay.id))).filter(stay => !futureUnassigned.stayIds.has(stay.id)).map(stay => ({
    id: stay.id, name: stay.dogName,
    reason: needsMissedCheckInRecovery(stay) ? "입실 기록 확인 · 실제 도착 여부 확인" : "호실 미배정 · 예약 상세 확인",
    onOpen: () => void openStay(stay.id),
  })).concat(isPast ? [] : [...new Map(unassignedSharedGroups.map(group => [group.sharedRoomGroupId, group])).values()].filter(group => group.dogMembers.length > 0 && !futureUnassigned.groupIds.has(group.sharedRoomGroupId)).map(group => ({
    id: group.sharedRoomGroupId,
    name: group.dogMembers.map(member => member.dogName).join(" · "),
    reason: "함께 투숙 · 호실 미배정",
    onOpen: () => void openStay(group.dogMembers[0].hotelStayId),
  }))).concat(dateMode === "TODAY" ? snapshot.stays
    .filter(stay => hotelStayNeedsPhysicalRoomReview(stay, new Date().toISOString()))
    .map(stay => ({
      id: stay.id, name: stay.dogName,
      reason: "객실 점유 확인 필요 · 입실 완료 기록 확인",
      onOpen: () => void openStay(stay.id),
    })) : [])).filter(item => !classifiedStayIds.has(item.id) && !classifiedUnassigned.groupIds.has(item.id));
  const dayItems: HotelTimelineItem[] = workspaceStays.flatMap(stay => stay.scheduleEvents.filter(event => seoulInputParts(event.schedule.startsAt).date === selectedDate).map(event => ({
    id: event.schedule.id, at: event.schedule.startsAt, timeUnspecified: event.schedule.timeUnspecified, name: stay.dogName,
    detail: event.eventKind === "check_in" ? "입실 일정" : "퇴실 일정",
    status: event.schedule.status === "completed" ? "완료" : event.schedule.status === "cancelled" ? "취소" : "예정",
    kind: event.eventKind, onOpen: () => void openStay(stay.id),
  })));

  return (
    <div className="pm-design-v1 pm-hotel-v1 pm-design-v2 pm-hotel-v2 pm-design-d pm-d-page">
      <div className="hotel-command-heading pm-d-command-heading"><span className="hotel-operation-eyebrow pm-d-eyebrow">P&M · HOTEL OPERATIONS</span>
      <PageHeader
        title="호텔 운영"
        description={hotelRoomBoardDateCopy[dateMode].description}
        action={(
          <div className="flex min-w-0 flex-wrap gap-2">
            {isHotelOperator && <Button type="button" variant="secondary" onClick={() => setRateCalculatorOpen(true)}>요금 계산기</Button>}
            {!isPast && <>
            {isHotelSettingsManager && snapshot.settings ? (
              <Button type="button" disabled={!presentationReady} variant="secondary" onClick={() => setModal("settings")}>
                <Settings size={17} /> 기본 시간
              </Button>
            ) : null}
            <Button type="button" disabled={!presentationReady} onClick={openNewSchedule}>
              <CalendarDays size={17} /> 새 일정
            </Button>
            </>}
          </div>
        )}
      />
      </div>
      {rateCalculatorOpen && <HotelRateCalculatorModal onClose={() => setRateCalculatorOpen(false)} />}
      <div className="hotel-date-controls pm-d-date-control mb-3 flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-border bg-surface px-3 py-2.5 shadow-sm sm:px-4">
        <Field label="운영 날짜">
          <Input
            type="date"
            disabled={processing}
            value={selectedDate}
            onChange={(event) => {
              setSelectedDate(event.target.value);
              setQuickFilter("all");
            }}
            onBlur={(event) => {
              if (event.target.value === selectedDate) return;
              setSelectedDate(event.target.value);
              setQuickFilter("all");
            }}
            className="w-[168px]"
          />
        </Field>
        <p className="pb-1 text-xs font-medium text-text-muted">
          {hotelRoomBoardDateCopy[dateMode].title}
        </p>
      </div>

      <HotelDateTransition date={selectedDate} ready={presentationReady} error={presentationError || (!isValidHotelSnapshotDate(selectedDate) ? "운영 날짜를 확인해 주세요." : undefined)} onRetry={retryPresentation} retryInFlight={retryInFlight}>
      <HotelOperationsWorkspace
        attentionCount={isPast ? new Set(currentSharedReads?.history?.unavailable.map(item => item.stayId) ?? []).size : attentionItems.length}
        attention={isPast ? (currentSharedReads?.history?.unavailable.length ? <HistoricalBoardWarning history={currentSharedReads.history} onOpenStay={id => void openStay(id)} /> : <p className="hotel-attention-empty">선택일에 확인 필요로 반환된 기록이 없습니다. 전체 이력 검증 완료를 의미하지 않습니다.</p>) : <HotelAttentionQueue items={attentionItems} disabled={!presentationReady || processing} showEmpty />}
        schedule={<HotelDayOperationsTimeline items={dayItems} />}
        rooms={<>
      {dateMode === "TODAY" ? <OverdueDaycarePanel refreshKey={snapshot} onChanged={() => loadSnapshot(selectedDate).then(() => undefined)} /> : null}
        <HotelRoomBoard
        mobileTimeline={<HotelDayOperationsTimeline items={dayItems} />}
        attentionCount={attentionItems.length}
        attention={<HotelAttentionQueue items={attentionItems} disabled={!presentationReady || processing} />}
        completedSharedStays={currentSharedReads?.completed}
        completedSharedError={currentSharedReads?.error}
        historicalBoard={currentSharedReads?.history}
        historicalBoardError={currentSharedReads?.historyError}
        dateMode={dateMode}
        eventRoomProjections={eventRoomProjections}
        snapshot={snapshot}
        sharedOccupancies={sharedOccupancies}
        unassignedSharedGroups={unassignedSharedGroups}
        unassignedSharedGroupsError={unassignedSharedGroupsError}
        unassignedSharedGroupsLoading={unassignedSharedGroupsLoading}
        sharedMemberStays={sharedMemberStays}
        daycareReservations={daycareReservations}
        selectedDate={selectedDate}
        selectedDateIsToday={selectedDateIsToday}
        processing={processing}
        processingStayId={processingStayId}
        allowCrossTypeChange={isHotelOperator}
        allowCheckInReversal={isHotelOperator}
        onOpenStay={(stayId) => void openStay(stayId)}
        onOpenSharedOccupancy={setSelectedSharedOccupancyId}
        onDropStay={dropStayOnRoom}
        onDropSharedGroup={dropSharedGroupOnRoom}
        onDropDaycare={dropDaycareOnRoom}
        onCheckInDaycare={id => setBoardDaycareEntry({ id, generation: requestGeneration })}
        onRetryUnassignedSharedGroups={() => {
          void loadUnassignedSharedGroups(selectedDate);
        }}
        onCancelSharedGroup={setCancelSharedGroupId}
        onUnassignStay={requestUnassignRoom}
        onUnassignSharedOccupancy={requestUnassignSharedOccupancy}
      /></>}
        modules={<>
      <DaycareOperationsPanel
        selectedDate={selectedDate}
        historicalOnly={isPast}
        futureOnly={dateMode === "FUTURE"}
        canAdminReconcile={profile?.role === "admin" && isHotelOperator}
        reservations={daycareReservations}
        snapshot={snapshot}
        onChanged={async () => {
          await loadSnapshot(selectedDate);
        }}
      />

      <LongStayOperationsPanel
        readOnly={isPast}
        snapshot={snapshot}
        options={options}
        operationRole={operationRole}
        selectedBusinessDate={selectedDate}
        contractRevision={longStayContractRevision}
        onHotelSnapshotRefresh={() => loadSnapshot(selectedDate)}
      />

        </>}
      />

      {boardDaycareBooking ? <DaycareBoardCheckInModal
        key={`${boardDaycareBooking.operationScheduleId}:${boardDaycareBooking.version}`}
        reservation={boardDaycareBooking}
        date={selectedDate}
        onClose={() => setBoardDaycareEntry(null)}
        onSubmit={async (at, id) => {
          if (selectedDate !== seoulDateKey() || requestGeneration !== dateRequestRef.current.generation || processing) {
            throw new Error("오늘 운영 날짜와 예약 상태를 다시 확인해 주세요.");
          }
          const saved = await (async () => {
            try {
              return await completeDaycareCheckIn(boardDaycareBooking.operationScheduleId, boardDaycareBooking.version, at, id);
            } catch (error) {
              // Keep the server error, but recover the current state if another staff member already updated it.
              try { await loadSnapshot(selectedDate); } catch { /* The original error remains actionable. */ }
              throw error;
            }
          })();
          setDaycareReservations(previous => previous.map(item => item.operationScheduleId === boardDaycareBooking.operationScheduleId
            && item.version === boardDaycareBooking.version
            ? saved
            : item));
          setBoardDaycareEntry(previous => previous?.id === boardDaycareBooking.operationScheduleId
            && previous.generation === requestGeneration ? null : previous);
          try {
            await loadSnapshot(selectedDate);
            setToast({ tone: "success", title: daycareDogNames(boardDaycareBooking), message: "데이케어 입실을 완료했습니다." });
          } catch {
            setToast({ tone: "error", message: "입실은 저장되었습니다. 최신 객실 현황은 화면을 새로고침해 확인해 주세요." });
          }
        }}
      /> : null}

      <SharedHotelRoomModal
        readOnly={isPast}
        occupancy={sharedOccupancies.find((item) => item.id === selectedSharedOccupancyId) ?? null}
        snapshot={snapshot}
        selectedDate={selectedDate}
        operationRole={operationRole}
        onChangePlannedCheckout={changePlannedCheckout}
        onClose={() => setSelectedSharedOccupancyId(null)}
        onChanged={async (next) => {
          await loadSnapshot(selectedDate);
          setSharedOccupancies((current) => [
            ...current.filter((item) => item.id !== next.id),
            next,
          ]);
        }}
        onUnassigned={async () => {
          setSelectedSharedOccupancyId(null);
          await loadSnapshot(selectedDate);
          setToast({ tone: "success", message: "객실 배정을 해제했습니다." });
        }}
      />
      <ConfirmModal
        open={!isPast && cancelSharedGroupId !== null}
        title="함께 투숙 예약을 취소할까요?"
        description="예약된 입·퇴실 일정과 객실 예약이 함께 취소됩니다."
        confirmLabel="예약 취소"
        cancelLabel="돌아가기"
        processing={processing}
        onClose={() => {
          if (cancelSharedGroupId) sharedGroupCancelAttemptRef.current.delete(cancelSharedGroupId);
          setCancelSharedGroupId(null);
        }}
        onConfirm={cancelSharedGroup}
      />

      <Card className="mb-4 overflow-hidden">
        <button
          type="button"
          aria-expanded={showSupportDetails}
          onClick={() => setShowSupportDetails((value) => !value)}
          className="flex min-h-14 w-full items-center justify-between gap-4 px-5 py-3.5 text-left transition hover:bg-surface-secondary focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary sm:px-6"
        >
          <span>
            <b className="block text-sm text-text-primary">예약 목록</b>
            <span className="mt-0.5 block text-xs text-text-secondary">
              선택 날짜 예약 {stays.length}건 · 필요할 때 펼쳐 확인합니다.
            </span>
          </span>
          <ChevronDown
            size={19}
            className={cn(
              "shrink-0 text-text-muted transition-transform duration-150 ease-out",
              showSupportDetails && "rotate-180",
            )}
          />
        </button>
      </Card>

      {showSupportDetails ? (
        <Card className="mb-6 overflow-hidden">
          <div className="border-b border-border px-5 py-4 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-text-primary">선택 날짜 예약</h2>
                <p className="mt-0.5 text-xs text-text-secondary">총 {filteredStays.length}건</p>
              </div>
              <BedDouble size={20} className="text-primary" />
            </div>
          </div>
          <div className="border-b border-border px-4 py-3 sm:px-5">
            <p className="mb-2 text-xs font-semibold text-text-muted">빠른 업무 보기</p>
          <div
            role="group"
            aria-label="호텔 예약 빠른 상태 필터"
            className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 sm:mx-0 sm:px-0"
          >
            {([
              ["all", "전체"],
              ["check_in", selectedDateIsToday ? "오늘 입실" : "입실"],
              ["in_house", "이용중"],
              ["check_out", selectedDateIsToday ? "오늘 퇴실" : "퇴실"],
            ] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={quickFilter === value}
                onClick={() => setQuickFilter(value)}
                className={cn(
                  "min-h-11 shrink-0 rounded-full border px-4 text-sm font-semibold transition duration-150 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                  quickFilter === value
                    ? "border-primary bg-primary text-white shadow-sm"
                    : "border-border bg-surface text-text-secondary hover:-translate-y-px hover:border-primary/30 hover:text-primary hover:shadow-sm",
                )}
              >
                {label} <span className="tabular-nums">({filterCounts[value]})</span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-text-muted">
            필터는 예약 목록에만 적용되며 Room Board는 선택 날짜 전체 현황을 유지합니다.
          </p>
          </div>
          {filteredStays.length === 0 ? (
            <EmptyState title={quickFilter === "all" ? "이 날짜에 호텔 예약이 없습니다." : "선택한 업무에 해당하는 예약이 없습니다."} description="호텔 예약은 여기에서 한 번만 등록하며 Calendar에 입·퇴실 일정이 자동 연결됩니다." />
          ) : (
            <div className="divide-y divide-border">
              {filteredStays.map((stay) => (
                <StayRow eventRoomProjections={eventRoomProjections} key={stay.id} stay={stay} selectedDate={selectedDate} onClick={() => void openStay(stay.id)} />
              ))}
            </div>
          )}
          <details className="border-t border-border bg-surface-secondary/50">
            <summary className="cursor-pointer px-5 py-3 text-xs font-bold text-text-secondary transition hover:text-text-primary sm:px-6">
              Capacity 보조 지표
            </summary>
            <div className="grid gap-3 border-t border-border px-5 py-4 sm:grid-cols-2 sm:px-6">
              {snapshot.roomTypes.map((roomType) => {
                const remaining =
                  snapshot.confirmedRemainingByType?.[roomType.code] ??
                  roomType.confirmedRemaining ??
                  Math.max(0, roomType.activeRooms - roomType.reservedPeak);
                const conservativeRemaining =
                  roomType.conservativeRemaining ?? remaining;
                const affectedByUnspecifiedCount =
                  roomType.affectedByUnspecifiedCount ?? 0;
                return (
                  <div key={roomType.id} className="rounded-2xl border border-border bg-surface p-4">
                    <b className="text-sm text-text-primary">{roomType.code}</b>
                    <dl className="mt-3 grid grid-cols-3 gap-2">
                      <Metric label="유형 확정 잔여" value={`${remaining}실`} />
                      <Metric label="안전 예약 가능" value={`${conservativeRemaining}실`} alert={conservativeRemaining === 0} />
                      <Metric label="객실 미정 영향" value={`${affectedByUnspecifiedCount}건`} alert={affectedByUnspecifiedCount > 0} />
                    </dl>
                  </div>
                );
              })}
              <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 sm:col-span-2">
                <b className="text-sm text-amber-900">객실 미정 예약</b>
                <p className="mt-1 text-xs text-text-secondary">전체 계획 여유는 유형별 잔여와 별개이며 전체 숙박 기간의 예약 가능량을 보장하지 않습니다.</p>
                <dl className="mt-3 grid grid-cols-2 gap-2">
                  <Metric label="예약" value={`${snapshot.unassignedRoomTypeCount ?? 0}건`} alert={(snapshot.unassignedRoomTypeCount ?? 0) > 0} />
                  <Metric label="전체 계획 여유" value={`${snapshot.overallSafeRemaining ?? 0}실`} alert={(snapshot.overallSafeRemaining ?? 0) === 0} />
                </dl>
                {snapshot.individualTypeAvailabilityWarning ? (
                  <p className="mt-3 text-xs font-medium text-amber-800">
                    객실 미정 예약이 있어 유형별 잔여는 변동될 수 있습니다.
                  </p>
                ) : null}
              </div>
            </div>
          </details>
        </Card>
      ) : null}

      <StayDetailModal
        readOnly={isPast}
        currentRoomLabel={currentRoomLabel}
        eventRoomProjections={eventRoomProjections}
        open={Boolean(selectedStayId) && modal === null}
        stay={detail}
        selectedDate={selectedDate}
        loading={detailLoading}
        onClose={closeDetail}
        onEdit={openReservationEdit}
        onAssign={() => setModal("assign")}
        onReassign={() => setModal("reassign")}
        onMove={() => setModal("move")}
        onUnassign={() => requestUnassignRoom(detail!.id)}
        onCheckIn={() => setModal("checkin")}
        onCheckOut={() => setModal("checkout")}
        onReverseCheckIn={() => {
          setReverseCheckInReason("");
          reverseCheckInRequestIdRef.current = null;
          setModal("reverse_checkin");
        }}
        onChangePlannedCheckout={() => setModal("planned_checkout")}
        onCancel={() => { setCancelReason(""); setModal("cancel"); }}
        sharedOccupancy={detailSharedOccupancy}
        canMergeSharedRoom={mergeCandidates.length > 0}
        onMergeSharedRoom={() => setModal("merge_shared_room")}
        creatorName={options.assignees.find((person) => person.id === detail?.createdBy)?.name ?? null}
        operationRole={operationRole}
      />

      {!isPast ? <>
      <ScheduleFormModal
        open={modal === "reservation"}
        editing="new"
        form={scheduleForm}
        options={options}
        error={formError}
        saving={processing}
        recentScope={profile?.id ?? "hotel"}
        titleManuallyEdited={titleManuallyEdited}
        onTitleManuallyEdited={setTitleManuallyEdited}
        onChange={processing ? () => undefined : setScheduleForm}
        onSubmit={saveReservation}
        onClose={closeReservationForm}
        currentUserName={
          detail
            ? options.assignees.find((person) => person.id === detail.createdBy)
                ?.name
            : profile?.name
        }
        hotelSnapshot={snapshot}
        hotelMultiDogAllowed={!detail}
        modalTitle={detail ? "호텔 예약 수정" : "새 일정"}
        modalResetKey={detail?.id ?? `hotel-new-${selectedDate}`}
        calendarLocked={Boolean(detail)}
        calendarCreateProduct={showScheduleProductChooser ? calendarCreateProduct : null}
        onCalendarCreateProductChange={showScheduleProductChooser ? changeScheduleProduct : undefined}
        longStayAllowed={isHotelSettingsManager}
        createProductContent={
          showScheduleProductChooser && calendarCreateProduct === "daycare" ? (
            <DaycareReservationForm
              prefill={{ serviceDate: selectedDate }}
              onClose={closeReservationForm}
              onSaved={() => {
                setToast({ message: "데이케어 예약을 등록했습니다.", tone: "success" });
                void loadSnapshot(dateRequestRef.current.date).catch(() => {
                  setToast({ message: "데이케어 예약은 등록했지만 호텔 현황을 새로 불러오지 못했습니다.", tone: "error" });
                });
              }}
            />
          ) : showScheduleProductChooser && isHotelSettingsManager && calendarCreateProduct === "long-stay" ? (
            <LongStayRegistrationForm
              customers={options.customers}
              dogs={options.dogs}
              prefill={{ startedOn: selectedDate }}
              onCancel={closeReservationForm}
              onSaved={() => {
                closeReservationForm();
                setLongStayContractRevision((current) => current + 1);
                setToast({ message: "장기호텔 계약을 등록했습니다. 이번 달 객실을 배정하세요.", tone: "success" });
              }}
            />
          ) : null
        }
      />
      <ConfirmModal
        open={roomTypeChangeConfirmationOpen}
        title="객실 유형을 변경할까요?"
        description={
          <p>
            객실 유형을 변경하면 기존 호실 배정이 해제됩니다.<br />
            저장 후 새 객실 유형에 맞는 호실을 다시 배정해 주세요.
          </p>
        }
        confirmLabel="변경 후 저장"
        cancelLabel="돌아가기"
        processing={processing}
        onClose={() => setRoomTypeChangeConfirmationOpen(false)}
        onConfirm={() => {
          const prepared = hotelReservationInputFromForm(
            scheduleForm,
            options,
            snapshot,
          );
          if (!prepared.input) {
            setFormError(prepared.error);
            setRoomTypeChangeConfirmationOpen(false);
            return;
          }
          updateReservation(prepared.input, true);
        }}
      />
      {detail ? (
        <>
          <ExistingStaySharedRoomMergeModal
            joiningStay={modal === "merge_shared_room" ? detail : null}
            candidates={mergeCandidates}
            processing={processing}
            onClose={() => setModal(null)}
            onMerged={async (occupancy) => {
              setSharedOccupancies((current) => [...current.filter((item) => item.id !== occupancy.id), occupancy]);
              await refreshAfterMutation(detail.id, "같은 보호자의 예약을 같은 DELUXE 방으로 배정했습니다.");
            }}
          />
          <RoomAssignModal open={modal === "assign"} snapshot={snapshot} stay={detail} processing={processing} onClose={() => setModal(null)} onSubmit={(roomId, reason) => void runStayMutation(() => assignHotelRoom(detail.id, detail.version, roomId, reason, requestId()), "호실을 배정했습니다.")} />
          <RoomReassignModal open={modal === "reassign"} snapshot={snapshot} stay={detail} processing={processing} includeOtherRoomTypes={isHotelOperator} onClose={() => setModal(null)} onSubmit={(roomId, reason) => {
            const room = snapshot.rooms.find((row) => row.id === roomId);
            if (room && room.roomTypeId !== detail.capacityReservation?.roomTypeId) {
              setPendingRoomBoardAction({ kind: "change_type", stayId: detail.id, roomId, effectiveAt: null, useCurrentTime: false, reason });
              return;
            }
            void runStayMutation(() => reassignHotelRoomBeforeCheckIn(detail.id, detail.version, roomId, reason, requestId()), "호실을 재배정했습니다.");
          }} />
          <MoveRoomModal open={modal === "move"} snapshot={snapshot} stay={detail} processing={processing} includeOtherRoomTypes={isHotelOperator} onClose={() => setModal(null)} onSubmit={(roomId, moveAt, reason) => {
            const room = snapshot.rooms.find((row) => row.id === roomId);
            if (room && room.roomTypeId !== detail.capacityReservation?.roomTypeId) {
              setPendingRoomBoardAction({ kind: "change_type", stayId: detail.id, roomId, effectiveAt: moveAt, useCurrentTime: false, reason });
              return;
            }
            void runStayMutation(() => moveHotelRoomSameType(detail.id, detail.version, roomId, moveAt, reason, requestId(), activeHotelAllocation(detail)?.id), "객실 이동을 기록했습니다.");
          }} />
          {!detailSharedOccupancy && needsMissedCheckInRecovery(detail) ? (
            <HotelMissedCheckInRecoveryModal open={modal === "checkin"} stay={detail} processing={processing} onClose={() => setModal(null)} onSubmit={(at, roomId, version, capacityVersion, recoveryRequestId) => runStayMutation(
              () => recoverMissedHotelCheckIn(detail.id, version, capacityVersion, roomId, at, recoveryRequestId), "실제 입실 기록을 복구했습니다.",
            )} />
          ) : !detail.checkedInAt && !activeHotelAllocation(detail) && detail.capacityReservation?.roomTypeId ? (
            <HotelSingleActualCheckInModal open={modal === "checkin"} stay={detail} processing={processing} onClose={() => setModal(null)} onSubmit={(at, roomId, version, capacityVersion) => runStayMutation(
              () => checkInUnassignedHotelStay(detail.id, version, capacityVersion, roomId, at, requestId()), "입실 완료로 처리했습니다.",
            )} />
          ) : hotelStayNeedsCheckInFinalization(detail) ? (
            <CheckInModal open={modal === "checkin"} snapshot={snapshot} stay={detail} processing={processing} onClose={() => setModal(null)} onSubmit={(completedAt, roomTypeId, roomId) => {
              void runStayMutation(
                () => finalizeAndCompleteHotelCheckIn(detail.id, detail.version, completedAt, roomTypeId, roomId, requestId()),
                "입실 완료로 처리했습니다.",
              );
            }} />
          ) : (
            <CompleteCheckInModal open={modal === "checkin"} stay={detail} processing={processing} onClose={() => setModal(null)} onSubmit={(completedAt) => {
              void runStayMutation(
                () => completeHotelCheckIn(detail.id, detail.version, completedAt, requestId()),
                "입실 완료로 처리했습니다.",
              );
            }} />
          )}
          <CheckOutModal open={modal === "checkout"} stay={detail} processing={processing} onClose={() => setModal(null)} onSubmit={(completedAt) => {
            const unspecified = hotelStayUnspecifiedState(detail);
            void runStayMutation(
              () => unspecified.checkOutTime
                ? finalizeAndCompleteHotelCheckOut(detail.id, detail.version, completedAt, requestId())
                : completeHotelCheckOut(detail.id, detail.version, completedAt, requestId()),
              "퇴실 완료로 처리했습니다.",
            );
          }} />
          <ConfirmModal
            open={modal === "reverse_checkin"}
            title="입실 완료를 취소할까요?"
            description={<div className="space-y-3"><p>입실 완료 상태만 되돌립니다.<br />객실 배정과 예약은 그대로 유지됩니다.</p><Field label="입실 완료 취소 사유"><Input value={reverseCheckInReason} onChange={(event) => setReverseCheckInReason(event.target.value)} placeholder="운영 사유 입력" /></Field></div>}
            confirmLabel="입실 완료 취소"
            cancelLabel="돌아가기"
            processing={processing}
            onClose={() => {
              reverseCheckInRequestIdRef.current = null;
              setModal(null);
            }}
            onConfirm={() => {
              if (!reverseCheckInReason.trim()) return;
              const operationRequestId = reverseCheckInRequestIdRef.current ?? crypto.randomUUID();
              reverseCheckInRequestIdRef.current = operationRequestId;
              void runStayMutation(
                () => reverseHotelCheckIn(detail.id, detail.version, reverseCheckInReason, operationRequestId),
                "입실 완료를 취소했습니다.",
              ).then((succeeded) => {
                if (succeeded) reverseCheckInRequestIdRef.current = null;
              });
            }}
          />
          <PlannedCheckoutChangeModal
            open={modal === "planned_checkout"}
            stay={detail}
            processing={processing}
            onClose={() => setModal(null)}
            onSubmit={(checkOutDate, checkOutTime, timeUnspecified) => {
              void changePlannedCheckout(
                detail,
                checkOutDate,
                checkOutTime,
                timeUnspecified,
              );
            }}
          />
          <ConfirmModal open={modal === "cancel"} title="호텔 예약을 취소할까요?" description={<div className="space-y-3"><p>연결된 입·퇴실 일정과 Capacity가 함께 취소되며 기록은 유지됩니다.</p><Field label="취소 사유"><Input value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} placeholder="선택 사항" /></Field></div>} confirmLabel="예약 취소" cancelLabel="돌아가기" processing={processing} onClose={() => setModal(null)} onConfirm={() => void runStayMutation(() => cancelHotelReservation(detail.id, detail.version, cancelReason, requestId()), "호텔 예약을 취소했습니다.", true)} />
        </>
      ) : null}
      {snapshot.settings ? <SettingsModal open={modal === "settings"} settings={snapshot.settings} processing={processing} onClose={() => setModal(null)} onSubmit={(checkIn, checkOut) => { setProcessing(true); void updateHotelOperationSettings(snapshot.settings!.version, checkIn, checkOut, requestId()).then(async () => { await loadSnapshot(selectedDate); setToast({ message: "호텔 기본 시간을 저장했습니다.", tone: "success" }); setModal(null); }).catch((error) => setToast({ message: errorMessage(error), tone: "error" })).finally(() => setProcessing(false)); }} /> : null}
      <ConfirmModal
        open={pendingRoomBoardAction !== null}
        title={
          pendingRoomBoardAction?.kind === "unassign"
            ? pendingRoomBoardAction.mode === "reverse_check_in_and_unassign"
              ? "입실 완료를 취소하고 객실 배정을 해제할까요?"
              : "객실 배정을 해제할까요?"
            : "객실 유형을 변경할까요?"
        }
        description={(() => {
          if (!pendingRoomBoardAction) return null;
          const stay = allSnapshotStays().find(
            (row) => row.id === pendingRoomBoardAction.stayId,
          );
          if (!stay) return null;
          if (pendingRoomBoardAction.kind === "unassign") {
            return pendingRoomBoardAction.mode === "reverse_check_in_and_unassign"
              ? <p>입실 완료가 취소되고 객실 배정이 해제됩니다. 예약은 유지되며 호실 미배정 상태로 이동합니다.</p>
              : <p>예약은 유지되며 호실 미배정 상태로 이동합니다.</p>;
          }
          const room = snapshot.rooms.find(
            (row) => row.id === pendingRoomBoardAction.roomId,
          );
          const previousRoom = activeHotelAllocation(stay)?.roomName ?? "미배정";
          return (
            <div className="space-y-3">
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-2xl border border-border bg-surface-secondary p-3 text-center">
                <div>
                  <span className="block text-xs text-text-muted">이전 유형</span>
                  <b className="mt-1 block text-sm text-text-primary">
                    {stay.capacityReservation?.roomTypeCode ?? "객실 미정"}
                  </b>
                </div>
                <MoveRight size={18} className="text-text-muted" />
                <div>
                  <span className="block text-xs text-text-muted">새 유형</span>
                  <b className="mt-1 block text-sm text-primary">
                    {room?.roomTypeCode ?? "새 유형"}
                  </b>
                </div>
              </div>
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-2xl border border-border bg-surface-secondary p-3 text-center">
                <div>
                  <span className="block text-xs text-text-muted">이전 호실</span>
                  <b className="mt-1 block text-sm text-text-primary">{previousRoom}</b>
                </div>
                <MoveRight size={18} className="text-text-muted" />
                <div>
                  <span className="block text-xs text-text-muted">새 호실</span>
                  <b className="mt-1 block text-sm text-primary">
                    {room?.name ?? "선택 호실"}
                  </b>
                </div>
              </div>
              {stay.checkedInAt ? (
                <Field label="이동 사유 (선택)">
                  <Input
                    value={pendingRoomBoardAction.reason}
                    onChange={(event) =>
                      setPendingRoomBoardAction((current) =>
                        current?.kind === "change_type"
                          ? { ...current, reason: event.target.value }
                          : current,
                      )
                    }
                    placeholder="입력하지 않으면 기본 사유로 기록됩니다."
                  />
                </Field>
              ) : null}
            </div>
          );
        })()}
        confirmLabel={
          pendingRoomBoardAction?.kind === "unassign"
            ? pendingRoomBoardAction.mode === "reverse_check_in_and_unassign"
              ? "입실 취소 후 배정 해제"
              : "배정 해제"
            : "유형 변경 및 배정"
        }
        cancelLabel="돌아가기"
        processing={processing}
        onClose={() => {
          if (!processing) setPendingRoomBoardAction(null);
        }}
        onConfirm={confirmPendingRoomBoardAction}
      />
      <ConfirmModal
        open={pendingSharedRoomUnassign !== null}
        title={pendingSharedRoomUnassign?.mode === "reverse_check_in_and_unassign" ? "입실 완료를 취소하고 객실 배정을 해제할까요?" : "객실 배정을 해제할까요?"}
        description={pendingSharedRoomUnassign?.mode === "reverse_check_in_and_unassign" ? "입실 완료가 취소되고 객실 배정이 해제됩니다. 예약은 유지되며 호실 미배정 상태로 이동합니다." : "예약은 유지되며 호실 미배정 상태로 이동합니다."}
        confirmLabel={pendingSharedRoomUnassign?.mode === "reverse_check_in_and_unassign" ? "입실 취소 후 배정 해제" : "배정 해제"}
        cancelLabel="돌아가기"
        processing={processing}
        onClose={() => {
          if (!processing) setPendingSharedRoomUnassign(null);
        }}
        onConfirm={confirmSharedRoomUnassign}
      />
      </> : null}
      {toast ? <Toast message={toast.message} title={toast.title} description={toast.description} tone={toast.tone} onClose={() => setToast(null)} /> : null}
      {!isPast && roomBoardUndo ? (
        <button
          type="button"
          onClick={() => void undoLastRoomBoardDrop()}
          disabled={processing}
          className="pm-room-board-undo fixed bottom-[6.4rem] right-4 z-[70] inline-flex items-center gap-2 rounded-full border border-slate-700/10 bg-slate-950 px-4 py-2.5 text-sm font-extrabold text-white shadow-[0_14px_32px_rgb(15_23_42_/_0.3)] transition duration-150 ease-out hover:-translate-y-0.5 hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 sm:right-6"
        >
          <RotateCcw size={16} /> 배정 취소
          <span className="text-xs font-semibold text-white/65">5초</span>
        </button>
      ) : null}
      </HotelDateTransition>
    </div>
  );
}

function Metric({ label, value, alert = false }: { label: string; value: string; alert?: boolean }) {
  return <div className={cn("rounded-xl border px-2.5 py-2", alert ? "border-warning/20 bg-warning-soft" : "border-border bg-surface-secondary")}><dt className="text-[11px] text-text-secondary">{label}</dt><dd className={cn("mt-1 text-sm font-bold tabular-nums", alert ? "text-warning" : "text-text-primary")}>{value}</dd></div>;
}

export function StayRow({ stay, selectedDate, onClick, eventRoomProjections }: { eventRoomProjections?: HotelEventRoomProjections; stay: HotelStay; selectedDate: string; onClick: () => void }) {
  const eventRoomSummary = hotelStayEventRoomSummary(stay, selectedDate, eventRoomProjections);
  const status = hotelStayStatus(stay);
  const dayPhase = hotelStayDayPhase(stay, selectedDate);
  const unspecified = hotelStayUnspecifiedState(stay);
  return (
    <button type="button" onClick={onClick} className="grid w-full gap-3 px-5 py-4 text-left transition hover:bg-primary-subtle focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-6">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <b className="truncate text-sm text-text-primary">{eventRoomSummary ? `${stay.dogName} · 호텔링 · ${dayPhase}` : hotelStayDayTitle(stay, selectedDate)}</b>
          <Badge tone={statusTone(status)}>{status}</Badge>
          {dayPhase ? <Badge tone="blue">{dayPhase}</Badge> : null}
          {unspecified.checkInTime ? <Badge tone="amber">입실시간 미정</Badge> : null}
          {unspecified.checkOutTime ? <Badge tone="amber">퇴실시간 미정</Badge> : null}
          {!eventRoomSummary && unspecified.roomType ? <Badge tone="amber">객실 미정</Badge> : null}
        </div>
        <p className="mt-1.5 text-sm text-text-secondary">🐶 {stay.dogName} · {stay.customerName ?? "보호자 미등록"}</p>
        <p className="mt-1 text-xs text-text-muted">
          {formatHotelScheduleTime(stay, "check_in")} → {formatHotelScheduleTime(stay, "check_out")}
        </p>
      </div>
      <div className="flex items-center gap-2 text-sm font-semibold text-primary">
        <DoorOpen size={16} /> {eventRoomSummary ?? (hotelRoomBoardDateMode(selectedDate) === "PAST" ? "선택일 실제 객실: 확인 필요" : currentAllocatedRoomName(stay))}
      </div>
    </button>
  );
}

export function StayDetailModal({ readOnly = false, currentRoomLabel, eventRoomProjections, open, stay, selectedDate, loading, creatorName, sharedOccupancy, canMergeSharedRoom, operationRole, onClose, onEdit, onAssign, onReassign, onMove, onUnassign, onCheckIn, onCheckOut, onReverseCheckIn, onChangePlannedCheckout, onCancel, onMergeSharedRoom }: { readOnly?: boolean; currentRoomLabel?: string; eventRoomProjections?: HotelEventRoomProjections; open: boolean; stay: HotelStay | null; selectedDate: string; loading: boolean; creatorName: string | null; sharedOccupancy: SharedHotelOccupancy | null; canMergeSharedRoom: boolean; operationRole: OperationRole | null; onClose: () => void; onEdit: () => void; onAssign: () => void; onReassign: () => void; onMove: () => void; onUnassign: () => void; onCheckIn: () => void; onCheckOut: () => void; onReverseCheckIn: () => void; onChangePlannedCheckout: () => void; onCancel: () => void; onMergeSharedRoom: () => void }) {
  if (!stay && !loading) return null;
  const allocation = stay ? activeHotelAllocation(stay) : null;
  const status = stay ? hotelStayStatus(stay) : "예약";
  const dayPhase = stay ? hotelStayDayPhase(stay, selectedDate) : null;
  const unspecified = stay
    ? hotelStayUnspecifiedState(stay)
    : { checkInTime: false, checkOutTime: false, roomType: false };
  const unassignMode = stay && !sharedOccupancy
    ? hotelStayRoomUnassignMode(stay)
    : null;
  const canUnassign = unassignMode === "pre_check_in"
    || (unassignMode === "reverse_check_in_and_unassign"
      && canOperateHotel(operationRole));
  return (
    <Modal
      open={open}
      title="호텔 예약 상세"
      description={stay ? `${stay.dogName} · 호텔 예약` : undefined}
      onClose={onClose}
      size="large"
      resetKey={stay?.id}
    >
      {loading || !stay ? <LoadingState /> : <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h3 className="text-xl font-bold text-text-primary">{stay.dogName} · 호텔 예약</h3><p className="mt-1 text-sm text-text-secondary">🐶 {stay.dogName} · {stay.customerName ?? "보호자 미등록"}</p><div className="mt-2 flex flex-wrap gap-1.5">{unspecified.checkInTime ? <Badge tone="amber">입실시간 미정</Badge> : null}{unspecified.checkOutTime ? <Badge tone="amber">퇴실시간 미정</Badge> : null}{unspecified.roomType ? <Badge tone="amber">객실 미정</Badge> : null}</div></div>
          <div className="flex flex-wrap justify-end gap-1.5">{dayPhase ? <Badge tone="blue">{dayPhase}</Badge> : null}<Badge tone={statusTone(status)}>{status}</Badge></div>
        </div>
        {stay.customerId&&<GuardianMessageShortcut customerId={stay.customerId} unit="hotel" scheduleId={stay.scheduleEvents.find(e=>e.eventKind==='check_in')?.schedule.id}/>}
        <dl className="hotel-stay-detail-facts grid gap-3 sm:grid-cols-2"><Detail label="객실 유형" value={stay.capacityReservation?.roomTypeName ?? "객실 미정"} icon={<Hotel size={16} />} /><Detail label="현재 호실" value={stay.checkedOutAt || stay.archivedAt || stay.administrativeClosure ? "이용 종료 · 현재 호실 없음" : currentRoomLabel ?? CURRENT_ROOM_UNAVAILABLE} icon={<DoorOpen size={16} />} /><Detail label="입실 객실" value={hotelEventRoomLabel(stay, "check_in", eventRoomProjections)} icon={<DoorOpen size={16} />} /><Detail label="퇴실 객실" value={hotelEventRoomLabel(stay, "check_out", eventRoomProjections)} icon={<DoorOpen size={16} />} /><Detail label="입실 예정" value={formatHotelScheduleTime(stay, "check_in")} icon={<CalendarDays size={16} />} /><Detail label="퇴실 예정" value={formatHotelScheduleTime(stay, "check_out")} icon={<CalendarDays size={16} />} /><Detail label="입실 완료" value={formatHotelDateTime(stay.checkedInAt)} icon={<CheckCircle2 size={16} />} /><Detail label="퇴실 완료" value={stay.administrativeClosure ? `${stay.administrativeClosure.confirmedCheckoutDate} 실제 퇴실 · 시각 미확정 / 행정 종료` : formatHotelDateTime(stay.checkedOutAt)} icon={<CheckCircle2 size={16} />} /></dl>
        {sharedOccupancy ? <div className="rounded-2xl border border-border bg-surface-secondary p-4"><span className="flex items-center gap-2"><strong>DELUXE 객실</strong><Badge tone="blue">같은 방</Badge></span><p className="mt-2 text-sm text-text-secondary">{sharedOccupancy.members.map((member) => member.dogName).join(" · ")} · {sharedOccupancy.roomName}</p></div> : null}
        <div className="rounded-2xl bg-surface-secondary p-4 text-sm text-text-secondary"><p><b className="text-text-primary">담당자</b> {stay.scheduleEvents[0]?.schedule.assignees.map((person) => person.name ?? "이름 미등록").join(", ") || "미지정"}</p><p className="mt-2"><b className="text-text-primary">생성자</b> {creatorName ?? stay.createdBy}</p>{stay.customerPhone ? <p className="mt-2"><b className="text-text-primary">보호자 연락처</b> {stay.customerPhone}</p> : null}{hotelStayMemo(stay) ? <p className="mt-2 whitespace-pre-wrap"><b className="text-text-primary">메모</b> {hotelStayMemo(stay)}</p> : null}{stay.roomAllocations.length > 1 ? <p className="mt-2"><b className="text-text-primary">배정 기록</b> {stay.roomAllocations.map((row) => row.roomName).join(", ")}<span className="block">실제 투숙 순서나 객실 이동을 확인한 기록은 아닙니다.</span></p> : null}</div>
        {readOnly ? <p className="text-sm text-text-secondary">{PAST_ROOM_BOARD_NOTICE}</p> : null}
        <fieldset disabled={readOnly || !!stay.administrativeClosure} onClickCapture={(event) => { if (readOnly || stay.administrativeClosure) { event.preventDefault(); event.stopPropagation(); } }}>
        <ResponsiveActionGroup
          className="justify-end"
          primary={<>{!stay.checkedInAt ? <Button type="button" onClick={onCheckIn}>입실 완료</Button> : null}{stay.checkedInAt && !stay.checkedOutAt ? <Button type="button" onClick={onCheckOut}>퇴실 완료</Button> : null}</>}
          secondary={<>{!stay.checkedInAt ? <Button type="button" variant="secondary" onClick={onEdit}>예약 수정</Button> : null}{canChangeCheckedInHotelPlannedCheckout(stay) ? <Button type="button" variant="secondary" onClick={onChangePlannedCheckout}>퇴실 예정 변경</Button> : null}{canMergeSharedRoom ? <Button type="button" variant="secondary" onClick={onMergeSharedRoom}><BedDouble size={16} /> 같은 방 투숙</Button> : null}{!stay.checkedInAt && !allocation && !unspecified.roomType ? <Button type="button" variant="secondary" onClick={onAssign}>호실 배정</Button> : null}{!stay.checkedInAt && allocation ? <Button type="button" variant="secondary" onClick={onReassign}>호실 재배정</Button> : null}{canUnassign ? <Button type="button" variant="secondary" onClick={onUnassign}>{unassignMode === "reverse_check_in_and_unassign" ? "입실 취소 후 배정 해제" : "배정 해제"}</Button> : null}{canReverseSingleHotelCheckIn(stay, sharedOccupancy, operationRole) ? <Button type="button" variant="secondary" onClick={onReverseCheckIn}><RotateCcw size={16} /> 입실 완료 취소</Button> : null}{stay.checkedInAt && !stay.checkedOutAt ? <Button type="button" variant="secondary" onClick={onMove}><MoveRight size={16} /> 객실 이동</Button> : null}</>}
          destructive={!stay.checkedInAt ? <Button type="button" variant="danger" onClick={onCancel}>예약 취소</Button> : undefined}
        />
        </fieldset>
      </div>}
    </Modal>
  );
}

export function canReverseSingleHotelCheckIn(
  stay: HotelStay,
  sharedOccupancy: SharedHotelOccupancy | null,
  operationRole: OperationRole | null,
) {
  return sharedOccupancy === null
    && stay.checkedInAt !== null
    && stay.checkedOutAt === null
    && canOperateHotel(operationRole);
}

function Detail({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
  return <div className="rounded-2xl border border-border bg-surface p-4"><dt className="flex items-center gap-2 text-xs text-text-secondary">{icon}{label}</dt><dd className="mt-2 text-sm font-semibold text-text-primary">{value}</dd></div>;
}
