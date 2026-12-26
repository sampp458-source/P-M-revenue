// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HotelRoomBoard, hotelRoomBoardOccupiesRoom } from './HotelRoomBoard';
import { hotelAssignedArrivals, hotelAssignedArrivalLabel } from './hotelAssignedArrivals';
import type { HotelStay, HotelOperationsSnapshot } from './hotelOperationsRepository';
import type { SharedHotelOccupancy } from '../platform/multiDogSharedRoomContract';
const schedule = (eventKind: "check_in" | "check_out", startsAt: string) => ({
  eventKind,
  schedule: {
    id: `${eventKind}-${startsAt}`,
    title: eventKind,
    memo: null,
    startsAt,
    endsAt: startsAt,
    timeUnspecified: false,
    status: "scheduled" as const,
    calendarId: "calendar-1",
    scheduleTypeId: "hotel",
    assignees: [],
  },
});

const hotelStay = (overrides: Partial<HotelStay> = {}): HotelStay => ({
  id: "stay-1",
  dogId: "dog-1",
  dogName: "아주긴이름의장기호텔반려견",
  customerId: "customer-1",
  customerName: "보호자",
  customerPhone: null,
  version: 1,
  requestId: "request-1",
  checkedInAt: "2026-08-13T06:05:00Z",
  checkedInBy: "owner-1",
  checkedOutAt: null,
  checkedOutBy: null,
  createdBy: "owner-1",
  createdAt: "2026-08-12T00:00:00Z",
  updatedAt: "2026-08-12T00:00:00Z",
  archivedAt: null,
  capacityReservation: {
    id: "capacity-1",
    roomTypeId: "deluxe",
    roomTypeCode: "DELUXE",
    roomTypeName: "DELUXE",
    reservedFrom: "2026-08-13T06:00:00Z",
    reservedUntil: "2026-08-16T02:00:00Z",
    quantity: 1,
  },
  scheduleEvents: [
    schedule("check_in", "2026-08-13T06:00:00Z"),
    schedule("check_out", "2026-08-16T02:00:00Z"),
  ],
  roomAllocations: [{
    id: "allocation-1",
    roomId: "deluxe-1",
    roomName: "DELUXE 1",
    roomTypeId: "deluxe",
    allocatedFrom: "2026-08-13T06:00:00Z",
    allocatedUntil: "2026-08-16T02:00:00Z",
    assignmentReason: null,
    version: 1,
  }],
  ...overrides,
});


const incoming = (overrides: Partial<HotelStay> = {}) => hotelStay({
  checkedInAt:null, checkedInBy:null, dogName:'합성 예정견',
  scheduleEvents:[schedule('check_in','2026-08-13T06:30:00Z'),schedule('check_out','2026-08-16T02:00:00Z')],
  roomAllocations:[{...hotelStay().roomAllocations[0],allocatedFrom:'2026-08-13T06:30:00Z'}],
  ...overrides,
});
const data = (stays: HotelStay[]): HotelOperationsSnapshot => ({
  date:'2026-08-13',settings:null,stays,unassignedFuture:[],
  rooms:[{id:'deluxe-1',name:'DELUXE 1',roomTypeId:'deluxe',roomTypeCode:'DELUXE',roomTypeName:'DELUXE',isActive:true,sortOrder:1}],
  roomTypes:[{id:'deluxe',code:'DELUXE',name:'DELUXE',activeRooms:1,reservedPeak:1,checkedInNow:0,allocatedNow:0,reservedNow:1,unassignedNow:0,physicallyEmpty:1,confirmedRemaining:0}],
});
const props = (stays: HotelStay[]) => ({snapshot:data(stays),selectedDate:'2026-08-13',selectedDateIsToday:true,dateMode:'TODAY' as const,processing:false,allowCrossTypeChange:false,onOpenStay:vi.fn(),onDropStay:vi.fn(),onUnassignStay:vi.fn()});
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-08-13T05:19:00Z'));
  vi.stubGlobal('matchMedia',vi.fn((query:string) => ({matches:query==='(max-width: 767px)',media:query,addEventListener:vi.fn(),removeEventListener:vi.fn()})));
});
afterEach(() => {cleanup();vi.useRealTimers();vi.unstubAllGlobals();});

