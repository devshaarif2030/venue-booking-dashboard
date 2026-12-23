"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check, Copy, Sparkles, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import * as act from "@/lib/actions";
import { clock, daysBetween, longDate, money, relativeDays, shortDate, type ISODate } from "@/lib/dates";
import { highlight, parseEnquiry } from "@/lib/parse";
import { DRINKS_LABEL, FOOD_LABEL, paidSoFar, quote, schedule } from "@/lib/pricing";
import { holdRank, suggest } from "@/lib/slots";
import { useVenue } from "@/lib/store";
import { EVENT_TYPES, type Booking, type DrinksId, type Enquiry, type EnquiryDetails, type EventType, type FoodId } from "@/lib/types";
import { useUi } from "@/lib/ui-store";
import { DateInput, Field, Rolling, spring } from "./ui";

export default function Panel({ today }: { today: ISODate }) {
  const open = useUi((s) => s.open);
  const show = useUi((s) => s.show);
  const booking = useVenue((s) => (open?.kind === "booking" ? s.data.bookings.find((b) => b.id === open.id) : undefined));
  const enquiry = useVenue((s) => (open?.kind === "enquiry" ? s.data.enquiries.find((e) => e.id === open.id) : undefined));
  const still = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const key = open ? (open.kind === "paste" || booking || enquiry ? `${open.kind}${open.id}` : null) : null;

  useEffect(() => {
    if (!key) return;
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") show(null);
      if (e.key !== "Tab" || !ref.current) return;
      const items = ref.current.querySelectorAll<HTMLElement>("button:not(:disabled), input, select, textarea, a[href]");
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); before?.focus?.(); };
  }, [key, show]);

  const title = open?.kind === "booking" ? booking?.client : open?.kind === "enquiry" ? enquiry?.read.client ?? "Enquiry" : "New enquiry";
  return (
    <AnimatePresence>
      {key && (
        <>
          <motion.div className="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => show(null)} />
          <motion.div ref={ref} key={key} className="panel" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} initial={still ? { opacity: 0 } : { x: "104%", rotate: 1.5 }} animate={{ x: 0, rotate: 0, opacity: 1 }} exit={still ? { opacity: 0 } : { x: "104%", transition: { duration: 0.22, ease: "easeIn" } }} transition={{ ...spring, stiffness: 300 }}>
            <button type="button" className="round panel-close" aria-label="Close" onClick={() => show(null)}><X size={18} /></button>
            {booking && <BookingPanel b={booking} today={today} />}
            {enquiry && <EnquiryPanel key={enquiry.id} e={enquiry} today={today} />}
            {open?.kind === "paste" && <PastePanel target={open.id} today={today} />}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

const STEPS: { id: Booking["status"]; label: string }[] = [{ id: "hold", label: "On hold" }, { id: "contract", label: "Contract sent" }, { id: "confirmed", label: "Confirmed" }];

function BookingPanel({ b, today }: { b: Booking; today: ISODate }) {
  const data = useVenue((s) => s.data);
  const run = useVenue((s) => s.run);
  const show = useUi((s) => s.show);
  const room = data.prices.rooms.find((r) => r.id === b.roomId)!;
  const q = quote(b, data.prices);
  const plan = schedule(b, q.total, today);
  const nextDue = plan.find((p) => p.state !== "paid");
  const rank = holdRank(b, data.bookings, room);
  const rival = rank > 1 ? act.firstHold(data, b) : null;
  const over = paidSoFar(b) - q.total;
  const at = STEPS.findIndex((s) => s.id === b.status);
  const gone = b.status === "released";
  const move = (change: Partial<Booking>) => run((d) => act.moveBooking(d, b.id, { roomId: b.roomId, date: b.date, start: b.start, end: b.end, ...change }, today));

  return (
    <div className="panel-body">
      <h2>{b.client}</h2>
      <p className="soft">{b.type}, {longDate(b.date)}</p>

      <ol className="steps" aria-label="Status">
        {STEPS.map((s, i) => (
          <li key={s.id} className={!gone && i <= at ? "done" : ""} aria-current={i === at ? "step" : undefined}>
            <i>{!gone && i < at ? <Check size={13} /> : null}</i>{s.label}
          </li>
        ))}
      </ol>

      {gone && <p className="notice">This booking is off the diary.</p>}
      {rival && (
        <div className="notice pink">
          <p><b>{rival.client}</b> has the first hold{rival.holdUntil ? ` until ${shortDate(rival.holdUntil)}` : ""}. You can ask them to decide within {act.CHALLENGE_DAYS} days.</p>
          <button type="button" className="pill" onClick={() => run((d) => act.challengeFirstHold(d, b.id, today))}>Challenge first hold</button>
        </div>
      )}

      {!gone && (
        <div className="panel-actions">
          {b.status === "hold" && <button type="button" className="main" onClick={() => run((d) => act.sendContract(d, b.id, today))}>Send contract</button>}
          {b.status !== "hold" && nextDue && <button type="button" className="main" onClick={() => run((d) => act.recordPayment(d, b.id, today))}>Record {money(nextDue.open)} received</button>}
          {b.status === "hold" && <button type="button" className="pill" onClick={() => run((d) => act.extendHold(d, b.id, today))}>Extend hold {act.HOLD_DAYS} days</button>}
          <button type="button" className="pill danger" onClick={() => { if (run((d) => act.release(d, b.id, today)).ok) show(null); }}>{b.status === "hold" ? "Release hold" : "Cancel booking"}</button>
        </div>
      )}
      {b.status === "hold" && b.holdUntil && <p className="soft">Hold {daysBetween(today, b.holdUntil) < 0 ? "ended" : "ends"} {relativeDays(today, b.holdUntil)}, {shortDate(b.holdUntil)}.</p>}

      <h3>When and where</h3>
      <div className="grid2">
        <Field label="Date"><DateInput value={b.date} min={today} disabled={gone} onDate={(date) => date && move({ date })} /></Field>
        <Field label="Room"><select value={b.roomId} disabled={gone} onChange={(e) => move({ roomId: e.target.value })}>{data.prices.rooms.map((r) => <option key={r.id} value={r.id}>{r.name}, up to {r.capacity}</option>)}</select></Field>
        <Field label="Starts"><TimeSelect value={b.start} from={420} to={1320} disabled={gone} onChange={(start) => move({ start })} /></Field>
        <Field label="Ends"><TimeSelect value={b.end} from={Math.max(b.start + 60, 540)} to={1560} disabled={gone} onChange={(end) => move({ end })} /></Field>
      </div>

      <h3>Guests and menu</h3>
      <div className="guests">
        <input type="range" aria-label="Guests" min={5} max={room.capacity} step={5} value={b.guests} disabled={gone} style={{ "--fill": `${((b.guests - 5) / (room.capacity - 5)) * 100}%` } as React.CSSProperties} onChange={(e) => run((d) => act.editBooking(d, b.id, { guests: Number(e.target.value) }, today), true)} />
        <b>{b.guests}</b>
      </div>
      <div className="grid2">
        <Field label="Food"><select value={b.food} disabled={gone} onChange={(e) => run((d) => act.editBooking(d, b.id, { food: e.target.value as FoodId }, today), true)}>{(Object.keys(FOOD_LABEL) as FoodId[]).map((f) => <option key={f} value={f}>{FOOD_LABEL[f]}{f !== "none" ? `, $${data.prices.food[f]} each` : ""}</option>)}</select></Field>
        <Field label="Drinks"><select value={b.drinks} disabled={gone} onChange={(e) => run((d) => act.editBooking(d, b.id, { drinks: e.target.value as DrinksId }, today), true)}>{(Object.keys(DRINKS_LABEL) as DrinksId[]).map((f) => <option key={f} value={f}>{DRINKS_LABEL[f]}{f !== "none" ? `, $${data.prices.drinks[f]} each` : ""}</option>)}</select></Field>
      </div>

      <h3>Quote</h3>
      <dl className="quote">
        <div><dt>Room hire</dt><dd>{money(q.hire)}</dd></div>
        <div><dt>Food</dt><dd>{money(q.food)}</dd></div>
        <div><dt>Drinks</dt><dd>{money(q.drinks)}</dd></div>
        <div><dt>Service, {Math.round(data.prices.serviceRate * 100)}% of food and drinks</dt><dd>{money(q.service)}</dd></div>
        <div><dt>Tax, {Math.round(data.prices.taxRate * 100)}%</dt><dd>{money(q.tax)}</dd></div>
        <div className="sum"><dt>Total</dt><dd><Rolling value={money(q.total)} /></dd></div>
      </dl>

      {plan.length > 0 && (
        <>
          <h3>Payments</h3>
          <ul className="plan">
            {plan.map((p) => (
              <li key={p.label} className={p.state}>
                <i>{p.state === "paid" && <Check size={13} />}</i>
                <span><b>{p.label}</b><small>{p.state === "paid" ? "Paid" : `${p.state === "overdue" ? "Was due" : "Due"} ${shortDate(p.due)}`}</small></span>
                <strong>{money(p.state === "paid" ? p.amount : p.open)}</strong>
              </li>
            ))}
          </ul>
          {over > 0 && <p className="notice">The client has paid {money(over)} more than the new total. A refund is due.</p>}
        </>
      )}

      <h3>Notes</h3>
      <textarea rows={3} aria-label="Notes" value={b.notes} placeholder="Access times, supplier details, dietary needs" onChange={(e) => run((d) => act.editBooking(d, b.id, { notes: e.target.value }, today), true)} />

      {b.log.length > 0 && (
        <>
          <h3>History</h3>
          <ul className="log">{b.log.map((l, i) => <li key={`${l.date}${i}`}><time dateTime={l.date}>{shortDate(l.date)}</time>{l.text}</li>)}</ul>
        </>
      )}
    </div>
  );
}

function TimeSelect({ value, from, to, onChange, disabled }: { value: number; from: number; to: number; onChange: (n: number) => void; disabled?: boolean }) {
  const options = new Set<number>([value]);
  for (let t = from; t <= to; t += 30) options.add(t);
  return (
    <select value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))}>
      {[...options].sort((a, b) => a - b).map((t) => <option key={t} value={t}>{clock(t)}{t >= 1440 ? " (next day)" : ""}</option>)}
    </select>
  );
}

