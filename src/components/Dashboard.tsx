"use client";

import { AnimatePresence, motion, MotionConfig, useSpring, useTransform, useVelocity } from "motion/react";
import { ArrowUpRight, Plus, RotateCcw, Undo2 } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect } from "react";
import { clock, longDate } from "@/lib/dates";
import { syncTabs, useVenue } from "@/lib/store";
import { useUi, type View } from "@/lib/ui-store";
import Logo from "./Logo";
import Overview from "./Overview";
import { dragX, dragY } from "./useDrag";
import { spring, useToday } from "./ui";

// The first screen loads alone. The others follow while the page is idle, so they are ready before a click.
const load = { diary: () => import("./Diary"), payments: () => import("./Payments"), rooms: () => import("./Rooms"), panel: () => import("./Panel") };
const Diary = dynamic(load.diary, { ssr: false });
const Payments = dynamic(load.payments, { ssr: false });
const Rooms = dynamic(load.rooms, { ssr: false });
const Panel = dynamic(load.panel, { ssr: false });

const VIEWS: { id: View; label: string; title: string }[] = [
  { id: "overview", label: "Overview", title: "Overview" },
  { id: "diary", label: "Diary", title: "Diary" },
  { id: "payments", label: "Payments", title: "Payments" },
  { id: "rooms", label: "Rooms and rates", title: "Rooms and rates" },
];

export default function Dashboard() {
  const view = useUi((s) => s.view);
  const go = useUi((s) => s.go);
  const waiting = useVenue((s) => s.data.enquiries.length);
  const reset = useVenue((s) => s.reset);
  const today = useToday();

  useEffect(syncTabs, []);
  useEffect(() => {
    const t = window.setTimeout(() => Object.values(load).forEach((get) => void get()), 1500);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [view]);

  return (
    <MotionConfig reducedMotion="user">
      <div className="shell">
        <header className="top">
          <Logo />
          <nav aria-label="Main">
            {VIEWS.map((v) => (
              <button key={v.id} type="button" aria-current={view === v.id ? "page" : undefined} onClick={() => go(v.id)}>
                {view === v.id && <motion.span layoutId="nav" className="nav-on" transition={spring} />}
                <span>{v.label}</span>
                {v.id === "diary" && waiting > 0 && <i aria-label={`${waiting} enquiries waiting`}>{waiting}</i>}
              </button>
            ))}
          </nav>
          <a className="pill client-link" href="/enquire" target="_blank" rel="noopener">Client page <ArrowUpRight size={15} aria-hidden /></a>
        </header>

        <main>
        <div className="title-row">
          <div>
            <AnimatePresence mode="wait" initial={false}>
              <motion.h1 key={view} initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -14 }} transition={{ duration: 0.18 }}>{VIEWS.find((v) => v.id === view)!.title}</motion.h1>
            </AnimatePresence>
            <p className="soft">{longDate(today)}. Demo venue with made-up clients.</p>
          </div>
          <div className="title-tools">
            <button type="button" className="pill" onClick={reset}><RotateCcw size={15} aria-hidden /> Reset demo</button>
            <button type="button" className="main" onClick={() => useUi.getState().show({ kind: "paste", id: "" })}><Plus size={16} aria-hidden /> New enquiry</button>
          </div>
        </div>

        <div key={view}>
          {view === "overview" && <Overview today={today} />}
          {view === "diary" && <Diary today={today} />}
          {view === "payments" && <Payments today={today} />}
          {view === "rooms" && <Rooms today={today} />}
        </div>
        </main>
      </div>
      <Panel today={today} />
      <DragCard />
      <Toast />
    </MotionConfig>
  );
}

/** The card under the pointer. It lags a little and swings with speed, as if held by one corner. */
function DragCard() {
  const drag = useUi((s) => s.drag);
  return <AnimatePresence>{drag && <Floating key={drag.id} title={drag.title} detail={`${drag.guests} guests, ${clock(drag.start)} to ${clock(drag.end)}`} />}</AnimatePresence>;
}

function Floating({ title, detail }: { title: string; detail: string }) {
  const x = useSpring(dragX, { stiffness: 900, damping: 50 });
  const y = useSpring(dragY, { stiffness: 900, damping: 50 });
  const speed = useSpring(useVelocity(x), { stiffness: 260, damping: 24 });
  const rotate = useTransform(speed, [-1600, 0, 1600], [-16, -2, 14], { clamp: true });
  return (
    <motion.div className="floating" style={{ x, y, rotate }} initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1.04, opacity: 1 }} exit={{ scale: 0.7, opacity: 0, transition: { duration: 0.12 } }} aria-hidden>
      <b>{title}</b><span>{detail}</span>
    </motion.div>
  );
}

function Toast() {
  const toast = useVenue((s) => s.toast);
  const { dismiss, undo } = useVenue.getState();
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(dismiss, toast.undo ? 7000 : 5000);
    return () => window.clearTimeout(t);
  }, [toast, dismiss]);
  return (
    <div className="toast-wrap" role="status">
      <AnimatePresence mode="wait">
        {toast && (
          <motion.div key={toast.key} className={`toast ${toast.bad ? "bad" : ""}`} initial={{ y: 60, opacity: 0, scale: 0.9 }} animate={toast.bad ? { y: 0, opacity: 1, scale: 1, x: [0, -9, 8, -5, 3, 0] } : { y: 0, opacity: 1, scale: 1 }} exit={{ y: 30, opacity: 0, transition: { duration: 0.15 } }} transition={{ ...spring, x: { duration: 0.4 } }}>
            <span>{toast.text}</span>
            {toast.undo && <button type="button" onClick={undo}><Undo2 size={15} aria-hidden /> Undo</button>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
