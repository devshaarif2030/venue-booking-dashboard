"use client";

import { motion, useReducedMotion } from "motion/react";
import { Plus } from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { addDays, clock, dayOf, daysBetween, longDate, money, MONTHS, monthKey, monthOf, weekday, WEEKDAYS, yearOf, type ISODate } from "@/lib/dates";
import { roomHire } from "@/lib/pricing";
import { checkSlot, holdRank, isLive } from "@/lib/slots";
import { useVenue } from "@/lib/store";
import type { Booking, Room } from "@/lib/types";
import { useUi } from "@/lib/ui-store";
import Inbox from "./Inbox";
import { useDrag } from "./useDrag";
import { spring } from "./ui";

const DAYS = 210;

export default function Diary({ today }: { today: ISODate }) {
  const data = useVenue((s) => s.data);
  const jump = useUi((s) => s.jump);
  const box = useRef<HTMLDivElement>(null);
  const [flash, setFlash] = useState<ISODate | null>(null);
  const days = useMemo(() => Array.from({ length: DAYS }, (_, i) => addDays(today, i)), [today]);

  const byDay = useMemo(() => {
    const map = new Map<string, Booking[]>();
    for (const b of data.bookings) {
      if (!isLive(b)) continue;
      const key = `${b.date}/${b.roomId}`;
      map.set(key, [...(map.get(key) ?? []), b].sort((x, y) => x.start - y.start || x.placed - y.placed));
    }
    return map;
  }, [data.bookings]);

  useEffect(() => {
    if (!jump || !box.current) return;
    const row = box.current.querySelector<HTMLElement>(`[data-day="${jump.date}"]`);
    if (!row) return;
    const head = 96;
    box.current.scrollTo({ top: row.offsetTop - head, behavior: "smooth" });
    const on = window.setTimeout(() => setFlash(jump.date), 0);
    const off = window.setTimeout(() => setFlash(null), 2600);
    return () => { window.clearTimeout(on); window.clearTimeout(off); };
  }, [jump]);

  return (
    <div className="diary-view">
      <Inbox today={today} />
      <section className="card diary-card" aria-label="Diary">
        <WeekStrip today={today} scroller={box} />
        <div className="diary" data-diary ref={box}>
          <div className="diary-head">
            <span />
            {data.prices.rooms.map((r) => <div key={r.id}><b>{r.name}</b><span>up to {r.capacity}</span></div>)}
          </div>
          {days.map((date, i) => (
            <div key={date} className="day-wrap">
              {(i === 0 || dayOf(date) === 1) && <h3 className="month-line">{MONTHS[monthOf(date)]} <span>{yearOf(date)}</span></h3>}
              <div className={`day ${weekday(date) === 6 ? "sat-day" : ""} ${weekday(date) === 0 ? "week-end" : ""} ${flash === date ? "flash" : ""}`} data-day={date}>
                <div className="day-label"><b>{dayOf(date)}</b><span>{i === 0 ? "Today" : WEEKDAYS[weekday(date)].slice(0, 3)}</span></div>
                {data.prices.rooms.map((room) => <Cell key={room.id} room={room} date={date} today={today} list={byDay.get(`${date}/${room.id}`) ?? NONE} />)}
              </div>
            </div>
          ))}
        </div>
        <p className="diary-legend"><span><i className="swatch blue" /> Confirmed</span><span><i className="swatch green" /> Contract sent</span><span><i className="swatch pink striped" /> On hold</span><span className="hide-touch">Drag any booking to move it. Esc cancels.</span></p>
      </section>
    </div>
  );
}

const NONE: Booking[] = [];

const Cell = memo(function Cell({ room, date, today, list }: { room: Room; date: ISODate; today: ISODate; list: Booking[] }) {
  const drag = useUi((s) => s.drag);
  const over = useUi((s) => s.over?.date === date && s.over.roomId === room.id);
  const show = useUi((s) => s.show);

  let hint = null;
  if (drag) {
    const { bookings, prices } = useVenue.getState().data;
    const slot = { roomId: room.id, date, start: drag.start, end: drag.end };
    const own = drag.kind === "booking" && list.some((b) => b.id === drag.id);
    const check = checkSlot(slot, drag.guests, bookings, prices.rooms, today, drag.kind === "booking" ? drag.id : undefined);
    hint = (
      <span className={`hint ${check.level} ${over ? "over" : ""} ${own ? "own" : ""}`}>
        {own ? "Here now" : check.level === "blocked" ? check.short : <><b>{money(roomHire(prices, slot))}</b>{check.level === "second" && <span>2nd hold</span>}</>}
      </span>
    );
  }

  return (
    <div className="cell" data-cell data-room={room.id} data-date={date}>
      {!list.length && !drag && (
        <button type="button" className="cell-add" tabIndex={-1} aria-label={`New booking, ${room.name}, ${longDate(date)}`} onClick={() => show({ kind: "paste", id: `${room.id}/${date}` })}><Plus size={16} /></button>
      )}
      {list.map((b) => <Tile key={b.id} booking={b} room={room} today={today} />)}
      {hint}
    </div>
  );
});

