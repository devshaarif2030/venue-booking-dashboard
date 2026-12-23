import { describe, expect, it } from "vitest";
import { challengeFirstHold, editBooking, moveBooking, placeEnquiry, recordPayment, release, sendContract, type Data } from "./actions";
import { addDays, addMonths, clock, makeDate, weekday } from "./dates";
import { pipeline, tasks } from "./insights";
import { highlight, parseDateSearch, parseEnquiry } from "./parse";
import { DEFAULT_PRICES, quote, roomHire, schedule } from "./pricing";
import { demoData } from "./seed";
import { checkSlot, clash, holdRank, isLive, suggest } from "./slots";
import type { Slot } from "./types";

const today = "2027-01-04"; // Monday
const sat = "2027-02-06";
const slot = (over: Partial<Slot> = {}): Slot => ({ roomId: "ballroom", date: sat, start: 1080, end: 1440, ...over });

const withEnquiries = (...names: string[]): Data => ({
  bookings: [], prices: DEFAULT_PRICES, counter: 100,
  enquiries: names.map((n, i) => ({ id: `e${i}`, received: today, source: "email", text: "", read: { client: n, email: null, type: "Charity gala", guests: 100, date: sat, start: null, end: null, budget: null, evidence: [] } })),
});
const must = (o: ReturnType<typeof placeEnquiry>) => { if (!o.ok) throw new Error(o.message); return o; };

describe("dates", () => {
  it("handles year ends, bad dates and midnight", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(makeDate(2027, 1, 30)).toBeNull();
    expect(clock(1440)).toBe("12 am");
    expect(clock(1410)).toBe("11:30 pm");
  });
});

describe("clashes", () => {
  it("needs reset time between events", () => {
    expect(clash(slot(), slot({ start: 1200, end: 1500 }), 180)).toBe("overlap");
    expect(clash(slot({ start: 540, end: 960 }), slot(), 180)).toBe("turnaround");
    expect(clash(slot({ start: 540, end: 900 }), slot(), 180)).toBeNull();
  });
  it("sees an event that runs past midnight into the next day", () => {
    expect(clash(slot({ end: 1560 }), slot({ date: "2027-02-07", start: 240, end: 600 }), 180)).toBe("turnaround");
  });
  it("blocks rooms that are too small and dates that have passed", () => {
    expect(checkSlot(slot({ roomId: "library" }), 100, [], DEFAULT_PRICES.rooms, today).short).toBe("Max 60");
    expect(checkSlot(slot({ date: "2027-01-03" }), 10, [], DEFAULT_PRICES.rooms, today).level).toBe("blocked");
  });
});

describe("prices", () => {
  it("charges by weekday, peak month and extra hours", () => {
    expect(roomHire(DEFAULT_PRICES, slot())).toBe(7200);
    expect(roomHire(DEFAULT_PRICES, slot({ date: "2027-02-03" }))).toBe(3400);
    expect(roomHire(DEFAULT_PRICES, slot({ date: "2027-05-01" }))).toBe(8640);
    expect(roomHire(DEFAULT_PRICES, slot({ end: 1560 }))).toBe(8640);
  });
  it("adds up", () => {
    const q = quote({ guests: 100, agreed: { hire: 7200, foodPrice: 74, drinksPrice: 26 } }, DEFAULT_PRICES);
    expect(q.service).toBe(1200);
    expect(q.total).toBe(q.hire + q.food + q.drinks + q.service + q.tax);
  });
});

