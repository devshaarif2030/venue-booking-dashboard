import { addDays, clock, dayNumber, daysBetween, weekday, type ISODate } from "./dates";
import { roomHire } from "./pricing";
import type { Booking, PriceBook, Room, Slot } from "./types";

const span = (s: Slot) => {
  const day = dayNumber(s.date) * 1440;
  return { from: day + s.start, to: day + s.end };
};

export type Clash = "overlap" | "turnaround" | null;

/** Two events clash when they overlap, or when the gap between them is too short to reset the room. */
export function clash(a: Slot, b: Slot, turnaround: number): Clash {
  if (a.roomId !== b.roomId) return null;
  const x = span(a);
  const y = span(b);
  if (x.from < y.to && y.from < x.to) return "overlap";
  if (x.from < y.to + turnaround && y.from < x.to + turnaround) return "turnaround";
  return null;
}

export interface SlotCheck {
  /** free: open. second: only holds are in the way, so this can join as second hold. blocked: cannot be placed. */
  level: "free" | "second" | "blocked";
  /** Short enough for a diary cell. */
  short: string;
  reason: string;
  against: Booking[];
}

export const isLive = (b: Booking) => b.status !== "released";

export function clashesWith(slot: Slot, bookings: Booking[], room: Room, ignoreId?: string) {
  return bookings.filter((b) => b.id !== ignoreId && isLive(b) && clash(slot, b, room.turnaround));
}

export function checkSlot(slot: Slot, guests: number, bookings: Booking[], rooms: Room[], today: ISODate, ignoreId?: string): SlotCheck {
  const blocked = (short: string, reason: string, against: Booking[] = []): SlotCheck => ({ level: "blocked", short, reason, against });
  const room = rooms.find((r) => r.id === slot.roomId);
  if (!room) return blocked("No room", "This room no longer exists.");
  if (daysBetween(today, slot.date) < 0) return blocked("Past", "This date has passed.");
  if (slot.end <= slot.start) return blocked("Check times", "The event has to end after it starts.");
  if (guests > room.capacity) return blocked(`Max ${room.capacity}`, `${room.name} takes ${room.capacity} guests and this event has ${guests}.`);

  const against = clashesWith(slot, bookings, room, ignoreId);
  const firm = against.find((b) => b.status !== "hold");
  if (firm) {
    return clash(slot, firm, room.turnaround) === "overlap"
      ? blocked("Booked", `${firm.client} has ${room.name} from ${clock(firm.start)} to ${clock(firm.end)}.`, against)
      : blocked("No reset time", `${room.name} needs ${room.turnaround / 60} hours to reset, and ${firm.client} is too close.`, against);
  }
  if (against.length > 1) return blocked("2 holds", `${room.name} already has two holds at this time.`, against);
  if (against.length === 1) {
    return { level: "second", short: "2nd hold", reason: `${against[0].client} has the first hold. You can add a second hold behind it.`, against };
  }
  return { level: "free", short: "Free", reason: `${room.name} is free.`, against };
}

/** Position of a hold among the holds it competes with: 1 is the first hold. */
export function holdRank(b: Booking, bookings: Booking[], room: Room): number {
  if (b.status !== "hold") return 1;
  return 1 + clashesWith(b, bookings, room, b.id).filter((o) => o.status !== "hold" || o.placed < b.placed).length;
}

export interface Suggestion {
  slot: Slot;
  room: Room;
  hire: number;
  why: string;
}

/** Up to `limit` open slots near the wanted date: right size of room first, then closest date, then lower price. */
export function suggest(
  want: { date: ISODate; start: number; end: number; guests: number },
  bookings: Booking[],
  book: PriceBook,
  today: ISODate,
  limit = 3,
): Suggestion[] {
  const offsets = [0, -1, 1, -7, 7, -2, 2, -14, 14, -6, 6, -8, 8, 21, 28];
  const found: (Suggestion & { score: number })[] = [];
  for (const off of offsets) {
    const date = addDays(want.date, off);
    for (const room of book.rooms) {
      const slot = { roomId: room.id, date, start: want.start, end: want.end };
      if (checkSlot(slot, want.guests, bookings, book.rooms, today).level !== "free") continue;
      const hire = roomHire(book, slot);
      const emptySeats = (room.capacity - want.guests) / room.capacity;
      const sameWeekday = weekday(date) === weekday(want.date);
      found.push({
        slot,
        room,
        hire,
        why: off === 0 ? "Requested date" : sameWeekday ? "Same day, another week" : "Close to the date",
        score: Math.abs(off) + (sameWeekday ? 0 : 3) + emptySeats * 5 + hire / 5000,
      });
    }
  }
  found.sort((a, b) => a.score - b.score);
  const picked: Suggestion[] = [];
  for (const s of found) {
    if (picked.length === limit) break;
    // Two rooms on one date is a useful choice, a third is noise.
    if (picked.filter((p) => p.slot.date === s.slot.date).length < 2) picked.push(s);
  }
  return picked;
}