/** Diary days run from 8 am to 2 am on the time track. */
const track = (min: number) => `${Math.max(0, Math.min(100, ((min - 480) / 1080) * 100))}%`;

function Tile({ booking: b, room, today }: { booking: Booking; room: Room; today: ISODate }) {
  const start = useDrag(today);
  const show = useUi((s) => s.show);
  const landed = useUi((s) => s.landed === b.id);
  const lifted = useUi((s) => s.drag?.id === b.id);
  const still = useReducedMotion();
  const rank = holdRank(b, useVenue.getState().data.bookings, room);
  const left = b.holdUntil ? daysBetween(today, b.holdUntil) : null;

  useEffect(() => {
    if (!landed) return;
    const t = window.setTimeout(() => useUi.setState((s) => (s.landed === b.id ? { landed: null } : {})), 1200);
    return () => window.clearTimeout(t);
  }, [landed, b.id]);

  return (
    <motion.button
      type="button"
      className={`tile ${b.status} ${landed ? "landed" : ""} ${lifted ? "lifted" : ""}`}
      initial={landed && !still ? { scale: 1.25, rotate: -4 } : false}
      animate={{ scale: 1, rotate: 0 }}
      transition={{ type: "spring", stiffness: 500, damping: 18 }}
      onPointerDown={(e) => start(e, { kind: "booking", id: b.id, title: b.client, guests: b.guests, start: b.start, end: b.end })}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => show({ kind: "booking", id: b.id })}
    >
      <span className="sr-only">{b.client}, {b.type}, {b.guests} guests, {longDate(b.date)}, {clock(b.start)} to {clock(b.end)}, {room.name}, {b.status}{rank > 1 ? ", second hold" : ""}</span>
      <span className="tile-top" aria-hidden><b>{b.client}</b>{rank > 1 && <i>2nd</i>}{b.status === "hold" && rank === 1 && left !== null && <i className={left <= 1 ? "hot" : ""}>{left < 0 ? "ended" : `${left}d`}</i>}</span>
      <span className="tile-sub" aria-hidden>{b.type}, {b.guests}</span>
      <span className="tile-track" aria-hidden><span style={{ left: track(b.start), right: `calc(100% - ${track(b.end)})` }} /></span>
    </motion.button>
  );
}

/** One column of dots per week. Doubles as a scrollbar for the diary. */
function WeekStrip({ today, scroller }: { today: ISODate; scroller: RefObject<HTMLDivElement | null> }) {
  const bookings = useVenue((s) => s.data.bookings);
  const jumpTo = useUi((s) => s.jumpTo);
  const [at, setAt] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();
  const weeks = useMemo(
    () =>
      Array.from({ length: DAYS / 7 }, (_, i) => {
        const from = addDays(today, i * 7);
        const on = bookings.filter((b) => isLive(b) && b.date >= from && daysBetween(from, b.date) < 7).sort((a, b) => ORDER[a.status] - ORDER[b.status]);
        return { from, on };
      }),
    [bookings, today],
  );

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let frame = 0;
    const read = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const rows = el.querySelectorAll<HTMLElement>("[data-day]");
        let low = 0;
        let high = rows.length - 1;
        while (low < high) {
          const mid = (low + high) >> 1;
          if (rows[mid].offsetTop + rows[mid].offsetHeight < el.scrollTop + 97) low = mid + 1;
          else high = mid;
        }
        setAt(Math.floor(low / 7));
      });
    };
    el.addEventListener("scroll", read, { passive: true });
    return () => { el.removeEventListener("scroll", read); cancelAnimationFrame(frame); };
  }, [scroller]);

  useEffect(() => {
    const s = strip.current;
    const w = s?.children[at] as HTMLElement | undefined;
    if (s && w) s.scrollTo({ left: w.offsetLeft - s.clientWidth / 2, behavior: "smooth" });
  }, [at]);

  return (
    <div className="strip" ref={strip}>
      {weeks.map((w, i) => {
        const newMonth = i === 0 || monthKey(w.from) !== monthKey(weeks[i - 1].from);
        return (
          <button key={w.from} type="button" className="strip-week" onClick={() => jumpTo(w.from)} aria-current={at === i}>
            <span className="sr-only">Week of {longDate(w.from)}, {w.on.length} events</span>
            {at === i && <motion.span layoutId="strip-here" className="strip-here" transition={still ? { duration: 0 } : spring} />}
            <span className="strip-dots">{w.on.slice(0, 10).map((b) => <i key={b.id} className={b.status} />)}</span>
            <span className="strip-label" aria-hidden>{newMonth ? MONTHS[monthOf(w.from)].slice(0, 3) : ""}</span>
          </button>
        );
      })}
    </div>
  );
}

const ORDER = { confirmed: 0, contract: 1, hold: 2, released: 3 };