describe("holds", () => {
  it("queues a second hold, blocks a third, and lets only the first sign", () => {
    let d = withEnquiries("A", "B", "C");
    const a = must(placeEnquiry(d, "e0", slot(), today)); d = a.data;
    const b = must(placeEnquiry(d, "e1", slot(), today)); d = b.data;
    expect(placeEnquiry(d, "e2", slot(), today).ok).toBe(false);
    const second = d.bookings.find((x) => x.id === b.id)!;
    expect(holdRank(second, d.bookings, DEFAULT_PRICES.rooms[1])).toBe(2);
    expect(sendContract(d, b.id!, today).ok).toBe(false);

    const challenged = must(challengeFirstHold(d, b.id!, today)).data;
    expect(challenged.bookings.find((x) => x.id === a.id)!.holdUntil).toBe("2027-01-06");

    const signed = must(sendContract(d, a.id!, today)).data;
    expect(signed.bookings.find((x) => x.id === b.id)!.status).toBe("released");

    const freed = must(release(d, a.id!, today)).data;
    expect(sendContract(freed, b.id!, today).ok).toBe(true);
  });
  it("keeps the first hold first when it is dropped back or its hours change", () => {
    let d = withEnquiries("A", "B");
    const a = must(placeEnquiry(d, "e0", slot(), today)); d = a.data;
    d = must(placeEnquiry(d, "e1", slot(), today)).data;
    d = must(moveBooking(d, a.id!, slot(), today)).data;
    d = must(moveBooking(d, a.id!, slot({ end: 1410 }), today)).data;
    expect(holdRank(d.bookings[0], d.bookings, DEFAULT_PRICES.rooms[1])).toBe(1);
  });
  it("sends a moved hold to the back of the queue", () => {
    let d = withEnquiries("A", "B");
    const a = must(placeEnquiry(d, "e0", slot({ date: "2027-02-13" }), today)); d = a.data;
    const b = must(placeEnquiry(d, "e1", slot(), today)); d = b.data;
    d = must(moveBooking(d, a.id!, slot(), today)).data;
    expect(holdRank(d.bookings.find((x) => x.id === a.id)!, d.bookings, DEFAULT_PRICES.rooms[1])).toBe(2);
  });
});

describe("payments", () => {
  it("confirms on deposit and ends at exactly the total", () => {
    let d = withEnquiries("A");
    const a = must(placeEnquiry(d, "e0", slot({ date: "2027-06-05" }), today)); d = a.data;
    expect(recordPayment(d, a.id!, today).ok).toBe(false);
    d = must(sendContract(d, a.id!, today)).data;
    d = must(recordPayment(d, a.id!, today)).data;
    expect(d.bookings[0].status).toBe("confirmed");
    d = must(recordPayment(d, a.id!, today)).data;
    d = must(recordPayment(d, a.id!, today)).data;
    expect(d.bookings[0].payments.reduce((s, p) => s + p.amount, 0)).toBe(quote(d.bookings[0], d.prices).total);
    expect(recordPayment(d, a.id!, today).ok).toBe(false);
  });
  it("puts later price changes on the balance, never on a paid or past instalment", () => {
    for (const date of ["2027-06-05", sat, "2027-01-16"]) {
      const a = must(placeEnquiry(withEnquiries("A"), "e0", slot({ date }), today));
      let d = must(sendContract(a.data, a.id!, today)).data;
      d = must(recordPayment(d, a.id!, today)).data;
      d = must(editBooking(d, a.id!, { guests: 120 }, today)).data;
      const plan = schedule(d.bookings[0], quote(d.bookings[0], d.prices).total, today);
      expect(plan[0].state).toBe("paid");
      expect(plan.some((p) => p.state === "overdue")).toBe(false);
      expect(plan.reduce((s, p) => s + p.amount, 0)).toBe(quote(d.bookings[0], d.prices).total);
    }
  });
  it("does not call a payment overdue because the event moved closer", () => {
    const a = must(placeEnquiry(withEnquiries("A"), "e0", slot({ date: "2027-06-05" }), today));
    let d = must(sendContract(a.data, a.id!, today)).data;
    d = must(recordPayment(d, a.id!, today)).data;
    d = must(moveBooking(d, a.id!, slot({ date: "2027-03-20" }), "2027-02-20")).data;
    expect(schedule(d.bookings[0], quote(d.bookings[0], d.prices).total, "2027-02-20").map((p) => p.state)).toEqual(["paid", "due", "due"]);
  });
  it("folds instalments into the deposit when the event is close", () => {
    const due = (date: string) => {
      const a = must(placeEnquiry(withEnquiries("A"), "e0", slot({ date }), today));
      const b = must(sendContract(a.data, a.id!, today)).data.bookings[0];
      return schedule({ ...b, terms: undefined }, 10001, today).map((p) => [p.label, p.amount]);
    };
    expect(due("2027-06-05")).toEqual([["Deposit", 2500], ["Second payment", 2500], ["Balance", 5001]]);
    expect(due(sat)).toEqual([["Deposit", 5000], ["Balance", 5001]]);
    expect(due("2027-01-16")).toEqual([["Full payment", 10001]]);
  });
  it("marks a late deposit as overdue", () => {
    let d = withEnquiries("A");
    const a = must(placeEnquiry(d, "e0", slot(), today));
    d = must(sendContract(a.data, a.id!, today)).data;
    expect(schedule(d.bookings[0], 10000, "2027-01-12")[0].state).toBe("overdue");
  });
  it("keeps agreed prices when rates change", () => {
    const a = must(placeEnquiry(withEnquiries("A"), "e0", slot(), today));
    const before = quote(a.data.bookings[0], a.data.prices);
    const raised: Data = { ...a.data, prices: { ...a.data.prices, food: { ...a.data.prices.food, plated: 99 } } };
    const edited = must(editBooking(raised, a.id!, { notes: "x" }, today)).data;
    expect(quote(edited.bookings[0], raised.prices).food).toBe(before.food);
  });
});

