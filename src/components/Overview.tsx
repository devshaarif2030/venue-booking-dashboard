"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowUpRight, CalendarSearch, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { money, shortDate, addDays, weekday, type ISODate } from "@/lib/dates";
import { byMonth, byWeekday, insights, pipeline, saturdays, tasks, valueByStatus } from "@/lib/insights";
import { parseDateSearch } from "@/lib/parse";
import { roomHire } from "@/lib/pricing";
import { checkSlot } from "@/lib/slots";
import { useVenue } from "@/lib/store";
import { useUi } from "@/lib/ui-store";
import FlowGradient from "./FlowGradient";
import { Bar, Card, Rolling, spring } from "./ui";

const compact = (n: number) => (n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(2)}M` : n >= 1000 ? `$${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}k` : money(n));

export default function Overview({ today }: { today: ISODate }) {
  return (
    <div className="overview">
      <Funnel today={today} />
      <Booked today={today} />
      <Months today={today} />
      <Week today={today} />
      <Saturdays today={today} />
      <InsightCard today={today} />
      <Tasks today={today} />
    </div>
  );
}

function Funnel({ today }: { today: ISODate }) {
  const data = useVenue((s) => s.data);
  const stages = useMemo(() => pipeline(data, today), [data, today]);
  const [active, setActive] = useState(2);
  const top = Math.max(1, stages[0].count);
  const still = useReducedMotion();
  const share = (n: number) => (n / top) * 100;

  return (
    <Card title="From enquiry to paid" className="funnel" index={0} extra={<p className="legend"><i className="swatch blue striped" /> Has not moved on yet</p>}>
      <div className="funnel-plot">
        {stages.map((s, i) => {
          const next = stages[i + 1]?.count ?? s.count;
          const on = active === i;
          return (
            <button key={s.id} type="button" className={`stage ${on ? "on" : ""}`} onPointerEnter={() => setActive(i)} onFocus={() => setActive(i)} onClick={() => setActive(i)}>
              <span className="stage-head">
                <span>{s.label}</span>
                <b>{s.count}</b>
                <span className="sr-only">events, {money(s.value)}</span>
              </span>
              <span className="stage-area">
                {i < stages.length - 1 && (
                  <svg className="stage-slope" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
                    <motion.path initial={still ? false : { d: "M0 100 L100 100 L100 100 L0 100Z" }} animate={{ d: `M0 ${100 - share(s.count)} L100 ${100 - share(next)} L100 100 L0 100Z` }} transition={{ ...spring, stiffness: 120, damping: 20, delay: 0.15 + i * 0.07 }} />
                  </svg>
                )}
                <motion.span className="stage-bar" initial={still ? false : { height: "0%" }} animate={{ height: `${share(s.count)}%` }} transition={{ ...spring, stiffness: 120, damping: 17, delay: 0.1 + i * 0.07 }}>
                  <span className="stage-stay striped" style={{ height: `${s.count ? ((s.count - next) / s.count) * 100 : 0}%` }} />
                </motion.span>
              </span>
              <AnimatePresence>
                {on && (
                  <motion.span className="stage-tip" aria-hidden initial={{ opacity: 0, y: 8, scale: 0.92 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.1 } }} transition={spring}>
                    <b>{compact(s.value)}</b>
                    {i > 0 && <span>{Math.round((s.count / Math.max(1, stages[i - 1].count)) * 100)}% of the stage before</span>}
                    {i === 0 && <span>open quotes and bookings</span>}
                  </motion.span>
                )}
              </AnimatePresence>
            </button>
          );
        })}
      </div>
      <FindDate today={today} />
    </Card>
  );
}

function FindDate({ today }: { today: ISODate }) {
  const [text, setText] = useState("");
  const data = useVenue((s) => s.data);
  const jumpTo = useUi((s) => s.jumpTo);
  const still = useReducedMotion();
  const query = text.trim();

  const found = useMemo(() => {
    if (query.length < 3) return null;
    const q = parseDateSearch(query, today);
    const out: { date: ISODate; room: string; hire: number }[] = [];
    for (let date = q.from; date <= q.to && out.length < 8; date = addDays(date, 1)) {
      if (q.weekdays.length && !q.weekdays.includes(weekday(date))) continue;
      const open = data.prices.rooms
        .map((r) => ({ r, slot: { roomId: r.id, date, start: 1020, end: 1380 } }))
        .filter(({ slot }) => checkSlot(slot, q.guests, data.bookings, data.prices.rooms, today).level === "free")
        .sort((a, b) => a.r.capacity - b.r.capacity)[0];
      if (open) out.push({ date, room: open.r.name, hire: roomHire(data.prices, open.slot) });
    }
    return out;
  }, [query, data, today]);

  return (
    <div className="find">
      <label className="find-label" htmlFor="find"><CalendarSearch size={16} aria-hidden /> Find an open evening</label>
      <input id="find" value={text} onChange={(e) => setText(e.target.value)} placeholder="Saturdays in May for 150 guests" autoComplete="off" />
      <div className="find-results" aria-live="polite">
        {found?.map((f, i) => (
          <motion.button key={`${f.date}${f.room}`} type="button" className="chip" initial={still ? false : { opacity: 0, y: 16, rotate: -3 }} animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ ...spring, delay: i * 0.035 }} onClick={() => jumpTo(f.date)}>
            <b>{shortDate(f.date)}</b> {f.room} <span>{money(f.hire)}</span>
          </motion.button>
        ))}
        {found?.length === 0 && <p>No open evening matches. Try fewer guests, another month or another day.</p>}
        {!found && (
          <>
            {["Fridays in March for 200 guests", "Weekends for 100 guests", "Weekdays for 40 guests"].map((t) => (
              <button key={t} type="button" className="chip quiet" onClick={() => setText(t)}>{t}</button>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

function Booked({ today }: { today: ISODate }) {
  const data = useVenue((s) => s.data);
  const go = useUi((s) => s.go);
  const v = useMemo(() => valueByStatus(data, today), [data, today]);
  const all = v.confirmed + v.contract + v.hold || 1;
  return (
    <Card title="Upcoming value" className="value" index={1} extra={<button type="button" className="round" aria-label="Open payments" onClick={() => go("payments")}><ArrowUpRight size={18} /></button>}>
      <p className="figure"><Rolling value={money(all)} /></p>
      <dl className="bars">
        <div><dt>Confirmed</dt><dd>{money(v.confirmed)}</dd><dd><Bar share={v.confirmed / all} tone="blue" /></dd></div>
        <div><dt>Contract sent</dt><dd>{money(v.contract)}</dd><dd><Bar share={v.contract / all} tone="green" /></dd></div>
        <div><dt>On hold</dt><dd>{money(v.hold)}</dd><dd><Bar share={v.hold / all} tone="pink" striped /></dd></div>
      </dl>
    </Card>
  );
}

function Months({ today }: { today: ISODate }) {
  const data = useVenue((s) => s.data);
  const months = useMemo(() => byMonth(data, today, 6), [data, today]);
  const [active, setActive] = useState<number | null>(null);
  const still = useReducedMotion();
  const max = Math.max(1, ...months.map((m) => m.firm + m.held)) * 1.08;
  const W = 300;
  const H = 150;
  const step = W / months.length;
  const y = (n: number) => H - (n / max) * H;
  const line = (pick: (m: (typeof months)[number]) => number) => months.map((m, i) => `${i ? "L" : "M"}${i * step} ${y(pick(m))} L${(i + 1) * step} ${y(pick(m))}`).join(" ");
  const peak = months.reduce((best, m, i) => (m.firm > months[best].firm ? i : best), 0);
  const shown = active ?? peak;
  const m = months[shown];

  return (
    <Card title="Signed value by month" className="months" index={2}>
      <div className="months-plot">
        <motion.p className="float-tip" animate={{ left: `${((shown + 0.5) / months.length) * 100}%`, top: `${(y(m.firm) / H) * 100}%` }} transition={spring}>
          <b>{compact(m.firm)}</b>
          {active !== null && <span>{m.events} events, {compact(m.held)} on hold</span>}
        </motion.p>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
          <defs>
            <pattern id="ribs" width="5" height="8" patternUnits="userSpaceOnUse"><rect width="2" height="8" fill="var(--pink)" /></pattern>
            <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".5" /><stop offset="1" stopColor="#fff" stopOpacity=".1" /></linearGradient>
            <mask id="fall"><rect width={W} height={H} fill="url(#fade)" /></mask>
          </defs>
          <motion.path d={`${line((x) => x.firm)} L${W} ${H} L0 ${H}Z`} fill="url(#ribs)" mask="url(#fall)" initial={still ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.7, duration: 0.6 }} />
          <motion.path d={line((x) => x.firm)} fill="none" stroke="var(--pink)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" initial={still ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.2, ease: "easeInOut", delay: 0.2 }} />
        </svg>
        <div className="months-hit" onPointerLeave={() => setActive(null)}>
          {months.map((x, i) => (
            <button key={x.key} type="button" onPointerEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)} onClick={() => useUi.getState().jumpTo(i ? `${x.key}-01` : today)} aria-label={`${x.label}: ${money(x.firm)} signed, ${money(x.held)} on hold, ${x.events} events. Open in the diary.`} />
          ))}
        </div>
      </div>
      <div className="months-axis" aria-hidden>{months.map((x) => <span key={x.key}>{x.label}</span>)}</div>
    </Card>
  );
}

function Week({ today }: { today: ISODate }) {
  const data = useVenue((s) => s.data);
  const show = useUi((s) => s.show);
  const days = useMemo(() => byWeekday(data, today), [data, today]);
  const still = useReducedMotion();
  const total = days.reduce((s, d) => s + d.events.length, 0);
  const peak = days.reduce((a, b) => (b.events.length > a.events.length ? b : a));
  return (
    <Card title="Busiest days" className="week" index={3} extra={<p className="soft">Next 12 weeks</p>}>
      <div className="split">
        <p className="figure"><Rolling value={String(total)} /><small>events</small></p>
        <div className="dots">
          {days.map((d, col) => (
            <div key={d.label} className={`dot-col ${d === peak ? "peak" : ""}`}>
              {d === peak && <span className="tip-pill">Peak: <b>{d.label.slice(0, 3)}</b></span>}
              <div className="dot-stack">
                {d.events.map((b, i) => (
                  <motion.button key={b.id} type="button" tabIndex={-1} className="dot" title={`${b.client}, ${shortDate(b.date)}`} aria-label={`${b.client}, ${shortDate(b.date)}`} onClick={() => show({ kind: "booking", id: b.id })} initial={still ? false : { y: -120, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 300, damping: 19, delay: 0.25 + col * 0.04 + i * 0.03 }} />
                ))}
              </div>
              <span className="dot-label"><span aria-hidden>{d.label.slice(0, 1)}</span><span className="sr-only">{d.label}: {d.events.length} events</span></span>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}

function Saturdays({ today }: { today: ISODate }) {
  const data = useVenue((s) => s.data);
  const jumpTo = useUi((s) => s.jumpTo);
  const rooms = useMemo(() => saturdays(data, today), [data, today]);
  const still = useReducedMotion();
  return (
    <Card title="Next 12 Saturdays" className="sats" index={4} extra={<p className="legend"><i className="swatch blue" /> Booked <i className="swatch pink striped" /> Held <i className="swatch free" /> Open</p>}>
      <div className="sat-rows">
        {rooms.map((r, row) => (
          <div key={r.room.id} className="sat-row">
            <span>{r.room.name}</span>
            <div>
              {r.weeks.map((w, i) => (
                <motion.button key={w.date} type="button" className={`sat ${w.state}`} onClick={() => jumpTo(w.date)} title={`${shortDate(w.date)}: ${w.state}`} aria-label={`${r.room.name}, ${shortDate(w.date)}: ${w.state === "free" ? "open" : w.state}`} initial={still ? false : { scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 400, damping: 18, delay: 0.3 + (i + row) * 0.03 }} />
              ))}
            </div>
            <b>{r.booked}/12</b>
          </div>
        ))}
      </div>
    </Card>
  );
}

const TURN_MS = 7000;

function InsightCard({ today }: { today: ISODate }) {
  const data = useVenue((s) => s.data);
  const { jumpTo, go } = useUi.getState();
  const list = useMemo(() => insights(data, today), [data, today]);
  const [at, setAt] = useState(0);
  const [paused, setPaused] = useState(false);
  const still = useReducedMotion();
  const index = at % list.length;
  const item = list[index];

  useEffect(() => {
    if (paused || still || list.length < 2) return;
    const t = window.setTimeout(() => setAt((n) => n + 1), TURN_MS);
    return () => window.clearTimeout(t);
  }, [at, paused, still, list.length]);

  return (
    <motion.section className="card insight" initial={still ? false : { opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ ...spring, delay: 0.25 }} onPointerEnter={() => setPaused(true)} onPointerLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)} aria-label="What stands out">
      <FlowGradient />
      <AnimatePresence mode="wait">
        <motion.div key={index} className="insight-text" initial={still ? false : { opacity: 0, y: 24, filter: "blur(8px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -16, filter: "blur(8px)", transition: { duration: 0.2 } }} transition={{ duration: 0.5 }}>
          <p className="insight-figure">{item.figure}</p>
          <p className="insight-title">{item.title}</p>
          <p>{item.detail}</p>
          <button type="button" className="glass" onClick={() => (item.action.view === "diary" ? jumpTo(item.action.date ?? today) : go("payments"))}>{item.action.label} <ChevronRight size={16} aria-hidden /></button>
        </motion.div>
      </AnimatePresence>
      <div className="insight-steps">
        {list.map((x, i) => (
          <button key={x.title} type="button" aria-label={`Insight ${i + 1} of ${list.length}`} aria-current={i === index} onClick={() => setAt(i)}>
            <span className={i === index ? (paused || still ? "full" : "run") : ""} style={{ animationDuration: `${TURN_MS}ms` }} />
          </button>
        ))}
      </div>
    </motion.section>
  );
}

const KIND = { clash: "Too close",  overdue: "Overdue", expired: "Hold ended", expiring: "Ending soon", contest: "Second hold" } as const;

function Tasks({ today }: { today: ISODate }) {
  const data = useVenue((s) => s.data);
  const show = useUi((s) => s.show);
  const list = useMemo(() => tasks(data, today), [data, today]);
  return (
    <Card title="Needs you now" className="tasks" index={6} extra={<p className="soft">{list.length} open</p>}>
      <ul>
        <AnimatePresence initial={false}>
          {list.slice(0, 6).map((t) => (
            <motion.li key={`${t.kind}${t.id}`} layout exit={{ opacity: 0, x: 60 }} transition={spring}>
              <button type="button" onClick={() => show({ kind: "booking", id: t.id })}>
                <span className={`tag ${t.kind}`}>{KIND[t.kind]}</span>
                <span className="task-main"><b>{t.title}</b><span>{t.detail}</span></span>
                {t.amount !== undefined && <strong>{money(t.amount)}</strong>}
                <ChevronRight size={16} aria-hidden />
              </button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      {!list.length && <p className="empty">Nothing is overdue and no hold is about to end.</p>}
    </Card>
  );
}