function EnquiryPanel({ e, today }: { e: Enquiry; today: ISODate }) {
  const data = useVenue((s) => s.data);
  const run = useVenue((s) => s.run);
  const say = useVenue((s) => s.say);
  const { show, jumpTo } = useUi.getState();
  const [from, to] = act.enquiryHours(e.read);
  const r = e.read;

  const options = useMemo(
    () => (r.date && r.guests ? suggest({ date: r.date, start: from, end: to, guests: r.guests }, data.bookings, data.prices, today) : []),
    [r.date, r.guests, from, to, data, today],
  );
  const setRead = (change: Partial<EnquiryDetails>) =>
    run((d) => ({ ok: true, message: "", data: { ...d, enquiries: d.enquiries.map((x) => (x.id === e.id ? { ...x, read: { ...x.read, ...change } } : x)) } }), true);

  const first = (r.client ?? "there").split(" ")[0];
  const best = options[0];
  const reply = best
    ? `Hi ${first},\n\nThank you for your enquiry. ${best.slot.date === r.date ? `${longDate(best.slot.date)} is open` : `We cannot host your group on ${longDate(r.date!)}, but ${longDate(best.slot.date)} is open`} in our ${best.room.name}, which takes up to ${best.room.capacity} guests. Room hire is ${money(best.hire)} from ${clock(from)} to ${clock(to)}.\n\nWould you like us to hold it for ${act.HOLD_DAYS} days while you decide?\n\nMarlowe House Events`
    : `Hi ${first},\n\nThank you for your enquiry. Could you tell us ${[!r.guests && "how many guests you expect", !r.date && "which date you have in mind"].filter(Boolean).join(" and ") || "whether another date could work"}? We will then send you the open rooms and prices.\n\nMarlowe House Events`;

  return (
    <div className="panel-body">
      <h2>{r.client ?? "Name not given"}</h2>
      <p className="soft">Received {relativeDays(today, e.received)} by {e.source === "email" ? "email" : "website"}</p>
      <Evidence text={e.text} evidence={r.evidence} />
      <DetailsForm read={r} today={today} onChange={setRead} />

      <h3>Best open slots</h3>
      {options.length ? (
        <ul className="options">
          {options.map((o, i) => (
            <motion.li key={`${o.slot.date}${o.room.id}`} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.1 + i * 0.06 }}>
              <span><b>{shortDate(o.slot.date)}, {o.room.name}</b><small>{o.why}, up to {o.room.capacity} guests</small></span>
              <strong>{money(o.hire)}</strong>
              <button type="button" className="pill" onClick={() => {
                const done = run((d) => act.placeEnquiry(d, e.id, o.slot, today));
                if (done.ok) { show(null); jumpTo(o.slot.date); useUi.setState({ landed: done.id ?? null }); }
              }}>Place hold</button>
            </motion.li>
          ))}
        </ul>
      ) : <p className="empty">{!r.guests ? "Add the guest count to see rooms that fit." : !r.date ? "Add a date to see what is open." : "No open slot near this date fits. Try another date or a smaller group."}</p>}

      <h3>Reply draft</h3>
      <pre className="reply">{reply}</pre>
      <div className="panel-actions">
        <button type="button" className="pill" onClick={() => navigator.clipboard.writeText(reply).then(() => say("Reply copied."), () => say("Copying is blocked in this browser. Select the text instead.", true))}><Copy size={15} aria-hidden /> Copy reply</button>
        <button type="button" className="pill danger" onClick={() => { run((d) => ({ ok: true, message: `Enquiry from ${r.client ?? "this client"} removed.`, data: { ...d, enquiries: d.enquiries.filter((x) => x.id !== e.id) } })); show(null); }}>Remove enquiry</button>
      </div>
    </div>
  );
}