describe("reading enquiries", () => {
  it("reads a full email and shows where each answer came from", () => {
    const text = "We're planning our wedding for March 13 with 130 guests, 4 pm to midnight. Our budget is around $28,000.\n\nThanks,\nPriya & Daniel\npriya@example.com";
    const r = parseEnquiry(text, today);
    expect(r).toMatchObject({ client: "Priya & Daniel", email: "priya@example.com", type: "Wedding", guests: 130, date: "2027-03-13", start: 960, end: 1440, budget: 28000 });
    expect(highlight(text, r.evidence).map((p) => p.text).join("")).toBe(text);
  });
  it.each([
    ["dinner for 45 on 12th of Feb, 6 to 11 pm", 45, "2027-02-12", 1080, 1380],
    ["conference 2027-03-02 9am-5pm, 120 delegates", 120, "2027-03-02", 540, 1020],
    ["Launch on January 2, 90 people, 11 am to 3 pm", 90, "2028-01-02", 660, 900],
    ["workshop on Feb 3, 10 to 2 pm, 20 people", 20, "2027-02-03", 600, 840],
  ])("reads %s", (text, guests, date, start, end) => {
    expect(parseEnquiry(text, today)).toMatchObject({ guests, date, start, end });
  });
  it.each([
    ["Our wedding is planned for 14 May", { guests: null, date: "2027-05-14" }],
    ["Wedding in 2027 for 1,200 guests", { guests: 1200 }],
    ["Wedding for 2027", { guests: null }],
    ["100+ guests on Sept 12, 6\u201311pm", { guests: 100, date: "2027-09-12", start: 1080, end: 1380 }],
    ["Conference 14/05/2027 for 80 people", { guests: 80, date: "2027-05-14" }],
    ["Party 5/14/2027, 50 people", { guests: 50, date: "2027-05-14" }],
    ["Dinner on 03/04/2027", { date: null }],
    ["Hello, I am Grace Hall. June 5 between 6pm and 11pm, about 90 people", { client: "Grace Hall", guests: 90, start: 1080, end: 1380 }],
    ["Thanks,\n\nwe look forward to hearing from you", { client: null }],
    ["My name is Leo Park. A budget of 20k for 3 days", { client: "Leo Park", budget: 20000, guests: null }],
  ])("handles %s", (text, expected) => {
    expect(parseEnquiry(text, today)).toMatchObject(expected);
  });
  it("leaves out what the client did not say", () => {
    const r = parseEnquiry("Do you have space for a conference on March 4, 9 am to 5 pm?", today);
    expect(r.guests).toBeNull();
    expect(r.budget).toBeNull();
  });
  it("reads a date search", () => {
    expect(parseDateSearch("free Saturdays in March for 150 guests", today)).toEqual({ guests: 150, weekdays: [6], from: "2027-03-01", to: "2027-03-31" });
    expect(parseDateSearch("Saturdays in May 2028", today)).toMatchObject({ guests: 0, from: "2028-05-01", to: "2028-05-31" });
    expect(parseDateSearch("weekend in December", today).to).toBe("2027-12-31");
  });
});

