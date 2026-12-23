import { addDays, addMonths, daysBetween, money, monthKey, MONTHS, shortDate, weekday, WEEKDAYS, type ISODate } from "./dates";
import type { Data } from "./actions";
import { balanceOf } from "./actions";
import { quote, schedule } from "./pricing";
import { clash, holdRank, isLive } from "./slots";
import type { Booking } from "./types";

const total = (b: Booking, d: Data) => quote(b, d.prices).total;
const ahead = (d: Data, today: ISODate) => d.bookings.filter((b) => isLive(b) && b.date >= today);

export interface Stage { id: string; label: string; count: number; value: number; ids: string[] }

/** How far everything that is still ahead has got. Each stage includes the ones after it. */
export function pipeline(d: Data, today: ISODate): Stage[] {
  const up = ahead(d, today);
  const make = (id: string, label: string, list: Booking[], extra = 0): Stage => ({ id, label, count: list.length + extra, value: list.reduce((s, b) => s + total(b, d), 0), ids: list.map((b) => b.id) });
  return [
    make("enquiry", "Enquiries", up, d.enquiries.length),
    make("hold", "On hold or further", up),
    make("contract", "Contract sent", up.filter((b) => b.contractSent)),
    make("confirmed", "Deposit paid", up.filter((b) => b.status === "confirmed")),
    make("paid", "Paid in full", up.filter((b) => b.status === "confirmed" && balanceOf(b, d.prices).open <= 0)),
  ];
}

export function valueByStatus(d: Data, today: ISODate) {
  const up = ahead(d, today);
  const sum = (s: Booking["status"]) => up.filter((b) => b.status === s).reduce((n, b) => n + total(b, d), 0);
  return { confirmed: sum("confirmed"), contract: sum("contract"), hold: sum("hold") };
}

/** Value of signed and confirmed events by month, this month first. */
export function byMonth(d: Data, today: ISODate, months = 6) {
  return Array.from({ length: months }, (_, i) => {
    const key = addMonths(monthKey(today), i);
    const list = d.bookings.filter((b) => monthKey(b.date) === key && isLive(b));
    const firm = list.filter((b) => b.status !== "hold");
    return { key, label: MONTHS[Number(key.slice(5)) - 1].slice(0, 3), firm: firm.reduce((s, b) => s + total(b, d), 0), held: list.filter((b) => b.status === "hold").reduce((s, b) => s + total(b, d), 0), events: list.length };
  });
}

/** Events per weekday over the next 12 weeks, Monday first. */
export function byWeekday(d: Data, today: ISODate) {
  const list = ahead(d, today).filter((b) => daysBetween(today, b.date) < 84);
  return [1, 2, 3, 4, 5, 6, 0].map((wd) => ({ label: WEEKDAYS[wd], events: list.filter((b) => weekday(b.date) === wd) }));
}

/** Share of the next 12 Saturdays that are taken, per room. */
export function saturdays(d: Data, today: ISODate) {
  return d.prices.rooms.map((room) => {
    let date = today;
    while (weekday(date) !== 6) date = addDays(date, 1);
    const weeks = Array.from({ length: 12 }, (_, i) => {
      const day = addDays(date, i * 7);
      const on = d.bookings.filter((b) => isLive(b) && b.roomId === room.id && b.date === day);
      return { date: day, state: on.some((b) => b.status !== "hold") ? ("booked" as const) : on.length ? ("held" as const) : ("free" as const) };
    });
    return { room, weeks, booked: weeks.filter((w) => w.state === "booked").length };
  });
}

export interface Task { id: string; kind: "clash" | "overdue" | "expired" | "expiring" | "contest"; title: string; detail: string; amount?: number }

