import { addDays, clock, longDate, money, shortDate, type ISODate } from "./dates";
import { agree, paidSoFar, quote, schedule, termsFor } from "./pricing";
import { USUAL_HOURS } from "./parse";
import { checkSlot, clash, clashesWith, holdRank } from "./slots";
import type { Booking, DrinksId, Enquiry, EnquiryDetails, EventType, FoodId, PriceBook, Slot } from "./types";

export interface Data {
  bookings: Booking[];
  enquiries: Enquiry[];
  prices: PriceBook;
  /** Used for ids and hold order. */
  counter: number;
}

/** Every action returns the new data and a sentence for the person, or just the reason it was refused. */
export type Outcome = { ok: true; data: Data; message: string; id?: string } | { ok: false; message: string };
const refuse = (message: string): Outcome => ({ ok: false, message });

export const HOLD_DAYS = 7;
export const CHALLENGE_DAYS = 2;

export const USUAL_MENU: Record<EventType, [FoodId, DrinksId]> = {
  Wedding: ["plated", "wine"],
  Conference: ["buffet", "soft"],
  Birthday: ["buffet", "wine"],
  "Corporate dinner": ["plated", "wine"],
  "Product launch": ["canapes", "open"],
  "Charity gala": ["plated", "wine"],
  Workshop: ["buffet", "soft"],
};

const roomOf = (data: Data, id: string) => data.prices.rooms.find((r) => r.id === id)!;
const patch = (data: Data, id: string, change: (b: Booking) => Booking): Data => ({
  ...data,
  bookings: data.bookings.map((b) => (b.id === id ? change(b) : b)),
});
const logged = (b: Booking, date: ISODate, text: string): Booking => ({ ...b, log: [{ date, text }, ...b.log] });

/** Before a signed booking changes, its instalments are fixed at what the client was told. */
const changed = (b: Booking, prices: Data["prices"], today: ISODate) => (b.contractSent ? { changedOn: today, terms: b.terms ?? termsFor(b, quote(b, prices).total) } : {});
/** The hold ahead of this one, if there is one. */
export const firstHold = (data: Data, b: Booking) =>
  clashesWith(b, data.bookings, roomOf(data, b.roomId), b.id).find((o) => o.status === "hold" && o.placed < b.placed);

/** The hours to use for an enquiry: the client's, or the usual ones for that kind of event. */
export function enquiryHours(read: EnquiryDetails): [number, number] {
  return read.start !== null && read.end !== null ? [read.start, read.end] : USUAL_HOURS[read.type ?? "Corporate dinner"];
}

export function placeEnquiry(data: Data, enquiryId: string, slot: Slot, today: ISODate): Outcome {
  const e = data.enquiries.find((x) => x.id === enquiryId);
  if (!e) return refuse("This enquiry is no longer in the inbox.");
  if (!e.read.guests) return refuse("Add the guest count first, so the room size can be checked.");
  const check = checkSlot(slot, e.read.guests, data.bookings, data.prices.rooms, today);
  if (check.level === "blocked") return refuse(check.reason);
  const type = e.read.type ?? "Corporate dinner";
  const [food, drinks] = USUAL_MENU[type];
  const id = `b${data.counter}`;
  const room = roomOf(data, slot.roomId);
  const booking: Booking = {
    ...slot,
    id,
    client: e.read.client ?? "Unnamed client",
    email: e.read.email ?? "",
    type,
    guests: e.read.guests,
    status: "hold",
    placed: data.counter,
    holdUntil: addDays(today, HOLD_DAYS),
    contractSent: null,
    food,
    drinks,
    agreed: agree(data.prices, slot, food, drinks),
    payments: [],
    notes: "",
    log: [
      { date: today, text: check.level === "second" ? `Second hold placed behind ${check.against[0].client}` : "Hold placed" },
      { date: e.received, text: `Enquiry received by ${e.source}` },
    ],
  };
  return {
    ok: true,
    id,
    data: { ...data, counter: data.counter + 1, bookings: [...data.bookings, booking], enquiries: data.enquiries.filter((x) => x.id !== enquiryId) },
    message:
      check.level === "second"
        ? `Second hold for ${booking.client}, behind ${check.against[0].client}.`
        : `${booking.client} is pencilled in for ${shortDate(slot.date)}, ${room.name}. Hold ends ${shortDate(booking.holdUntil!)}.`,
  };
}

