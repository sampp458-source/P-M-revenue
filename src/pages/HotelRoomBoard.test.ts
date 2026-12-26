import { normalizeVisualSystemD } from './visualSystemDTestNormalization';
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import type { SharedHotelOccupancy } from "../platform/multiDogSharedRoomContract";
import type {
  HotelOperationsSnapshot,
  HotelRoomSnapshot,
  HotelStay,
} from "./hotelOperationsRepository";
import {
  parseHotelRoomBoardDragPayload,
  serializeHotelRoomBoardDragPayload,
  canDropHotelStayToUnassigned,
  hotelRoomBoardCheckInTime,
  hotelRoomBoardDogStatus,
  hotelRoomBoardDropAction,
  hotelRoomBoardOccupiesRoom,
  hotelRoomBoardRoomTarget,
  hotelRoomBoardRecommendedRoom,
  hotelRoomBoardStage,
  hotelRoomBoardUnassigned,
  HotelRoomBoard,
  isHotelRoomBoardDragGesture,
  sharedRoomCardStage,
  SharedRoomCard,
} from "./HotelRoomBoard";

const stay = (overrides: Partial<HotelStay> = {}): HotelStay => ({
  id: "stay-1",
  dogId: "dog-1",
  dogName: "토리",
  customerId: null,
  customerName: null,
  customerPhone: null,
  version: 1,
  requestId: "request-1",
  checkedInAt: null,
  checkedInBy: null,
  checkedOutAt: null,
  checkedOutBy: null,
  createdBy: "profile-1",
  createdAt: "2026-08-05T00:00:00Z",
  updatedAt: "2026-08-05T00:00:00Z",
  archivedAt: null,
  capacityReservation: {
    id: "capacity-1",
    roomTypeId: "standard",
    roomTypeCode: "STANDARD",
    roomTypeName: "STANDARD",
    reservedFrom: "2026-08-05T06:00:00Z",
    reservedUntil: "2026-08-08T02:00:00Z",
    quantity: 1,
  },
  scheduleEvents: [
    {
      eventKind: "check_in",
      schedule: {
        id: "check-in",
        title: "토리 · 호텔링 · STANDARD · 입실",
        memo: null,
        startsAt: "2026-08-05T06:00:00Z",
        endsAt: "2026-08-05T07:00:00Z",
        timeUnspecified: false,
        status: "scheduled",
        calendarId: "hotel-calendar",
        scheduleTypeId: "hotel-stay",
        assignees: [],
      },
    },
    {
      eventKind: "check_out",
      schedule: {
        id: "check-out",
        title: "토리 · 호텔링 · STANDARD · 퇴실",
        memo: null,
        startsAt: "2026-08-08T02:00:00Z",
        endsAt: "2026-08-08T03:00:00Z",
        timeUnspecified: false,
        status: "scheduled",
        calendarId: "hotel-calendar",
        scheduleTypeId: "hotel-stay",
        assignees: [],
      },
    },
  ],
  roomAllocations: [],
  ...overrides,
});

const room: HotelRoomSnapshot = {
  id: "deluxe-2",
  name: "DELUXE 2",
  roomTypeId: "deluxe",
  roomTypeCode: "DELUXE",
  roomTypeName: "DELUXE",
  isActive: true,
  sortOrder: 2,
};

const snapshot = (stays: HotelStay[] = []): HotelOperationsSnapshot => ({
  date: "2026-08-13",
  roomTypes: [{ id: "deluxe", code: "DELUXE", name: "DELUXE", activeRooms: 1, reservedPeak: 1, checkedInNow: 1, allocatedNow: 1, reservedNow: 1, unassignedNow: 0, physicallyEmpty: 0 }],
  rooms: [room],
  settings: null,
  stays,
  unassignedFuture: [],
});

const allocatedStay = (overrides: Partial<HotelStay> = {}) => stay({
  capacityReservation: { ...stay().capacityReservation!, roomTypeId: "deluxe", roomTypeCode: "DELUXE", roomTypeName: "DELUXE" },
  roomAllocations: [{ id: "allocation-1", roomId: room.id, roomName: room.name, roomTypeId: room.roomTypeId, allocatedFrom: "2026-08-13T06:00:00Z", allocatedUntil: "2026-08-15T02:00:00Z", assignmentReason: null, version: 1 }],
  scheduleEvents: stay().scheduleEvents.map((event) => ({ ...event, schedule: { ...event.schedule, startsAt: event.eventKind === "check_in" ? "2026-08-13T06:00:00Z" : "2026-08-15T02:00:00Z" } })),
  ...overrides,
});

