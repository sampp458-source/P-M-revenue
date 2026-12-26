import type { HotelStay } from './hotelOperationsRepository';
import type { SharedHotelOccupancy } from '../platform/multiDogSharedRoomContract';
import { activeHotelAllocation, hotelStayScheduleEvent, seoulInputParts } from './hotelOperationsUi';

/** Read-only arrival projection. Never used for physical occupancy, capacity or drop eligibility. */
export function hotelAssignedArrivals(stays: readonly HotelStay[], shared: readonly SharedHotelOccupancy[], date: string) {
  const result = new Map<string, HotelStay[]>();
  for (const stay of new Map(stays.map(item => [item.id, item])).values()) {
    if (stay.archivedAt || stay.administrativeClosure || stay.checkedInAt || stay.checkedOutAt) continue;
    const arrival = hotelStayScheduleEvent(stay, 'check_in');
    if (!arrival || seoulInputParts(arrival.startsAt).date !== date) continue;
    // Use the arrival event's allocation, not the current clock or a later room move.
    const allocation = activeHotelAllocation(stay, arrival.startsAt) ?? (arrival.timeUnspecified
      ? [...stay.roomAllocations].sort((a, b) => a.allocatedFrom.localeCompare(b.allocatedFrom)).find(item =>
        seoulInputParts(item.allocatedFrom).date <= date &&
        (item.allocatedUntil === 'infinity' || new Date(item.allocatedUntil).getTime() > new Date(`${date}T00:00:00+09:00`).getTime()))
      : null);
    const roomId = shared.find(item => item.status === 'active' &&
      item.members.some(member => member.status === 'active' && member.hotelStayId === stay.id))?.roomId ?? allocation?.roomId;
    if (roomId) result.set(roomId, [...(result.get(roomId) ?? []), stay]);
  }
  return result;
}

export function hotelAssignedArrivalLabel(stay: HotelStay) {
  const arrival = hotelStayScheduleEvent(stay, 'check_in');
  return `입실 예정 · ${arrival?.timeUnspecified ? '시간 미정' : arrival ? seoulInputParts(arrival.startsAt).time : '시간 확인'}`;
}
