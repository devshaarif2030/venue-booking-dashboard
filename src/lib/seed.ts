import type { Data } from "./actions";
import { USUAL_MENU } from "./actions";
import { addDays, dayOf, daysBetween, MONTHS, monthOf, weekday, type ISODate } from "./dates";
import { parseEnquiry, USUAL_HOURS } from "./parse";
import { agree, DEFAULT_PRICES, quote, schedule, termsFor } from "./pricing";
import { checkSlot } from "./slots";
import type { Booking, Enquiry, EventType, Slot } from "./types";

/** Small seeded generator, so the demo looks the same for everyone on a given day. */
function random(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ["Nora", "Elliot", "Hannah", "Marcus", "Theo", "Freya", "Sam", "Ruth", "Caleb", "Mila", "Adrian", "Tess", "Owen", "Leah", "Victor", "Anya", "Felix", "Joan", "Peter", "Iris", "Hugo", "Maeve", "Luca", "Dana", "Miles", "Gloria", "Arthur", "Nadia", "Simon", "Bea", "Omar", "Wren"];
const LAST = ["Bennett", "Quinn", "Dove", "Hayes", "Flores", "Archer", "Lindqvist", "Whitfield", "Moreau", "Tanaka", "Osei", "Keller", "Novak", "Reid"];
const FIRM = ["Alder", "Finch", "Oakline", "Pemberton", "Solace", "Hartley", "Meridian", "Cobalt", "Juniper", "Northgate", "Riverside", "Willow", "Granite", "Larkspur", "Copperfield"];
const TRADE = ["Health", "Studio", "Law", "Travel", "Press", "Foods", "Freight", "Schools", "Energy", "Software"];

const emailFor = (client: string) => `${client.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com`;
const nextWeekday = (from: ISODate, wd: number) => addDays(from, (wd - weekday(from) + 7) % 7);

export function demoData(today: ISODate): Data {
  const rnd = random(20);
  const pick = <T,>(list: readonly T[]) => list[Math.floor(rnd() * list.length)];
  const prices = DEFAULT_PRICES;
  const used = new Set<string>();
  /** A name that has not been used yet, so no client seems to get married twice. */
  const newClient = (type: EventType): string => {
    for (;;) {
      const one = pick(FIRST);
      const other = pick(FIRST);
      const name = type === "Wedding" ? `${one} & ${other}` : type === "Birthday" ? `${one} ${pick(LAST)}` : `${pick(FIRM)} ${type === "Charity gala" ? pick(["Trust", "Foundation", "Fund"]) : pick(TRADE)}`;
      if ((type === "Wedding" && one === other) || used.has(name)) continue;
      used.add(name);
      return name;
    }
  };
  const bookings: Booking[] = [];
  let counter = 1;

  const add = (slot: Slot, type: EventType, client: string, guests: number, status: Booking["status"], extra: Partial<Booking> = {}) => {
    const [food, drinks] = USUAL_MENU[type];
    const b: Booking = {
      ...slot, id: `b${counter}`, placed: counter, client, email: emailFor(client), type, guests, status, food, drinks,
      agreed: agree(prices, slot, food, drinks), holdUntil: null, contractSent: null, payments: [], notes: "", log: [], ...extra,
    };
    if (b.contractSent) b.terms = termsFor(b, quote(b, prices).total);
    counter += 1;
    bookings.push(b);
    return b;
  };

  /** Pays every instalment that fell due before today, except the last `skip` of them. */
  const payUp = (b: Booking, skip = 0) => {
    const plan = schedule(b, quote(b, prices).total, today).filter((i) => i.due < today);
    b.payments = plan.slice(0, Math.max(0, plan.length - skip)).map((i) => ({ date: i.due, amount: i.amount }));
    if (!b.payments.length) b.payments = [{ date: addDays(b.contractSent!, 2), amount: schedule(b, quote(b, prices).total, today)[0].amount }];
    b.log = [...b.payments.map((p) => ({ date: p.date, text: "Payment received" })).reverse(), { date: b.contractSent!, text: "Contract sent" }];
  };

  // Fixed stories the demo relies on. They sit on the calendar before the random ones fill the gaps.
  const sat = nextWeekday(addDays(today, 24), 6);
  const evening = (roomId: string, date: ISODate, type: EventType): Slot => ({ roomId, date, start: USUAL_HOURS[type][0], end: USUAL_HOURS[type][1] });
  add(evening("ballroom", sat, "Charity gala"), "Charity gala", "Harbor Children's Fund", 210, "hold", {
    holdUntil: addDays(today, 1), log: [{ date: addDays(today, -6), text: "Hold placed" }],
  });
  add(evening("ballroom", sat, "Corporate dinner"), "Corporate dinner", "Brightwell Bank", 180, "hold", {
    holdUntil: addDays(today, 5), log: [{ date: addDays(today, -2), text: "Second hold placed behind Harbor Children's Fund" }],
  });
  const late = add(evening("glasshouse", nextWeekday(addDays(today, 38), 6), "Wedding"), "Wedding", "Clara & Jonah", 140, "contract", { contractSent: addDays(today, -11) });
  late.log = [{ date: late.contractSent!, text: "Contract sent" }];
  const owing = add(evening("glasshouse", nextWeekday(addDays(today, 8), 6), "Wedding"), "Wedding", "Ines & Theo", 150, "confirmed", { contractSent: addDays(today, -120) });
  payUp(owing, 1);
  add(evening("library", addDays(today, 12), "Workshop"), "Workshop", "Lumen Design", 35, "hold", {
    holdUntil: addDays(today, -1), log: [{ date: addDays(today, -8), text: "Hold placed" }],
  });

  // The date Priya & Daniel ask for stays free in the Glasshouse.
  const wanted = nextWeekday(addDays(today, 66), 6);

  for (let offset = -28; offset <= 200; offset++) {
    const date = addDays(today, offset);
    const wd = weekday(date);
    const far = Math.max(0, offset);
    for (const room of prices.rooms) {
      if (date === wanted && room.id === "glasshouse") continue;
      const busy = (wd === 6 ? 0.8 : wd === 5 ? 0.5 : wd === 0 ? 0.26 : wd === 4 ? 0.24 : 0.13) * (1 - far / 290) * (room.id === "library" ? 0.75 : 1);
      if (rnd() > busy) continue;
      const weekend = wd === 6 || wd === 5 || wd === 0;
      const small = room.capacity <= 60;
      const type: EventType = weekend
        ? small ? pick(["Birthday", "Corporate dinner"] as const) : pick(["Wedding", "Wedding", "Wedding", "Charity gala", "Birthday"] as const)
        : small ? pick(["Workshop", "Workshop", "Corporate dinner"] as const) : pick(["Conference", "Corporate dinner", "Product launch"] as const);
      const slot = evening(room.id, date, type);
      const guests = Math.round((room.capacity * (0.5 + rnd() * 0.45)) / 5) * 5;
      if (bookings.some((b) => b.roomId === room.id && b.date === date)) continue;
      if (offset >= 0 && checkSlot(slot, guests, bookings, prices.rooms, today).level !== "free") continue;
      const client = newClient(type);
      const roll = rnd();
      if (offset > 14 && roll < 0.16) {
        add(slot, type, client, guests, "hold", { holdUntil: addDays(today, 2 + Math.floor(rnd() * 6)), log: [{ date: addDays(today, -1), text: "Hold placed" }] });
      } else if (offset > 14 && roll < 0.27) {
        const sent = addDays(today, -1 - Math.floor(rnd() * 5));
        add(slot, type, client, guests, "contract", { contractSent: sent, log: [{ date: sent, text: "Contract sent" }] });
      } else {
        payUp(add(slot, type, client, guests, "confirmed", { contractSent: addDays(offset < 90 ? date : today, offset < 90 ? -100 : -20 - Math.floor(rnd() * 30)) }));
      }
    }
  }

  const say = (d: ISODate) => `${MONTHS[monthOf(d)]} ${dayOf(d)}`;
  const thu = nextWeekday(addDays(today, 30), 4);
  const fri = nextWeekday(addDays(today, 51), 5);
  const mails: [number, Enquiry["source"], string][] = [
    [0, "email", `Hi there,\n\nWe visited last weekend and fell in love with the Glasshouse! We're planning our wedding for ${say(wanted)} with 130 guests, 4 pm to midnight. Our budget is around $28,000. Is that date still open?\n\nThanks,\nPriya & Daniel\npriya.daniel@example.com`],
    [-1, "email", `Hello,\n\nKestrel Labs is looking for a room for a product launch on ${say(thu)}. We expect about 90 people, 5 to 10 pm. Canapes and an open bar would be great.\n\nRegards,\nMorgan Ellis\nmorgan@example.com`],
    [-1, "website", `Charity gala for 200 guests, ${say(sat)}, 6 pm to midnight. We can be flexible by a week. Budget $30k.\n\nThank you,\nSofia Marchetti\nsofia@example.com`],
    [-2, "email", `Hi, my mum is turning 60 and I'd love to throw her a birthday dinner on ${say(fri)}. There will be 45 of us, 6 to 11 pm. Something cosy.\n\nBest,\nRowan Pike\nrowan@example.com`],
    [-3, "email", `Good morning,\n\nWe need a space for our annual conference, ${say(addDays(thu, 21))}, 9 am to 5 pm. Lunch buffet please. I will confirm numbers soon.\n\nKind regards,\nGrace Okafor\ngrace@example.com`],
  ];
  const enquiries = mails.map(([ago, source, text]) => ({ id: `e${counter++}`, received: addDays(today, ago), source, text, read: parseEnquiry(text, today) }));
  bookings.forEach((b) => { if (daysBetween(b.date, today) > 0) b.payments = [{ date: b.date, amount: quote(b, prices).total }]; });
  return { bookings, enquiries, prices, counter };
}