describe('assigned arrivals without changing physical occupancy', () => {
  it.each(['2026-08-13T05:19:00Z','2026-08-13T06:30:00Z','2026-08-13T07:00:00Z'])('keeps the assigned arrival and detail link at %s', now => {
    vi.setSystemTime(new Date(now)); const p=props([incoming()]); render(<HotelRoomBoard {...p}/>);
    const room=screen.getByTestId('hotel-room-board-room-deluxe-1');
    expect(room).toHaveTextContent('합성 예정견');expect(room).toHaveTextContent('입실 예정');
    fireEvent.click(room);expect(p.onOpenStay).toHaveBeenCalledWith('stay-1');
    fireEvent.click(screen.getByTestId('hotel-assigned-arrival-stay-1'));
    expect(p.onOpenStay).toHaveBeenCalledTimes(2);expect(p.onDropStay).not.toHaveBeenCalled();
    expect(hotelRoomBoardOccupiesRoom(incoming(),now)).toBe(now>='2026-08-13T06:30:00Z');
  });
  it('preserves the physical occupant and opens both details during turnover', () => {
    const current=hotelStay({id:'current',dogName:'합성 이용견',checkedInAt:'2026-08-12T06:00:00Z',roomAllocations:[{...hotelStay().roomAllocations[0],allocatedFrom:'2026-08-12T06:00:00Z'}]});
    const p=props([current,incoming()]);render(<HotelRoomBoard {...p}/>);
    const room=screen.getByTestId('hotel-room-board-room-deluxe-1');
    expect(room).toHaveTextContent('합성 이용견');expect(room).toHaveTextContent('합성 예정견');
    fireEvent.click(room);const detail=screen.getByRole('dialog');
    fireEvent.click(within(detail).getByTestId('hotel-room-planned-stay-1'));
    expect(p.onOpenStay).toHaveBeenCalledWith('stay-1');expect(p.onUnassignStay).not.toHaveBeenCalled();
  });
  it('updates an edited arrival time on refresh while preserving the assigned room', () => {
    const p=props([incoming()]);const view=render(<HotelRoomBoard {...p}/>);
    const changed=incoming({scheduleEvents:[schedule('check_in','2026-08-13T09:00:00Z'),schedule('check_out','2026-08-16T02:00:00Z')],roomAllocations:[{...incoming().roomAllocations[0],allocatedFrom:'2026-08-13T09:00:00Z'}]});
    view.rerender(<HotelRoomBoard {...props([changed])}/>);
    expect(screen.getByTestId('hotel-assigned-arrival-stay-1')).toHaveTextContent('18:00');
    expect(screen.getByTestId('hotel-room-board-room-deluxe-1')).toHaveTextContent('합성 예정견');
  });
  it('shows unknown arrival time using the same-day allocation without inventing physical occupancy', () => {
    const item=incoming({scheduleEvents:[{...schedule('check_in','2026-08-12T15:00:00Z'),schedule:{...schedule('check_in','2026-08-12T15:00:00Z').schedule,timeUnspecified:true}}]});
    expect(hotelAssignedArrivals([item],[],'2026-08-13').get('deluxe-1')).toEqual([item]);
    expect(hotelAssignedArrivalLabel(item)).toBe('입실 예정 · 시간 미정');
  });
  it('does not mislabel unassigned, completed, checked in, cancelled or other-day stays', () => {
    const items=[incoming({roomAllocations:[]}),incoming({checkedInAt:'2026-08-13T04:00:00Z'}),incoming({checkedOutAt:'2026-08-13T04:00:00Z'}),incoming({archivedAt:'2026-08-13T04:00:00Z'})];
    for(const item of items) expect(hotelAssignedArrivals([item],[],'2026-08-13').size).toBe(0);
    expect(hotelAssignedArrivals([incoming()],[],'2026-08-14').size).toBe(0);
  });
  it('keeps shared members on one room and deduplicates snapshot overlaps', () => {
    const a=incoming({roomAllocations:[]}),b=incoming({id:'stay-2',dogName:'합성 동숙견',roomAllocations:[]});
    const shared: SharedHotelOccupancy={id:'shared',familyBookingId:'family',sharedRoomGroupId:'group',customerId:'customer',
      roomId:'deluxe-1',roomName:'DELUXE 1',roomTypeId:'deluxe',roomTypeCode:'DELUXE',occupiedFrom:'2026-08-13T06:30:00Z',occupiedUntil:'2026-08-16T02:00:00Z',status:'active',version:1,capacityReservationId:'capacity',roomAllocationId:'allocation',capacityUsed:1,dogCount:2,
      members:[a,b].map(item=>({id:`member-${item.id}`,familyBookingMemberId:`family-${item.id}`,hotelStayId:item.id,dogId:item.dogId,dogName:item.dogName,status:'active',joinedAt:'2026-08-13T06:30:00Z',leftAt:null}))};
    expect(hotelAssignedArrivals([a,a,b],[shared],'2026-08-13').get('deluxe-1')?.map(item=>item.id)).toEqual(['stay-1','stay-2']);
    render(<HotelRoomBoard {...props([a,b])} sharedOccupancies={[shared]} sharedMemberStays={[a,b]}/>);
    expect(screen.getByTestId('hotel-room-board-room-deluxe-1')).toHaveTextContent('합성 동숙견');
    expect(screen.getAllByTestId(/^hotel-assigned-arrival-/)).toHaveLength(2);
  });
  it('keeps selected-date capacity and counts assigned rooms once through turnover', () => {
    vi.stubGlobal('matchMedia',vi.fn((query:string) => ({matches:false,media:query,addEventListener:vi.fn(),removeEventListener:vi.fn()})));
    const p=props([incoming()]);p.snapshot.selectedDateUnassigned={date:'2026-08-13',count:0,singleStayIds:[],sharedGroupIds:[],items:[]};
    render(<HotelRoomBoard {...p}/>);
    const summary=screen.getByRole('region',{name:'선택일 계획 요약'});
    expect(within(summary).getByText('배정').parentElement).toHaveTextContent('배정1실');
    expect(within(summary).getByText('DELUXE').parentElement).toHaveTextContent('DELUXE0실');
    expect(within(summary).getByText('미배정').parentElement).toHaveTextContent('미배정0건');
    expect(screen.queryByTestId('hotel-room-board-arrival-drop-zone')).not.toBeInTheDocument();
  });
  it('chooses the arrival room rather than a later room move', () => {
    const item=incoming({roomAllocations:[...incoming().roomAllocations,{...incoming().roomAllocations[0],id:'later',roomId:'deluxe-2',allocatedFrom:'2026-08-14T06:00:00Z'}]});
    expect([...hotelAssignedArrivals([item],[],'2026-08-13').keys()]).toEqual(['deluxe-1']);
  });
  it('does not add today-only projections to past or future board modes', () => {
    const p=props([incoming()]);const view=render(<HotelRoomBoard {...p} selectedDateIsToday={false} dateMode="FUTURE"/>);
    expect(screen.queryByTestId('hotel-assigned-arrival-stay-1')).not.toBeInTheDocument();
    view.rerender(<HotelRoomBoard {...p} selectedDateIsToday={false} dateMode="PAST"/>);
    expect(screen.queryByTestId('hotel-assigned-arrival-stay-1')).not.toBeInTheDocument();
  });
});
