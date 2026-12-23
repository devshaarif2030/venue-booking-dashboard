"use client";

import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { addEnquiry } from "@/lib/actions";
import { addDays, addMonths, clock, dayOf, localToday, longDate, makeDate, money, monthKey, MONTHS, weekday, type ISODate } from "@/lib/dates";
import { USUAL_HOURS } from "@/lib/parse";
import { roomHire } from "@/lib/pricing";
import { checkSlot } from "@/lib/slots";
import { syncTabs, useVenue } from "@/lib/store";
import { EVENT_TYPES, type EventType } from "@/lib/types";
import DevCredit from "./DevCredit";
import FlowGradient from "./FlowGradient";
import Logo from "./Logo";
import { Field, Rolling, spring, useToday } from "./ui";

export default function Enquire() {
  const data = useVenue((s) => s.data);
  const run = useVenue((s) => s.run);
  const today = useToday();
  const [type, setType] = useState<EventType>("Wedding");
  const [guests, setGuests] = useState(100);
  const [month, setMonth] = useState(() => monthKey(addDays(localToday(), 30)));
  const [date, setDate] = useState<ISODate | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  useEffect(syncTabs, []);

  const [start, end] = USUAL_HOURS[type];
  const rooms = data.prices.rooms;
  const biggest = Math.max(...rooms.map((r) => r.capacity));

  const days = useMemo(() => {
    const first = makeDate(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, 1)!;
    const out: { date: ISODate; from: number | null }[] = [];
    for (let d = first; monthKey(d) === month; d = addDays(d, 1)) {
      const open = rooms.map((r) => ({ roomId: r.id, date: d, start, end })).filter((s) => checkSlot(s, guests, data.bookings, rooms, today).level === "free");
      out.push({ date: d, from: open.length ? Math.min(...open.map((s) => roomHire(data.prices, s))) : null });
    }
    return out;
  }, [month, guests, start, end, data, rooms, today]);

  const chosen = date ? rooms.map((r) => ({ room: r, slot: { roomId: r.id, date, start, end } })).filter(({ slot }) => checkSlot(slot, guests, data.bookings, rooms, today).level === "free") : [];
  const price = chosen.length ? Math.min(...chosen.map((c) => roomHire(data.prices, c.slot))) : null;
  const pad = (weekday(days[0].date) + 6) % 7;

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    if (!date || price === null) return;
    const text = `${type} for ${guests} guests on ${longDate(date)}, ${clock(start)} to ${clock(end)}.`;
    run((d) => addEnquiry(d, { text, source: "website", read: { client: name.trim(), email: email.trim(), type, guests, date, start, end, budget: null, evidence: [] } }, today), true);
    setSent(true);
  };

  return (
    <MotionConfig reducedMotion="user">
      <main className="client">
        <section className="client-hero">
          <FlowGradient />
          <Logo />
          <div>
            <h1>Find your date at Marlowe House</h1>
            <p>Pick a day, see the price, and send us your plans. We reply with a held date, not a brochure.</p>
          </div>
          <p className="client-demo">Demo project. Your enquiry only goes to the dashboard in this browser.</p>
        </section>
        <section className="client-form">
          <AnimatePresence mode="wait">
            {sent && date ? (
              <motion.div key="sent" className="client-done" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={spring}>
                <motion.span initial={{ scale: 0, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 300, damping: 14, delay: 0.1 }}><Check size={34} /></motion.span>
                <h2>Enquiry sent</h2>
                <p>We have your plans for {longDate(date)}. In the dashboard it is now at the top of the enquiries.</p>
                <Link className="main" href="/">Open the dashboard</Link>
                <button type="button" className="pill" onClick={() => { setSent(false); setDate(null); }}>Send another</button>
              </motion.div>
            ) : (
              <motion.form key="form" onSubmit={send} exit={{ opacity: 0, y: -20 }}>
                <fieldset className="types"><legend>What are you planning?</legend>
                  {EVENT_TYPES.map((t) => <label key={t}><input type="radio" name="type" checked={type === t} onChange={() => setType(t)} /><span>{t}</span></label>)}
                </fieldset>
                <div className="client-guests"><label htmlFor="g">Guests</label><Rolling value={String(guests)} />
                  <input id="g" type="range" min={10} max={biggest} step={5} value={guests} style={{ "--fill": `${((guests - 10) / (biggest - 10)) * 100}%` } as React.CSSProperties} onChange={(e) => setGuests(Number(e.target.value))} />
                </div>
                <div className="cal">
                  <div className="cal-head">
                    <button type="button" className="round" aria-label="Previous month" disabled={month <= monthKey(today)} onClick={() => setMonth(addMonths(month, -1))}><ArrowLeft size={17} /></button>
                    <h2 aria-live="polite">{MONTHS[Number(month.slice(5)) - 1]} {month.slice(0, 4)}</h2>
                    <button type="button" className="round" aria-label="Next month" disabled={month >= addMonths(monthKey(today), 11)} onClick={() => setMonth(addMonths(month, 1))}><ArrowRight size={17} /></button>
                  </div>
                  <div className="cal-grid" role="group" aria-label="Choose a date">
                    {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <span key={d} aria-hidden>{d}</span>)}
                    {Array.from({ length: pad }, (_, i) => <span key={`p${i}`} />)}
                    {days.map((d, i) => (
                      <motion.button key={d.date} type="button" disabled={d.from === null} aria-pressed={date === d.date} onClick={() => setDate(d.date)} initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ ...spring, delay: i * 0.008 }}>
                        <span className="sr-only">{longDate(d.date)}, {d.from === null ? "not available" : `from ${money(d.from)}`}</span>
                        <b aria-hidden>{dayOf(d.date)}</b><small aria-hidden>{d.from === null ? "" : `$${(d.from / 1000).toFixed(1)}k`}</small>
                      </motion.button>
                    ))}
                  </div>
                </div>
                <AnimatePresence>
                  {date && price !== null && (
                    <motion.div className="client-pick" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={spring}>
                      <div className="client-price"><span><b>{longDate(date)}</b><small>{clock(start)} to {clock(end)}. Open: {chosen.map((c) => c.room.name).join(", ")}</small></span><span className="from">Room hire from <Rolling value={money(price)} /></span></div>
                      <div className="grid2">
                        <Field label="Your name"><input required maxLength={80} value={name} autoComplete="name" onChange={(e) => setName(e.target.value)} /></Field>
                        <Field label="Email"><input required type="email" maxLength={120} value={email} autoComplete="email" onChange={(e) => setEmail(e.target.value)} /></Field>
                      </div>
                      <button type="submit" className="main wide">Send enquiry</button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.form>
            )}
          </AnimatePresence>
        </section>
      </main>
      <DevCredit />
    </MotionConfig>
  );
}