export function moveBooking(data: Data, id: string, slot: Slot, today: ISODate): Outcome {
  const b = data.bookings.find((x) => x.id === id);
  if (!b) return refuse("This booking no longer exists.");
  if (b.roomId === slot.roomId && b.date === slot.date && b.start === slot.start && b.end === slot.end) {
    return { ok: true, id, data, message: `${b.client} stays where it is.` };
  }
  const check = checkSlot(slot, b.guests, data.bookings, data.prices.rooms, today, id);
  if (check.level === "blocked") return refuse(check.reason);
  if (check.level === "second" && b.status !== "hold") {
    return refuse(`${check.against[0].client} holds this slot. Release that hold before moving a signed booking here.`);
  }
  const hire = agree(data.prices, slot, b.food, b.drinks).hire;
  const diff = hire - b.agreed.hire;
  const room = roomOf(data, slot.roomId);
  // A hold only joins the back of the queue behind clients it was not already competing with.
  const joinsQueue = check.against.some((o) => !clash(b, o, room.turnaround));
  const next = patch(data, id, (x) =>
    logged({ ...x, ...slot, ...changed(x, data.prices, today), placed: joinsQueue ? data.counter : x.placed, agreed: { ...x.agreed, hire } }, today, `Moved to ${shortDate(slot.date)}, ${room.name}, ${clock(slot.start)}`),
  );
  const price = diff === 0 ? "Room hire is unchanged." : `Room hire is ${money(Math.abs(diff))} ${diff > 0 ? "more" : "less"}.`;
  return { ok: true, id, data: { ...next, counter: data.counter + 1 }, message: `${b.client} moved to ${shortDate(slot.date)}, ${room.name}. ${price}` };
}

export function editBooking(data: Data, id: string, change: Partial<Pick<Booking, "guests" | "food" | "drinks" | "notes" | "client" | "email">>, today: ISODate): Outcome {
  const b = data.bookings.find((x) => x.id === id);
  if (!b) return refuse("This booking no longer exists.");
  const room = roomOf(data, b.roomId);
  if (change.guests !== undefined && change.guests > room.capacity) return refuse(`${room.name} takes ${room.capacity} guests.`);
  const priced = change.guests !== undefined || change.food !== undefined || change.drinks !== undefined;
  const next = patch(data, id, (x) => ({
    ...x,
    ...change,
    ...(priced ? changed(x, data.prices, today) : {}),
    agreed: {
      ...x.agreed,
      foodPrice: change.food !== undefined && change.food !== x.food ? data.prices.food[change.food] : x.agreed.foodPrice,
      drinksPrice: change.drinks !== undefined && change.drinks !== x.drinks ? data.prices.drinks[change.drinks] : x.agreed.drinksPrice,
    },
  }));
  return { ok: true, id, data: next, message: "Saved." };
}

/** Sending the contract settles the slot, so holds behind it are released. */
export function sendContract(data: Data, id: string, today: ISODate): Outcome {
  const b = data.bookings.find((x) => x.id === id);
  if (!b || b.status !== "hold") return refuse("Only a hold can move to contract.");
  const room = roomOf(data, b.roomId);
  if (holdRank(b, data.bookings, room) > 1) {
    return refuse(`${firstHold(data, b)?.client ?? "Another booking"} has the first hold. Challenge it, or release it, before you send this contract.`);
  }
  const behind = clashesWith(b, data.bookings, room, id);
  let next = patch(data, id, (x) => logged({ ...x, status: "contract", contractSent: today, terms: termsFor({ ...x, contractSent: today }, quote(x, data.prices).total), holdUntil: null }, today, "Contract sent"));
  for (const o of behind) {
    next = patch(next, o.id, (x) => logged({ ...x, status: "released", holdUntil: null }, today, `Released: ${b.client} took the slot`));
  }
  const also = behind.length ? ` The hold for ${behind.map((o) => o.client).join(" and ")} was released.` : "";
  return { ok: true, id, data: next, message: `Contract sent to ${b.client}.${also}` };
}

