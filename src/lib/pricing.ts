import { addDays, daysBetween, monthOf, weekday, type ISODate } from "./dates";
import type { Booking, DrinksId, FoodId, PriceBook, Slot } from "./types";

export const FOOD_LABEL: Record<FoodId, string> = { none: "No catering", canapes: "Canapes", buffet: "Buffet", plated: "Plated dinner" };
export const DRINKS_LABEL: Record<DrinksId, string> = { none: "No drinks", soft: "Soft drinks", wine: "Beer and wine", open: "Open bar" };

export const DEFAULT_PRICES: PriceBook = {
  rooms: [
    { id: "glasshouse", name: "Glasshouse", capacity: 180, turnaround: 180, rates: { weekday: 2800, friSun: 4200, saturday: 5800 } },
    { id: "ballroom", name: "Ballroom", capacity: 260, turnaround: 180, rates: { weekday: 3400, friSun: 5200, saturday: 7200 } },
    { id: "library", name: "Library", capacity: 60, turnaround: 90, rates: { weekday: 900, friSun: 1400, saturday: 1900 } },
    { id: "terrace", name: "Terrace", capacity: 120, turnaround: 120, rates: { weekday: 1600, friSun: 2400, saturday: 3200 } },
  ],
  food: { none: 0, canapes: 28, buffet: 46, plated: 74 },
  drinks: { none: 0, soft: 8, wine: 26, open: 42 },
  peakMultiplier: 1.2,
  peakMonths: [4, 5, 8, 11],
  extraHourShare: 0.1,
  serviceRate: 0.12,
  taxRate: 0.08,
};

const INCLUDED_MINUTES = 360;
export const DEPOSIT_DAYS = 7;

export function roomHire(book: PriceBook, slot: Slot): number {
  const room = book.rooms.find((r) => r.id === slot.roomId);
  if (!room) return 0;
  const d = weekday(slot.date);
  const base = d === 6 ? room.rates.saturday : d === 5 || d === 0 ? room.rates.friSun : room.rates.weekday;
  const peak = book.peakMonths.includes(monthOf(slot.date)) ? book.peakMultiplier : 1;
  const extraHours = Math.max(0, Math.ceil((slot.end - slot.start - INCLUDED_MINUTES) / 60));
  return Math.round((base * peak * (1 + extraHours * book.extraHourShare)) / 10) * 10;
}

export function agree(book: PriceBook, slot: Slot, food: FoodId, drinks: DrinksId): Booking["agreed"] {
  return { hire: roomHire(book, slot), foodPrice: book.food[food], drinksPrice: book.drinks[drinks] };
}

export interface Quote {
  hire: number;
  food: number;
  drinks: number;
  service: number;
  tax: number;
  total: number;
}

export function quote(b: Pick<Booking, "agreed" | "guests">, book: PriceBook): Quote {
  const hire = b.agreed.hire;
  const food = b.agreed.foodPrice * b.guests;
  const drinks = b.agreed.drinksPrice * b.guests;
  const service = Math.round((food + drinks) * book.serviceRate);
  const tax = Math.round((hire + food + drinks + service) * book.taxRate);
  return { hire, food, drinks, service, tax, total: hire + food + drinks + service + tax };
}

export interface Instalment {
  label: string;
  due: ISODate;
  amount: number;
  /** Part of `amount` still to be paid. */
  open: number;
  state: "paid" | "overdue" | "due";
}

/** 25% deposit and 25% sixty days before the event. Close to the event, both are part of the deposit. */
export function termsFor(b: Pick<Booking, "contractSent" | "date">, total: number): { deposit: number; second: number } {
  const quarter = Math.round(total * 0.25);
  const depositDue = addDays(b.contractSent!, DEPOSIT_DAYS);
  const daysLeft = daysBetween(depositDue, b.date);
  if (daysLeft <= 14) return { deposit: total, second: 0 };
  return daysLeft <= 60 ? { deposit: quarter * 2, second: 0 } : { deposit: quarter, second: quarter };
}

/**
 * The deposit is due a week after the contract goes out, the balance two weeks before the event.
 * Payments are applied to the oldest instalment first. Money added after the contract joins the balance
 * and is never due sooner than a week after the change.
 */
export function schedule(b: Booking, total: number, today: ISODate): Instalment[] {
  if (!b.contractSent) return [];
  const terms = b.terms ?? termsFor(b, total);
  const depositDue = addDays(b.contractSent, DEPOSIT_DAYS);
  const earliest = b.changedOn ? addDays(b.changedOn, DEPOSIT_DAYS) : depositDue;
  const later = (d: ISODate) => {
    const due = [d, depositDue, earliest].sort().at(-1)!;
    return due > b.date && b.date > depositDue ? b.date : due;
  };
  const deposit = Math.min(terms.deposit, total);
  const second = Math.min(terms.second, total - deposit);
  const plan = [
    { label: deposit === total ? "Full payment" : "Deposit", due: depositDue, amount: deposit },
    { label: "Second payment", due: later(addDays(b.date, -60)), amount: second },
    { label: "Balance", due: later(addDays(b.date, -14)), amount: total - deposit - second },
  ].filter((p, i) => i === 0 || p.amount > 0);
  let paid = paidSoFar(b);
  return plan.map((p) => {
    const covered = Math.min(paid, p.amount);
    paid -= covered;
    const open = p.amount - covered;
    return { ...p, open, state: open <= 0 ? "paid" : daysBetween(today, p.due) < 0 ? "overdue" : "due" };
  });
}

export const paidSoFar = (b: Pick<Booking, "payments">) => b.payments.reduce((s, p) => s + p.amount, 0);
