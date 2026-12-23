"use client";

import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState } from "react";
import { recordPayment } from "@/lib/actions";
import { addDays, daysBetween, money, shortDate, type ISODate } from "@/lib/dates";
import { receivables } from "@/lib/insights";
import { paidSoFar } from "@/lib/pricing";
import { useVenue } from "@/lib/store";
import { useUi } from "@/lib/ui-store";
import { Bar, Card, Rolling, spring } from "./ui";

const FILTERS = [["all", "All"], ["overdue", "Overdue"], ["month", "Next 30 days"]] as const;

export default function Payments({ today }: { today: ISODate }) {
  const data = useVenue((s) => s.data);
  const run = useVenue((s) => s.run);
  const show = useUi((s) => s.show);
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  const [limit, setLimit] = useState(25);
  const all = useMemo(() => receivables(data, today), [data, today]);
  const sum = (list: typeof all) => list.reduce((s, r) => s + r.open, 0);
  const overdue = all.filter((r) => r.state === "overdue");
  const month = all.filter((r) => r.state !== "overdue" && daysBetween(today, r.due) <= 30);
  const list = filter === "all" ? all : filter === "overdue" ? overdue : month;
  const received = data.bookings.filter((b) => b.date >= today && b.status !== "released").reduce((s, b) => s + paidSoFar(b), 0);
  const signed = received + sum(all);

  const weeks = Array.from({ length: 12 }, (_, i) => {
    const from = addDays(today, i * 7);
    const items = all.filter((r) => r.state !== "overdue" && r.due >= from && daysBetween(from, r.due) < 7);
    return { from, amount: sum(items), count: items.length };
  });
  const max = Math.max(1, ...weeks.map((w) => w.amount));
  const [week, setWeek] = useState(0);

  return (
    <div className="payments">
      <Card title="Collected on upcoming events" className="pay-total" index={0}>
        <p className="figure"><Rolling value={money(received)} /></p>
        <Bar share={received / (signed || 1)} tone="blue" />
        <p className="soft">{Math.round((received / (signed || 1)) * 100)}% of {money(signed)} signed</p>
      </Card>
      <Card title="Overdue" className="pay-late" index={1}>
        <p className="figure"><Rolling value={money(sum(overdue))} /></p>
        <p className="soft">{overdue.length} {overdue.length === 1 ? "payment" : "payments"} to chase</p>
      </Card>
      <Card title="Coming in by week" className="pay-weeks" index={2} extra={<p className="soft">{shortDate(weeks[week].from)}: <b>{money(weeks[week].amount)}</b> from {weeks[week].count}</p>}>
        <div className="week-bars">
          {weeks.map((w, i) => (
            <button key={w.from} type="button" className={i === week ? "on" : ""} onPointerEnter={() => setWeek(i)} onFocus={() => setWeek(i)} aria-label={`Week of ${shortDate(w.from)}: ${money(w.amount)} from ${w.count} payments`}>
              <motion.span initial={{ height: 0 }} animate={{ height: `${(w.amount / max) * 100}%` }} transition={{ ...spring, stiffness: 140, damping: 16, delay: i * 0.03 }} />
            </button>
          ))}
        </div>
        <div className="week-axis" aria-hidden>{weeks.map((w, i) => <span key={w.from}>{i % 3 === 0 ? shortDate(w.from).slice(4) : ""}</span>)}</div>
      </Card>
      <Card className="pay-list" index={3}>
        <div className="seg" role="group" aria-label="Filter payments">
          {FILTERS.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={filter === id} onClick={() => { setFilter(id); setLimit(25); }}>
              {filter === id && <motion.span layoutId="seg" className="seg-on" transition={spring} />}
              <span>{label}</span>
            </button>
          ))}
        </div>
        <ul className="due-list">
          <AnimatePresence initial={false} mode="popLayout">
            {list.slice(0, limit).map((r) => (
              <motion.li key={`${r.booking.id}${r.label}`} layout="position" exit={{ opacity: 0, x: 80 }} transition={spring}>
                <button type="button" className="due-main" onClick={() => show({ kind: "booking", id: r.booking.id })}>
                  <b>{r.booking.client}</b><span>{r.label} for {shortDate(r.booking.date)}</span>
                </button>
                <span className={r.state === "overdue" ? "tag overdue" : "due-date"}>{r.state === "overdue" ? `Due ${shortDate(r.due)}` : shortDate(r.due)}</span>
                <strong>{money(r.open)}</strong>
                <button type="button" className="pill" disabled={all.some((o) => o.booking.id === r.booking.id && o.due < r.due)} title={all.some((o) => o.booking.id === r.booking.id && o.due < r.due) ? "An earlier payment is still open" : undefined} onClick={() => run((d) => recordPayment(d, r.booking.id, today))}>Mark paid</button>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
        {!list.length && <p className="empty">Nothing here. Every payment in this view is in.</p>}
        {list.length > limit && <button type="button" className="pill more" onClick={() => setLimit(limit + 25)}>Show 25 more</button>}
      </Card>
    </div>
  );
}