/** A second-hold client is ready to sign, so the first hold gets a short deadline to decide. */
export function challengeFirstHold(data: Data, id: string, today: ISODate): Outcome {
  const b = data.bookings.find((x) => x.id === id);
  if (!b) return refuse("This booking no longer exists.");
  const first = firstHold(data, b);
  if (!first) return refuse("This is already the first hold.");
  const limit = addDays(today, CHALLENGE_DAYS);
  const until = first.holdUntil && first.holdUntil >= today && first.holdUntil < limit ? first.holdUntil : limit;
  const next = patch(data, first.id, (x) => logged({ ...x, holdUntil: until }, today, `Challenged by ${b.client}, must decide by ${shortDate(until)}`));
  return { ok: true, id: first.id, data: next, message: `${first.client} now has until ${longDate(until)} to decide.` };
}

export function release(data: Data, id: string, today: ISODate): Outcome {
  const b = data.bookings.find((x) => x.id === id);
  if (!b) return refuse("This booking no longer exists.");
  const behind = b.status === "hold" ? clashesWith(b, data.bookings, roomOf(data, b.roomId), id).filter((o) => o.placed > b.placed) : [];
  const next = patch(data, id, (x) => logged({ ...x, status: "released", holdUntil: null }, today, b.status === "hold" ? "Hold released" : "Booking cancelled"));
  const promoted = behind.length ? ` ${behind[0].client} is now the first hold.` : "";
  return { ok: true, data: next, message: `${b.client} was taken off the diary.${promoted}` };
}

export function extendHold(data: Data, id: string, today: ISODate): Outcome {
  const b = data.bookings.find((x) => x.id === id);
  if (!b || b.status !== "hold") return refuse("Only a hold can be extended.");
  const until = addDays(today, HOLD_DAYS);
  return { ok: true, id, data: patch(data, id, (x) => logged({ ...x, holdUntil: until }, today, `Hold extended to ${shortDate(until)}`)), message: `Hold for ${b.client} now ends ${shortDate(until)}.` };
}

/** Records the next open instalment. The booking is confirmed once the deposit is covered. */
export function recordPayment(data: Data, id: string, today: ISODate): Outcome {
  const b = data.bookings.find((x) => x.id === id);
  if (!b) return refuse("This booking no longer exists.");
  const total = quote(b, data.prices).total;
  const due = schedule(b, total, today).find((i) => i.state !== "paid");
  if (!due) return refuse(b.contractSent ? "Everything is paid." : "Send the contract before taking a payment.");
  const paid = { ...b, payments: [...b.payments, { date: today, amount: due.open }] };
  const confirmed = b.status === "contract" && schedule(paid, total, today)[0].state === "paid";
  const next = patch(data, id, () => logged({ ...paid, status: confirmed ? "confirmed" : b.status }, today, `${due.label} received, ${money(due.open)}`));
  return { ok: true, id, data: next, message: confirmed ? `${b.client} is confirmed. ${money(due.open)} received.` : `${money(due.open)} received from ${b.client}.` };
}

export function addEnquiry(data: Data, input: { text: string; source: Enquiry["source"]; read: EnquiryDetails }, today: ISODate): Outcome {
  const id = `e${data.counter}`;
  return {
    ok: true,
    id,
    data: { ...data, counter: data.counter + 1, enquiries: [{ id, received: today, ...input }, ...data.enquiries] },
    message: `Enquiry from ${input.read.client ?? "a new client"} added to the inbox.`,
  };
}

export function balanceOf(b: Booking, prices: PriceBook) {
  const total = quote(b, prices).total;
  return { total, paid: paidSoFar(b), open: total - paidSoFar(b) };
}
