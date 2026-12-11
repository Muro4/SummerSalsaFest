import { STAY_NIGHTS, hotelRate, isPrice } from "./rooms";
import { promoterRateOf } from "./promoter-compat";

// settings/hotel_financials holds {[hotelId]: {defaultRate, adjustments, promoterRate}};
// settings/hotel_deposits holds {[hotelId]: deposit}. All amounts are EUR.
export function hotelSettings(hotelId, financials, deposits, rooms) {
  const saved = financials[hotelId] || {};
  return {
    defaultRate: saved.defaultRate ?? rooms.find(room => room.hotelId === hotelId)?.pricePerPersonPerNight ?? 0,
    deposit: deposits[hotelId] ?? 0,
    adjustments: saved.adjustments ?? 0,
    promoterRate: isPrice(promoterRateOf(saved)) ? promoterRateOf(saved) : null,
  };
}

// What the festival owes the hotel for a room: hotel rate × nights of each confirmed guest.
export function roomCost(room) {
  return room.occupants.reduce((sum, occupant) => sum + (occupant.days || STAY_NIGHTS) * hotelRate(room), 0);
}

export function hotelSummary(rooms, settings) {
  const total = rooms.reduce((sum, room) => sum + roomCost(room), 0);
  return {
    guests: rooms.reduce((sum, room) => sum + room.occupants.length, 0),
    held: rooms.reduce((sum, room) => sum + room.locks.length, 0),
    beds: rooms.reduce((sum, room) => sum + room.capacity, 0),
    free: rooms.reduce((sum, room) => sum + room.available, 0),
    total,
    remaining: total + settings.adjustments - settings.deposit,
  };
}