/** What a person has to deal with now, most urgent first. */
export function tasks(d: Data, today: ISODate): Task[] {
  const out: (Task & { order: number })[] = [];
  const up = ahead(d, today);
  for (const b of up) {
    // Only possible after a room's reset time is raised, because the diary refuses to create a clash.
    const room = d.prices.rooms.find((r) => r.id === b.roomId)!;
    const rival = up.find((o) => o.id !== b.id && o.roomId === b.roomId && Math.abs(daysBetween(o.date, b.date)) < 2 && (o.status !== "hold" || b.status !== "hold") && clash(b, o, room.turnaround));
    if (rival && b.placed > rival.placed) out.push({ id: b.id, kind: "clash", title: b.client, detail: `Too close to ${rival.client}, ${shortDate(b.date)}`, order: -200 });
    const late = schedule(b, total(b, d), today).filter((i) => i.state === "overdue");
    if (late.length) {
      out.push({ id: b.id, kind: "overdue", title: b.client, detail: `${late[0].label} was due ${shortDate(late[0].due)}`, amount: late.reduce((s, i) => s + i.open, 0), order: daysBetween(today, late[0].due) - 100 });
    }
    if (b.status === "hold" && b.holdUntil) {
      const left = daysBetween(today, b.holdUntil);
      const rank = holdRank(b, d.bookings, room);
      if (left < 0) out.push({ id: b.id, kind: "expired", title: b.client, detail: `Hold ended ${shortDate(b.holdUntil)}`, order: left - 50 });
      else if (left <= 2) out.push({ id: b.id, kind: "expiring", title: b.client, detail: left === 0 ? "Hold ends today" : `Hold ends ${shortDate(b.holdUntil)}`, order: left });
      if (rank > 1) out.push({ id: b.id, kind: "contest", title: b.client, detail: `Waiting behind another hold for ${shortDate(b.date)}`, order: 3 });
    }
  }
  return out.sort((a, b) => a.order - b.order);
}

export interface Insight { figure: string; title: string; detail: string; action: { label: string; view: "diary" | "payments"; date?: ISODate } }

export function insights(d: Data, today: ISODate): Insight[] {
  const out: Insight[] = [];
  const rooms = saturdays(d, today);
  const taken = rooms.reduce((s, r) => s + r.booked, 0);
  const freeDay = rooms.flatMap((r) => r.weeks.filter((w) => w.state === "free").map((w) => ({ ...w, room: r.room }))).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
  out.push({
    figure: `${Math.round((taken / (rooms.length * 12)) * 100)}%`,
    title: "of Saturdays are booked for the next 12 weeks",
    detail: freeDay ? `The next open one is ${shortDate(freeDay.date)} in the ${freeDay.room.name}.` : "Every room is taken or on hold.",
    action: { label: "Open that week", view: "diary", date: freeDay?.date ?? today },
  });
  const ending = ahead(d, today).filter((b) => b.status === "hold" && b.holdUntil && daysBetween(today, b.holdUntil) <= 7);
  const risk = ending.reduce((s, b) => s + total(b, d), 0);
  if (ending.length) {
    const first = [...ending].sort((a, b) => (a.holdUntil! < b.holdUntil! ? -1 : 1))[0];
    out.push({ figure: money(risk), title: `sits in ${ending.length} ${ending.length === 1 ? "hold" : "holds"} that end within a week`, detail: `${first.client} is the first to decide.`, action: { label: "See it in the diary", view: "diary", date: first.date } });
  }
  const late = tasks(d, today).filter((t) => t.kind === "overdue");
  if (late.length) {
    out.push({ figure: money(late.reduce((s, t) => s + (t.amount ?? 0), 0)), title: `is overdue from ${late.length} ${late.length === 1 ? "client" : "clients"}`, detail: `${late[0].title}: ${late[0].detail.toLowerCase().replace(/due (\w)/, (_, c: string) => `due ${c.toUpperCase()}`)}.`, action: { label: "Open payments", view: "payments" } });
  }
  return out;
}

/** Everything still to be collected, by due date. */
export function receivables(d: Data, today: ISODate) {
  return ahead(d, today)
    .flatMap((b) => schedule(b, total(b, d), today).filter((i) => i.state !== "paid").map((i) => ({ booking: b, ...i })))
    .sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
}