/** The original words, with the parts that were used marked one after another. */
function Evidence({ text, evidence }: { text: string; evidence: EnquiryDetails["evidence"] }) {
  const parts = highlight(text, evidence);
  let n = 0;
  return (
    <div className="mail">
      {parts.map((p, i) => (p.field ? <mark key={i} title={p.field} style={{ animationDelay: `${0.25 + n++ * 0.14}s` }}>{p.text}</mark> : <span key={i}>{p.text}</span>))}
    </div>
  );
}

export function DetailsForm({ read: r, today, onChange }: { read: EnquiryDetails; today: ISODate; onChange: (c: Partial<EnquiryDetails>) => void }) {
  const [from, to] = act.enquiryHours(r);
  return (
    <div className="grid2">
      <Field label="Client"><input value={r.client ?? ""} onChange={(e) => onChange({ client: e.target.value || null })} /></Field>
      <Field label="Email"><input type="email" value={r.email ?? ""} onChange={(e) => onChange({ email: e.target.value || null })} /></Field>
      <Field label="Event"><select value={r.type ?? ""} onChange={(e) => onChange({ type: (e.target.value || null) as EventType | null })}><option value="">Choose</option>{EVENT_TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field>
      <Field label="Guests"><input type="number" inputMode="numeric" min={1} max={2000} className={r.guests ? "" : "needs"} value={r.guests ?? ""} onChange={(e) => onChange({ guests: e.target.value ? Math.max(1, Math.round(Number(e.target.value))) : null })} /></Field>
      <Field label="Date"><DateInput value={r.date} min={today} className={r.date ? "" : "needs"} onDate={(date) => onChange({ date })} /></Field>
      <Field label="Budget ($)"><input type="number" inputMode="numeric" min={0} value={r.budget ?? ""} onChange={(e) => onChange({ budget: e.target.value ? Number(e.target.value) : null })} /></Field>
      <Field label="Starts" hint={r.start === null ? "Usual hours, not stated" : undefined}><TimeSelect value={from} from={420} to={1320} onChange={(start) => onChange({ start, end: Math.max(to, start + 60) })} /></Field>
      <Field label="Ends"><TimeSelect value={to} from={from + 60} to={1560} onChange={(end) => onChange({ start: from, end })} /></Field>
    </div>
  );
}

const SAMPLE = "Hi, we'd like to host our team dinner for 80 people on 14 May, 6 to 11 pm. Budget is about $9,000.\n\nThanks,\nHelen Marsh\nhelen@example.com";
const EMPTY: EnquiryDetails = { client: null, email: null, type: null, guests: null, date: null, start: null, end: null, budget: null, evidence: [] };

function PastePanel({ target, today }: { target: string; today: ISODate }) {
  const [roomId, date] = target.split("/");
  const room = useVenue((s) => s.data.prices.rooms.find((r) => r.id === roomId));
  const run = useVenue((s) => s.run);
  const { show } = useUi.getState();
  const [text, setText] = useState("");
  const [read, setRead] = useState<EnquiryDetails | null>(room ? { ...EMPTY, date } : null);
  const [busy, setBusy] = useState(false);
  const [by, setBy] = useState<"ai" | "rules" | null>(null);

  const readText = async (value: string) => {
    setBusy(true);
    let result: { read: EnquiryDetails; by: "ai" | "rules" } = { read: parseEnquiry(value, today), by: "rules" };
    try {
      const res = await fetch("/api/read-enquiry", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: value, today }) });
      if (res.ok) result = await res.json();
    } catch {
      // Offline or blocked: the rules in the browser have already read it.
    }
    setRead({ ...result.read, date: room ? date : result.read.date });
    setBy(result.by);
    setBusy(false);
  };

  const save = () => {
    if (!read) return;
    const added = run((d) => act.addEnquiry(d, { text: text.trim() || "Added by hand.", source: "email", read }, today));
    if (!added.ok || !added.id) return;
    if (room && read.guests) {
      const [start, end] = act.enquiryHours(read);
      const placed = run((d) => act.placeEnquiry(d, added.id!, { roomId: room.id, date: read.date ?? date, start, end }, today));
      if (placed.ok) { useUi.setState({ landed: placed.id ?? null }); show(null); return; }
    }
    show({ kind: "enquiry", id: added.id });
  };

  return (
    <div className="panel-body">
      <h2>New enquiry</h2>
      <p className="soft">{room ? `For ${room.name}, ${longDate(date)}` : "Paste the client's email and the details are filled in for you."}</p>
      <textarea rows={7} value={text} maxLength={3000} aria-label="Client's email" placeholder="Paste the email here" onChange={(e) => setText(e.target.value)} />
      <div className="panel-actions">
        <button type="button" className={read && by ? "pill" : "main"} disabled={busy || text.trim().length < 10} onClick={() => readText(text)}><Sparkles size={16} aria-hidden /> {busy ? "Reading" : "Read email"}</button>
        {!text && <button type="button" className="pill" onClick={() => setText(SAMPLE)}>Use a sample</button>}
      </div>
      {read && by && <><p className="soft">{by === "ai" ? "Read by AI." : "Read by the built-in rules."} Check the details before you save.</p><Evidence key={text} text={text} evidence={read.evidence} /></>}
      {read && (
        <>
          <DetailsForm read={read} today={today} onChange={(c) => setRead({ ...read, ...c })} />
          <div className="panel-actions"><button type="button" className="main" onClick={save}>{room && read.guests ? "Place hold" : "Add to inbox"}</button></div>
        </>
      )}
    </div>
  );
}