const renderBoard = (selectedDate: string, stays: HotelStay[], sharedOccupancies: SharedHotelOccupancy[] = [], sharedMemberStays: HotelStay[] = []) =>
  renderToStaticMarkup(createElement(HotelRoomBoard, {
    snapshot: snapshot(stays), sharedOccupancies, sharedMemberStays, selectedDate,
    dateMode: "FUTURE" as const, selectedDateIsToday: false, processing: false, processingStayId: null,
    allowCrossTypeChange: true, onOpenStay: () => undefined,
    onOpenSharedOccupancy: () => undefined, onDropStay: () => undefined,
    onUnassignStay: () => undefined,
  }));

describe("Hotel Room Board", () => {
  it.each(['single', 'shared', 'daycare'] as const)('keeps overdue physical guest visible over a later %s preallocation', (kind) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-26T03:00:00Z'));
    try {
      const occupied = allocatedStay({checkedInAt: '2026-09-25T00:00:00Z'});
      const incoming = allocatedStay({id:'incoming',dogName:'예정손님',roomAllocations:[{
        ...occupied.roomAllocations[0],id:'incoming-allocation',allocatedFrom:'2026-09-26T00:00:00Z',allocatedUntil:'2026-09-27T00:00:00Z',
      }]});
      const shared: SharedHotelOccupancy = {
        id:'planned-shared',familyBookingId:'family',sharedRoomGroupId:'group',customerId:'customer',
        roomId:room.id,roomName:room.name,roomTypeId:room.roomTypeId,roomTypeCode:'DELUXE',
        occupiedFrom:'2026-09-26T00:00:00Z',occupiedUntil:'2026-09-27T00:00:00Z',status:'active',version:1,
        capacityReservationId:'planned-capacity',roomAllocationId:'planned-allocation',capacityUsed:1,dogCount:1,
        members:[{id:'member',familyBookingMemberId:'family-member',hotelStayId:'incoming',dogId:'dog',dogName:'예정손님',status:'active',joinedAt:'2026-09-26T00:00:00Z',leftAt:null}],
      };
      const daycare = {lifecycleStatus:'scheduled',roomAllocation:{roomId:room.id}} as NonNullable<Parameters<typeof HotelRoomBoard>[0]['daycareReservations']>[number];
      const markup = renderToStaticMarkup(createElement(HotelRoomBoard, {
        snapshot:snapshot([occupied,incoming]), selectedDate:'2026-09-26',selectedDateIsToday:true,dateMode:'TODAY',processing:false,
        sharedOccupancies:kind==='shared'?[shared]:[],daycareReservations:kind==='daycare'?[daycare]:[],
        allowCrossTypeChange:false,onOpenStay:()=>undefined,onDropStay:()=>undefined,onUnassignStay:()=>undefined,
      }));
      expect(markup).toContain('hotel-room-board-stay-stay-1');
      expect(markup).toContain('퇴실 지연');
      expect(markup).not.toContain('hotel-room-board-stay-incoming');
      expect(markup).toContain('data-room-phase="check_out"');
    } finally { vi.useRealTimers(); }
  });

  it("round-trips discriminated Stay, shared-group, and shared-occupancy drag payloads", () => {
    const stayPayload = { kind: "stay" as const, stayId: "stay-1" };
    const groupPayload = { kind: "shared_group" as const, sharedRoomGroupId: "group-1" };
    const occupancyPayload = { kind: "shared_occupancy" as const, occupancyId: "occupancy-1", expectedVersion: 4 };
    expect(parseHotelRoomBoardDragPayload(serializeHotelRoomBoardDragPayload(stayPayload))).toEqual(stayPayload);
    expect(parseHotelRoomBoardDragPayload(serializeHotelRoomBoardDragPayload(groupPayload))).toEqual(groupPayload);
    expect(parseHotelRoomBoardDragPayload(serializeHotelRoomBoardDragPayload(occupancyPayload))).toEqual(occupancyPayload);
    expect(parseHotelRoomBoardDragPayload('{"kind":"shared_occupancy","occupancyId":"occupancy-1","expectedVersion":-1}')).toBeNull();
    expect(parseHotelRoomBoardDragPayload("not-json")).toBeNull();
  });

  it("uses the selected-date day phase even after check-in or checkout processing", () => {
    expect(hotelRoomBoardDogStatus(stay(), "2026-08-05")).toEqual({ label: "입실", stage: "check_in" });
    expect(hotelRoomBoardDogStatus(stay({ checkedInAt: "2026-08-05T06:05:00Z" }), "2026-08-05")).toEqual({ label: "입실", stage: "check_in" });
    expect(hotelRoomBoardDogStatus(stay({ checkedInAt: "2026-08-05T06:05:00Z" }), "2026-08-06")).toEqual({ label: "이용중", stage: "in_house" });
    expect(hotelRoomBoardDogStatus(stay({ checkedInAt: "2026-08-05T06:05:00Z" }), "2026-08-08")).toEqual({ label: "퇴실", stage: "check_out" });
    expect(hotelRoomBoardDogStatus(stay({ checkedInAt: "2026-08-05T06:05:00Z", checkedOutAt: "2026-08-08T02:05:00Z" }), "2026-08-08")).toEqual({ label: "퇴실", stage: "check_out" });
    expect(hotelRoomBoardDogStatus(stay({ checkedInAt: "2026-08-05T06:05:00Z", checkedOutAt: "2026-08-08T02:05:00Z" }), "2026-08-09")).toEqual({ label: "완료", stage: "check_out" });
  });

  it("keeps date-only schedules and the canonical same-day label", () => {
    const unspecified = stay({ scheduleEvents: stay().scheduleEvents.map((event) => ({ ...event, schedule: { ...event.schedule, timeUnspecified: true } })) });
    expect(hotelRoomBoardDogStatus(unspecified, "2026-08-05")).toEqual({ label: "입실", stage: "check_in" });
    expect(hotelRoomBoardDogStatus(unspecified, "2026-08-08")).toEqual({ label: "퇴실", stage: "check_out" });

    const sameDay = stay({ scheduleEvents: stay().scheduleEvents.map((event) => ({ ...event, schedule: { ...event.schedule, startsAt: "2026-08-05T06:00:00Z" } })) });
    expect(hotelRoomBoardDogStatus(sameDay, "2026-08-05")).toEqual({ label: "입실·퇴실", stage: "check_out" });
  });

  it("renders the selected date through the actual Room Board card path with canonical colors", () => {
    const hotelStay = allocatedStay({ checkedInAt: "2026-08-13T06:05:00Z" });
    const checkIn = renderBoard("2026-08-13", [hotelStay]);
    expect(checkIn).toContain("data-room-phase=\"check_in\"");
    expect(checkIn).toContain("border-blue-300 bg-blue-50 text-blue-950");
    expect(checkIn).toMatch(/토리[\s\S]*입실/);

    const middle = renderBoard("2026-08-14", [hotelStay]);
    expect(middle).toContain("data-room-phase=\"in_house\"");
    expect(middle).toContain("border-emerald-300 bg-emerald-50 text-emerald-950");
    expect(middle).toMatch(/토리[\s\S]*이용중/);

    const checkOut = renderBoard("2026-08-15", [hotelStay]);
    expect(checkOut).toContain("data-room-phase=\"check_out\"");
    expect(checkOut).toContain("border-orange-300 bg-orange-50 text-orange-950");
    expect(checkOut).toMatch(/토리[\s\S]*퇴실/);
  });

  it("uses the canonical active color for an open-ended checked-in Long Stay", () => {
    const longStay = allocatedStay({
      dogName: "감자",
      checkedInAt: "2026-08-13T06:05:00Z",
      capacityReservation: {
        ...allocatedStay().capacityReservation!,
        reservedUntil: "infinity",
      },
      roomAllocations: allocatedStay().roomAllocations.map((allocation) => ({
        ...allocation,
        allocatedUntil: "infinity",
      })),
      scheduleEvents: allocatedStay().scheduleEvents.filter(
        (event) => event.eventKind === "check_in",
      ),
    });

    const board = renderBoard("2026-08-14", [longStay]);

    expect(board).toContain(
      'data-testid="hotel-room-board-room-deluxe-2" data-room-phase="in_house"',
    );
    expect(board).toContain(
      'data-testid="hotel-room-board-stay-stay-1" data-room-phase="in_house"',
    );
    expect(board).toContain(
      "border-emerald-300 bg-emerald-50 text-emerald-950",
    );
    expect(board).toMatch(/감자[\s\S]*이용중/);
  });

  it("renders each active Shared Room Dog with its own mixed lifecycle badge", () => {
    const occupancy: SharedHotelOccupancy = {
      id: "shared-1", familyBookingId: "family-1", sharedRoomGroupId: "group-1",
      customerId: "customer-1", roomTypeId: "deluxe", roomTypeCode: "DELUXE",
      roomId: "deluxe-2", roomName: "DELUXE 2", occupiedFrom: "2026-08-05T06:00:00Z",
      occupiedUntil: "2026-08-08T02:00:00Z", status: "active", version: 1,
      capacityReservationId: "capacity-1", roomAllocationId: "allocation-1",
      capacityUsed: 1, dogCount: 3,
      members: [
        { id: "member-a", familyBookingMemberId: "family-a", hotelStayId: "stay-a", dogId: "dog-a", dogName: "망치", status: "active", joinedAt: "2026-08-05T06:00:00Z", leftAt: null },
        { id: "member-b", familyBookingMemberId: "family-b", hotelStayId: "stay-b", dogId: "dog-b", dogName: "몽치", status: "active", joinedAt: "2026-08-05T06:00:00Z", leftAt: null },
        { id: "member-c", familyBookingMemberId: "family-c", hotelStayId: "stay-c", dogId: "dog-c", dogName: "아주긴이름의반려견세번째", status: "active", joinedAt: "2026-08-05T06:00:00Z", leftAt: null },
      ],
    };
    const withDates = (id: string, dogName: string, checkIn: string, checkOut: string) => stay({
      id,
      dogName,
      checkedInAt: `${checkIn}T06:05:00Z`,
      scheduleEvents: stay().scheduleEvents.map((event) => ({
        ...event,
        schedule: { ...event.schedule, startsAt: `${event.eventKind === "check_in" ? checkIn : checkOut}T06:00:00Z` },
      })),
    });
    const staysById = new Map([
      ["stay-a", withDates("stay-a", "망치", "2026-08-13", "2026-08-15")],
      ["stay-b", withDates("stay-b", "몽치", "2026-08-14", "2026-08-16")],
      ["stay-c", stay({ id: "stay-c", dogName: "아주긴이름의반려견세번째", checkedInAt: "2026-08-05T06:05:00Z" })],
    ]);
    const august14 = renderToStaticMarkup(createElement(SharedRoomCard, { occupancy, staysById, selectedDate: "2026-08-14", onOpen: () => undefined }));
    expect(august14).toMatch(/망치[\s\S]*이용중/);
    expect(august14).toMatch(/몽치[\s\S]*입실/);
    expect(august14).toContain("아주긴이름의반려견세번째");
    expect(august14).toContain("함께 투숙 · 3마리 · 객실 1실");
    expect(august14).toContain("truncate");
    expect(august14).not.toMatch(/violet|purple|fuchsia/);
    expect(august14).toContain("border-emerald-300 bg-emerald-50 text-emerald-950");

    const august15 = renderToStaticMarkup(createElement(SharedRoomCard, { occupancy, staysById, selectedDate: "2026-08-15", onOpen: () => undefined }));
    expect(august15).toMatch(/망치[\s\S]*퇴실/);
    expect(august15).toMatch(/몽치[\s\S]*이용중/);
  });

  it("loads Shared Room member Stay models into the actual board and rerenders aggregate colors by date", () => {
    const member = (id: string, dogName: string, checkIn: string, checkOut: string) => allocatedStay({
      id, dogName, checkedInAt: `${checkIn}T06:05:00Z`,
      scheduleEvents: allocatedStay().scheduleEvents.map((event) => ({ ...event, schedule: { ...event.schedule, startsAt: `${event.eventKind === "check_in" ? checkIn : checkOut}T06:00:00Z` } })),
    });
    const dogA = member("stay-a", "망치", "2026-08-13", "2026-08-15");
    const dogB = member("stay-b", "몽치", "2026-08-14", "2026-08-16");
    const occupancy: SharedHotelOccupancy = {
      id: "shared-render", familyBookingId: "family-1", sharedRoomGroupId: "group-1", customerId: "customer-1",
      roomTypeId: "deluxe", roomTypeCode: "DELUXE", roomId: room.id, roomName: room.name,
      occupiedFrom: "2026-08-13T06:00:00Z", occupiedUntil: "2026-08-16T06:00:00Z", status: "active", version: 1,
      capacityReservationId: "capacity-1", roomAllocationId: "allocation-1", capacityUsed: 1, dogCount: 2,
      members: [
        { id: "member-a", familyBookingMemberId: "family-a", hotelStayId: dogA.id, dogId: "dog-a", dogName: dogA.dogName, status: "active", joinedAt: "2026-08-13T06:00:00Z", leftAt: null },
        { id: "member-b", familyBookingMemberId: "family-b", hotelStayId: dogB.id, dogId: "dog-b", dogName: dogB.dogName, status: "active", joinedAt: "2026-08-14T06:00:00Z", leftAt: null },
      ],
    };
    expect(sharedRoomCardStage(occupancy, new Map([[dogA.id, dogA], [dogB.id, dogB]]), "2026-08-14")).toBe("in_house");
    const august14 = renderBoard("2026-08-14", [], [occupancy], [dogA, dogB]);
    expect(august14).toMatch(/망치[\s\S]*이용중/);
    expect(august14).toMatch(/몽치[\s\S]*입실/);
    expect(august14).toContain("data-room-phase=\"in_house\"");

    const august15 = renderBoard("2026-08-15", [], [occupancy], [dogA, dogB]);
    expect(august15).toMatch(/망치[\s\S]*퇴실/);
    expect(august15).toMatch(/몽치[\s\S]*이용중/);
    expect(august15).not.toContain("data-room-phase=\"check_in\"");
  });

  it("reuses single-Dog visual tokens for all-check-in, all-in-house, and all-checkout Shared Rooms", () => {
    const occupancy: SharedHotelOccupancy = {
      id: "shared-colors", familyBookingId: "family-1", sharedRoomGroupId: "group-1", customerId: "customer-1",
      roomTypeId: "deluxe", roomTypeCode: "DELUXE", roomId: room.id, roomName: room.name,
      occupiedFrom: "2026-08-13T06:00:00Z", occupiedUntil: "2026-08-15T06:00:00Z", status: "active", version: 1,
      capacityReservationId: "capacity-1", roomAllocationId: "allocation-1", capacityUsed: 1, dogCount: 2,
      members: ["a", "b"].map((suffix) => ({ id: `member-${suffix}`, familyBookingMemberId: `family-${suffix}`, hotelStayId: `stay-${suffix}`, dogId: `dog-${suffix}`, dogName: `Dog ${suffix}`, status: "active" as const, joinedAt: "2026-08-13T06:00:00Z", leftAt: null })),
    };
    const members = (checkedInAt: string | null, checkedOutAt: string | null = null) => new Map(
      occupancy.members.map((member) => [member.hotelStayId, allocatedStay({ id: member.hotelStayId, dogName: member.dogName, checkedInAt, checkedOutAt })]),
    );
    expect(sharedRoomCardStage(occupancy, members(null), "2026-08-13")).toBe("check_in");
    expect(sharedRoomCardStage(occupancy, members("2026-08-13T06:05:00Z"), "2026-08-14")).toBe("in_house");
    expect(sharedRoomCardStage(occupancy, members("2026-08-13T06:05:00Z"), "2026-08-15")).toBe("check_out");
  });

  it("keeps a partial-checkout member out while preserving the remaining Dog status", () => {
    const active = { id: "member-a", familyBookingMemberId: "family-a", hotelStayId: "stay-a", dogId: "dog-a", dogName: "망치", status: "active" as const, joinedAt: "2026-08-05T06:00:00Z", leftAt: null };
    const occupancy = {
      id: "shared-2", familyBookingId: "family-1", sharedRoomGroupId: "group-1", customerId: "customer-1",
      roomTypeId: "deluxe", roomTypeCode: "DELUXE" as const, roomId: "deluxe-2", roomName: "DELUXE 2",
      occupiedFrom: "2026-08-05T06:00:00Z", occupiedUntil: "2026-08-08T02:00:00Z", status: "active" as const,
      version: 2, capacityReservationId: "capacity-1", roomAllocationId: "allocation-1", capacityUsed: 1 as const,
      dogCount: 2, members: [active, { ...active, id: "member-b", hotelStayId: "stay-b", dogId: "dog-b", dogName: "몽치", status: "completed" as const, leftAt: "2026-08-07T02:00:00Z" }],
    };
    const markup = renderToStaticMarkup(createElement(SharedRoomCard, { occupancy, staysById: new Map([["stay-a", stay({ id: "stay-a", checkedInAt: "2026-08-05T06:05:00Z" })]]), selectedDate: "2026-08-07", onOpen: () => undefined }));
    expect(markup).toContain("망치");
    expect(markup).toContain("이용중");
    expect(markup).not.toContain("몽치");
    expect(markup).toContain("함께 투숙 · 1마리 · 객실 1실");
  });
  it("separates a short card click from an intentional drag gesture", () => {
    expect(isHotelRoomBoardDragGesture(2, 3)).toBe(false);
    expect(isHotelRoomBoardDragGesture(6, 2)).toBe(false);
    expect(isHotelRoomBoardDragGesture(7, 0)).toBe(true);
    expect(isHotelRoomBoardDragGesture(5, 5)).toBe(true);
  });

  it("derives assign, reassign, and move from the existing Stay state", () => {
    const unassigned = stay();
    const assigned = stay({
      roomAllocations: [{
        id: "allocation-1",
        roomId: "room-1",
        roomName: "STANDARD-1",
        roomTypeId: "standard",
        allocatedFrom: "2026-08-05T06:00:00Z",
        allocatedUntil: "2026-08-08T02:00:00Z",
        assignmentReason: null,
        version: 1,
      }],
    });
    const checkedIn = stay({ ...assigned, checkedInAt: "2026-08-05T06:05:00Z" });
    const checkedOut = stay({ ...checkedIn, checkedOutAt: "2026-08-08T02:05:00Z" });

    expect(hotelRoomBoardDropAction(unassigned)).toBe("assign");
    expect(hotelRoomBoardDropAction(assigned)).toBe("reassign");
    expect(hotelRoomBoardDropAction(checkedIn)).toBe("move");
    expect(hotelRoomBoardDropAction(checkedOut)).toBeNull();
    expect(hotelRoomBoardOccupiesRoom(checkedIn)).toBe(true);
    expect(hotelRoomBoardOccupiesRoom(checkedOut)).toBe(false);
    expect(hotelRoomBoardOccupiesRoom({ ...checkedOut, checkedOutAt: null })).toBe(true);
  });

  it("keeps only active unassigned reservations in the drag source", () => {
    const unassigned = stay({ id: "unassigned" });
    const assigned = stay({
      id: "assigned",
      roomAllocations: [{
        id: "allocation-1",
        roomId: "room-1",
        roomName: "STANDARD-1",
        roomTypeId: "standard",
        allocatedFrom: "2026-08-05T06:00:00Z",
        allocatedUntil: "2026-08-08T02:00:00Z",
        assignmentReason: null,
        version: 1,
      }],
    });
    expect(hotelRoomBoardUnassigned([unassigned, assigned])).toEqual([unassigned]);
  });

  it("keeps pre-check-in and checked-in/no-checkout stays eligible for their respective unassign path", () => {
    const assigned = stay({
      roomAllocations: [{
        id: "allocation-1",
        roomId: "room-1",
        roomName: "STANDARD-1",
        roomTypeId: "standard",
        allocatedFrom: "2026-08-05T06:00:00Z",
        allocatedUntil: "2026-08-08T02:00:00Z",
        assignmentReason: null,
        version: 1,
      }],
    });
    expect(canDropHotelStayToUnassigned(assigned)).toBe(true);
    expect(
      canDropHotelStayToUnassigned({
        ...assigned,
        checkedInAt: "2026-08-05T06:05:00Z",
      }),
    ).toBe(true);
    expect(
      canDropHotelStayToUnassigned({
        ...assigned,
        checkedInAt: "2026-08-05T06:05:00Z",
        checkedOutAt: "2026-08-08T02:05:00Z",
      }),
    ).toBe(false);
  });

  it("distinguishes same-type and cross-type room targets", () => {
    const assigned = stay({
      roomAllocations: [{
        id: "allocation-1",
        roomId: "standard-1",
        roomName: "STANDARD-1",
        roomTypeId: "standard",
        allocatedFrom: "2026-08-05T06:00:00Z",
        allocatedUntil: "2026-08-08T02:00:00Z",
        assignmentReason: null,
        version: 1,
      }],
    });
    const baseRoom = {
      id: "standard-2",
      name: "STANDARD-2",
      roomTypeId: "standard",
      roomTypeCode: "STANDARD",
      roomTypeName: "STANDARD",
      isActive: true,
      sortOrder: 2,
    };
    expect(hotelRoomBoardRoomTarget(assigned, baseRoom, false)).toBe("same_type");
    expect(
      hotelRoomBoardRoomTarget(
        assigned,
        {
          ...baseRoom,
          id: "deluxe-1",
          name: "DELUXE-1",
          roomTypeId: "deluxe",
          roomTypeCode: "DELUXE",
          roomTypeName: "DELUXE",
        },
        false,
      ),
    ).toBe("change_type");
    expect(hotelRoomBoardRoomTarget(assigned, baseRoom, true)).toBe("blocked");
  });

  it("recommends the closest empty room in the existing room type", () => {
    const rooms: HotelRoomSnapshot[] = [1, 2, 3, 4].map((sortOrder) => ({
      id: `standard-${sortOrder}`,
      name: `STANDARD-${sortOrder}`,
      roomTypeId: "standard",
      roomTypeCode: "STANDARD",
      roomTypeName: "STANDARD",
      isActive: true,
      sortOrder,
    }));
    const assigned = stay({
      roomAllocations: [{
        id: "allocation-1",
        roomId: "standard-3",
        roomName: "STANDARD-3",
        roomTypeId: "standard",
        allocatedFrom: "2026-08-05T06:00:00Z",
        allocatedUntil: "2026-08-08T02:00:00Z",
        assignmentReason: null,
        version: 1,
      }],
    });
    expect(
      hotelRoomBoardRecommendedRoom(
        assigned,
        rooms,
        new Set(["standard-2", "standard-3"]),
      )?.id,
    ).toBe("standard-4");
  });

  it("uses the selected KST work date for board colors", () => {
    const reservation = stay();
    expect(hotelRoomBoardStage(reservation, "2026-08-05")).toBe("check_in");
    expect(hotelRoomBoardStage(reservation, "2026-08-06")).toBe("in_house");
    expect(hotelRoomBoardStage(reservation, "2026-08-08")).toBe("check_out");
  });

  it("shows the actual KST check-in time and hides technical time for unspecified schedules", () => {
    expect(hotelRoomBoardCheckInTime(stay())).toBe("15:00");
    const unspecified = stay({
      scheduleEvents: stay().scheduleEvents.map((event) =>
        event.eventKind === "check_in"
          ? {
              ...event,
              schedule: { ...event.schedule, timeUnspecified: true },
            }
          : event,
      ),
    });
    expect(hotelRoomBoardCheckInTime(unspecified)).toBe("시간 미정");
  });

  it("routes same-type and cross-type drops only through Hotel RPC repository functions", () => {
    const page = readFileSync(resolve(import.meta.dirname, "./HotelOperations.tsx"), "utf8");
    expect(page).toContain("assignHotelRoom(stay.id");
    expect(page).toContain("reassignHotelRoomBeforeCheckIn(stay.id");
    expect(page).toContain("moveHotelRoomSameType(stay.id");
    expect(page).toContain("unassignHotelRoomBeforeCheckIn(");
    expect(page).toContain("changeRoomTypeBeforeCheckIn(");
    expect(page).toContain("changeRoomTypeAfterCheckIn(");
    expect(page).not.toContain("from(\"hotel_room_allocations\")");
    expect(page).toContain("호실을 변경할 수 없습니다");
    expect(page).toContain("message: error.message");
    expect(page).toContain("확인 코드:");
    expect(page).toContain("카드 위치는 변경되지 않았습니다.");
    expect(page).toContain("객실 배정을 해제할까요?");
    expect(page).toContain("예약은 유지되며 호실 미배정 상태로 이동합니다.");
    expect(page).toContain("sharedHotelRoomRepository.unassign");
    expect(page).toContain("sharedHotelRoomRepository.reverseCheckInAndUnassign");
    expect(page).toContain("객실 유형을 변경할까요?");
    expect(page).toContain("이전 유형");
    expect(page).toContain("새 유형");
    expect(page).toContain("이전 호실");
    expect(page).toContain("새 호실");
    expect(page).toContain("allowCrossTypeChange={isHotelOperator}");
    expect(page).toContain("allowCheckInReversal={isHotelOperator}");
    expect(page).toContain("isHotelSettingsManager && snapshot.settings");
  });

  it("keeps keyed room shells in one presentation parent per room type", () => {
    const board = normalizeVisualSystemD(readFileSync(resolve(import.meta.dirname, "./HotelRoomBoard.tsx"), "utf8"));
    const presentation = readFileSync(resolve(import.meta.dirname, "./HotelRoomBoardPresentation.tsx"), "utf8");
    expect(board).toContain("<RoomBoardDesktopGroup");
    expect(presentation).toContain("hotel-room-plate-layout");
    expect(board).toContain("rooms.map(room => renderRoomCell(room))");
    expect(board).not.toContain("2xl:grid-cols-6");
    expect(board).toContain('className="hotel-board-surface mb-6 overflow-hidden"');
  });

  it("places the unassigned queue above the room rows as a horizontal strip", () => {
    const board = normalizeVisualSystemD(readFileSync(resolve(import.meta.dirname, "./HotelRoomBoard.tsx"), "utf8"));
    expect(board).toContain("flex gap-3 overflow-x-auto");
    expect(board).toContain("flex-[0_0_260px]");
    expect(board).not.toContain("md:grid-cols-[minmax(260px,32%)");
  });

  it("separates eligible rooms, the active hover target, and duplicate drop protection", () => {
    const board = normalizeVisualSystemD(readFileSync(resolve(import.meta.dirname, "./HotelRoomBoard.tsx"), "utf8"));
    expect(board).toContain("border-dashed border-primary/55");
    expect(board).toContain("isHoveredDropTarget");
    expect(board).toContain("border-2 border-solid border-primary");
    expect(board).toContain("if (dropCommittedRef.current) return");
    expect(board).toContain('targetState !== "change_type" || allowCrossTypeChange');
    expect(board).toContain("hotelRoomBoardRecommendedRoom");
    expect(board).toContain("같은 유형에서 가장 가까운 빈 호실");
    expect(board).toContain("ring-emerald-300/45");
    expect(board).toContain("scale-[1.04]");
    expect(board).toContain("rotate-[1.25deg]");
    expect(board).toContain("hotel-room-drop-settle");
    expect(board).toContain("hotel-room-card-return");
    expect(board).toContain("hotel-room-card-absorb");
    expect(board).toContain("data-room-phase");
    expect(board).toContain("stageBadgeClass");
    expect(board).toContain("<RoomBoardCellFrame");
    expect(readFileSync(resolve(import.meta.dirname, "./HotelRoomBoardPresentation.tsx"), "utf8")).toContain("min-h-[5.5rem]");
    expect(board).toContain("setDragImage(preview, offsetX, offsetY)");
    expect(board).toContain("같은 유형에서 가장 가까운 빈 호실");
  });

  it("offers a five-second undo using only existing Hotel room RPCs", () => {
    const page = readFileSync(resolve(import.meta.dirname, "./HotelOperations.tsx"), "utf8");
    expect(page).toContain("offerRoomBoardUndo");
    expect(page).toContain("}, 5000)");
    expect(page).toContain("배정 취소");
    expect(page).toContain("Room Board 직전 배정 취소");
    expect(page).toContain("Room Board 재배정 되돌리기");
    expect(page).toContain("Room Board 객실 유형 이동 되돌리기");
    expect(page).not.toContain("from(\"hotel_room_allocations\")");
  });

  it("finishes a first room assignment without opening a second check-in modal", () => {
    const page = readFileSync(resolve(import.meta.dirname, "./HotelOperations.tsx"), "utf8");
    expect(page).not.toContain('hotelStayDayPhase(latestStay, selectedDate) === "입실"');
    expect(page).toContain('message: allocation ? "호실을 변경했습니다." : "호실을 배정했습니다."');
  });

  it("keeps Room Board versions fresh and blocks duplicate in-flight mutations", () => {
    const page = readFileSync(resolve(import.meta.dirname, "./HotelOperations.tsx"), "utf8");
    expect(page).toContain("latestRoomBoardStayRef");
    expect(page).toContain("rememberLatestRoomBoardStay(returnedStay)");
    expect(page).toContain("roomBoardInFlightRef.current.has(stay.id)");
    expect(page).toContain("roomBoardInFlightRef.current.add(stay.id)");
    expect(page).toContain("roomBoardInFlightRef.current.delete(stay.id)");
    expect(page).toContain("refreshRoomBoardAfterFailure(stay.id)");
    expect(page).toContain("const operationRequestId = requestId()");
  });

  it("keeps cross-type moves to one confirmation and makes in-house reason optional", () => {
    const page = readFileSync(resolve(import.meta.dirname, "./HotelOperations.tsx"), "utf8");
    expect(page).toContain('title="객실 유형을 변경할까요?"');
    expect(page).toContain('label="이동 사유 (선택)"');
    expect(page).toContain("useCurrentTime: Boolean(stay.checkedInAt)");
    expect(page).toContain("pendingRoomBoardAction.useCurrentTime");
    expect(page).toContain("new Date().toISOString()");
    expect(page).toContain("입력하지 않으면 기본 사유로 기록됩니다.");
  });

  it("promotes the Room Board summary and keeps the reservation list collapsed", () => {
    const board = normalizeVisualSystemD(readFileSync(resolve(import.meta.dirname, "./HotelRoomBoard.tsx"), "utf8"));
    const page = readFileSync(resolve(import.meta.dirname, "./HotelOperations.tsx"), "utf8");
    expect(board).toContain("hotelRoomBoardDateCopy[dateMode].title");
    expect(board).toContain('["빈방", boardSummary.empty');
    expect(board).not.toContain('["이용중", boardSummary.inHouse');
    expect(board).toContain('needsClassificationReview');
    expect(board).toContain('선택일 분류 확인 필요');
    expect(board).toContain('<HotelSelectedDateSummary');
    expect(board).toContain('미배정 확인 필요');
    expect(board).toContain('revealSupport(arrivalRef.current)');
    expect(board).toContain('selectedDateIsToday ? "오늘 입실" : "입실"');
    expect(board).toContain('selectedDateIsToday ? "오늘 퇴실" : "퇴실"');
    expect(page).toContain("useState(false)");
    expect(page).toContain("예약 목록");
    expect(page).not.toContain("상세 현황 및 예약 목록");
    expect(page).toContain("showSupportDetails ? (");
  });
});


describe('today assigned arrival visibility', () => {
  it('keeps a 15:30 assigned arrival visible before its interval starts', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-08-13T05:19:00Z'));
    try {
      const base = allocatedStay();
      const incoming = allocatedStay({dogName:'합성 예정견', roomAllocations:base.roomAllocations.map(item=>({...item,allocatedFrom:'2026-08-13T06:30:00Z'})), scheduleEvents:base.scheduleEvents.map(item=>item.eventKind==='check_in'?{...item,schedule:{...item.schedule,startsAt:'2026-08-13T06:30:00Z'}}:item)});
      const markup = renderToStaticMarkup(createElement(HotelRoomBoard, {
        snapshot:snapshot([incoming]),selectedDate:'2026-08-13',selectedDateIsToday:true,dateMode:'TODAY',processing:false,
        allowCrossTypeChange:false,onOpenStay:()=>undefined,onDropStay:()=>undefined,onUnassignStay:()=>undefined,
      }));
      expect(markup).toContain('hotel-assigned-arrival-stay-1');
      expect(markup).toContain('합성 예정견');
      expect(hotelRoomBoardOccupiesRoom(incoming,'2026-08-13T05:19:00Z')).toBe(false);
    } finally {vi.useRealTimers();}
  });
});
