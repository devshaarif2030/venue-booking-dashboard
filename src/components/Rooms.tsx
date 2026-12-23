"use client";

import { useMemo } from "react";
import { money, MONTHS, type ISODate } from "@/lib/dates";
import { saturdays } from "@/lib/insights";
import { DRINKS_LABEL, FOOD_LABEL } from "@/lib/pricing";
import { useVenue } from "@/lib/store";
import type { DrinksId, FoodId, Room } from "@/lib/types";
import { Bar, Card } from "./ui";

const whole = (v: string, max: number) => Math.min(max, Math.max(0, Math.round(Number(v) || 0)));

export default function Rooms({ today }: { today: ISODate }) {
  const data = useVenue((s) => s.data);
  const set = useVenue((s) => s.setPrices);
  const p = data.prices;
  const taken = useMemo(() => saturdays(data, today), [data, today]);
  const room = (id: string, change: (r: Room) => Room) => set((x) => ({ ...x, rooms: x.rooms.map((r) => (r.id === id ? change(r) : r)) }));
  const rate = (r: Room, k: keyof Room["rates"], label: string) => (
    <label><span>{label}</span><span className="dollar"><input inputMode="numeric" value={r.rates[k]} onChange={(e) => room(r.id, (x) => ({ ...x, rates: { ...x.rates, [k]: whole(e.target.value, 99999) } }))} /></span></label>
  );

  return (
    <div className="rooms">
      <p className="rooms-note">New rates apply to new holds. Bookings already on the diary keep the price they agreed.</p>
      {p.rooms.map((r, i) => (
        <Card key={r.id} title={r.name} index={i} extra={<p className="soft">Up to {r.capacity} guests</p>}>
          <div className="rates">
            {rate(r, "weekday", "Mon to Thu")}{rate(r, "friSun", "Fri and Sun")}{rate(r, "saturday", "Saturday")}
          </div>
          <label className="reset"><span>Reset time between events</span>
            <select value={r.turnaround} onChange={(e) => room(r.id, (x) => ({ ...x, turnaround: Number(e.target.value) }))}>{[60, 90, 120, 180, 240].map((m) => <option key={m} value={m}>{m / 60} {m === 60 ? "hour" : "hours"}</option>)}</select>
          </label>
          <div className="room-use"><span>Next 12 Saturdays</span><b>{taken[i].booked} booked</b><Bar share={taken[i].booked / 12} tone="blue" /></div>
        </Card>
      ))}
      <Card title="Peak months" className="peak-card" index={4} extra={<p className="soft">Room hire is {Math.round((p.peakMultiplier - 1) * 100)}% more</p>}>
        <div className="month-picks">{MONTHS.map((m, i) => <button key={m} type="button" aria-pressed={p.peakMonths.includes(i)} onClick={() => set((x) => ({ ...x, peakMonths: x.peakMonths.includes(i) ? x.peakMonths.filter((n) => n !== i) : [...x.peakMonths, i] }))}>{m.slice(0, 3)}</button>)}</div>
        <input type="range" aria-label="Peak price increase in percent" min={0} max={60} step={5} value={Math.round((p.peakMultiplier - 1) * 100)} style={{ "--fill": `${((p.peakMultiplier - 1) / 0.6) * 100}%` } as React.CSSProperties} onChange={(e) => set((x) => ({ ...x, peakMultiplier: 1 + Number(e.target.value) / 100 }))} />
        <p className="soft">A peak Saturday in the {p.rooms[0].name} is {money(p.rooms[0].rates.saturday * p.peakMultiplier)}.</p>
      </Card>
      <Card title="Menu, per guest" index={5}>
        <div className="menu">
          {(Object.keys(FOOD_LABEL) as FoodId[]).filter((k) => k !== "none").map((k) => <label key={k}><span>{FOOD_LABEL[k]}</span><span className="dollar"><input inputMode="numeric" value={p.food[k]} onChange={(e) => set((x) => ({ ...x, food: { ...x.food, [k]: whole(e.target.value, 999) } }))} /></span></label>)}
          {(Object.keys(DRINKS_LABEL) as DrinksId[]).filter((k) => k !== "none").map((k) => <label key={k}><span>{DRINKS_LABEL[k]}</span><span className="dollar"><input inputMode="numeric" value={p.drinks[k]} onChange={(e) => set((x) => ({ ...x, drinks: { ...x.drinks, [k]: whole(e.target.value, 999) } }))} /></span></label>)}
        </div>
      </Card>
    </div>
  );
}