describe("random use", () => {
  it("never double books, loses money or ranks two holds the same", () => {
    for (let seed = 1; seed <= 6; seed++) {
      let n = seed * 7919;
      const r = (max: number) => (n = (n * 48271) % 2147483647) % max;
      let d = demoData(today);
      for (let step = 0; step < 250; step++) {
        const day = addDays(today, Math.floor(step / 12));
        const live = d.bookings.filter((b) => isLive(b) && b.date >= day);
        const b = live[r(live.length)];
        const to = { roomId: d.prices.rooms[r(4)].id, date: addDays(day, r(60)), start: 540 + r(12) * 60, end: 1200 + r(10) * 30 };
        const act = [
          () => moveBooking(d, b.id, to, day),
          () => moveBooking(d, b.id, to, day),
          () => sendContract(d, b.id, day),
          () => recordPayment(d, b.id, day),
          () => editBooking(d, b.id, { guests: 5 + r(250) }, day),
          () => challengeFirstHold(d, b.id, day),
          () => (r(4) ? moveBooking(d, b.id, { ...b, end: b.end - 30 }, day) : release(d, b.id, day)),
          () => (d.enquiries.length ? placeEnquiry(d, d.enquiries[0].id, to, day) : moveBooking(d, b.id, to, day)),
        ][r(8)]();
        if (!act.ok) continue;
        d = act.data;
        const now = d.bookings.filter((x) => isLive(x) && x.date >= day);
        for (const x of now) {
          const room = d.prices.rooms.find((q) => q.id === x.roomId)!;
          expect(x.guests).toBeLessThanOrEqual(room.capacity);
          const total = quote(x, d.prices).total;
          const plan = schedule(x, total, day);
          if (plan.length) expect(plan.reduce((s, p) => s + p.amount, 0)).toBe(total);
          for (const y of now) {
            if (x.id >= y.id || x.roomId !== y.roomId || !clash(x, y, room.turnaround)) continue;
            expect([x.status, y.status]).toEqual(["hold", "hold"]);
            expect(x.placed).not.toBe(y.placed);
          }
        }
      }
    }
  });
});

describe("suggestions and demo data", () => {
  it("offers the requested date first", () => {
    const s = suggest({ date: sat, start: 1080, end: 1440, guests: 100 }, [], DEFAULT_PRICES, today);
    expect(s).toHaveLength(3);
    expect(s[0]).toMatchObject({ why: "Requested date", room: { id: "terrace" } });
  });
  it.each(["2026-12-23", "2027-01-04", "2027-02-28", "2027-06-15", "2028-02-29"])("builds a demo with no double bookings on %s", (day) => {
    const d = demoData(day);
    const live = d.bookings.filter((b) => isLive(b) && b.date >= day);
    for (const a of live) for (const b of live) {
      if (a.id >= b.id || a.roomId !== b.roomId) continue;
      const room = d.prices.rooms.find((r) => r.id === a.roomId)!;
      if (clash(a, b, room.turnaround)) expect([a.status, b.status]).toEqual(["hold", "hold"]);
    }
    expect(new Set(tasks(d, day).map((t) => t.kind))).toEqual(new Set(["overdue", "expired", "expiring", "contest"]));
    const counts = pipeline(d, day).map((s) => s.count);
    expect([...counts].sort((x, y) => y - x)).toEqual(counts);
    expect(d.enquiries[0].read).toMatchObject({ guests: 130, type: "Wedding" });
    expect(weekday(d.enquiries[0].read.date!)).toBe(6);
    expect(d.enquiries[4].read.guests).toBeNull();
  });
});
