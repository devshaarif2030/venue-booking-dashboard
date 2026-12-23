"use client";

import { AnimatePresence, motion } from "motion/react";
import { GripVertical, Mail, MailPlus, Globe } from "lucide-react";
import { enquiryHours } from "@/lib/actions";
import { money, relativeDays, shortDate, type ISODate } from "@/lib/dates";
import { useVenue } from "@/lib/store";
import { useUi } from "@/lib/ui-store";
import { useDrag } from "./useDrag";
import { spring } from "./ui";

export default function Inbox({ today }: { today: ISODate }) {
  const enquiries = useVenue((s) => s.data.enquiries);
  const show = useUi((s) => s.show);
  const dragging = useUi((s) => s.drag?.id);
  const start = useDrag(today);

  return (
    <section className="inbox" aria-label="Enquiries">
      <header>
        <h2>Enquiries <span>{enquiries.length}</span></h2>
        <button type="button" className="pill" onClick={() => show({ kind: "paste", id: "" })}><MailPlus size={16} aria-hidden /> Paste an email</button>
      </header>
      <p className="inbox-help">Drag a card onto the diary to place a hold.</p>
      <ul>
        <AnimatePresence initial={false} mode="popLayout">
          {enquiries.map((e) => {
            const [from, to] = enquiryHours(e.read);
            const r = e.read;
            return (
              <motion.li key={e.id} layout initial={{ opacity: 0, x: -40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, scale: 0.8 }} transition={spring}>
                <button
                  type="button"
                  className={`enquiry ${dragging === e.id ? "lifted" : ""}`}
                  onPointerDown={(ev) => start(ev, { kind: "enquiry", id: e.id, title: r.client ?? "New enquiry", guests: r.guests ?? 0, start: from, end: to }, r.guests ? undefined : "Open this enquiry and add the guest count first.")}
                  onContextMenu={(ev) => ev.preventDefault()}
                  onClick={() => show({ kind: "enquiry", id: e.id })}
                >
                  <GripVertical className="grip" size={16} aria-hidden />
                  <span className="enquiry-top"><b>{r.client ?? "Name not given"}</b><span>{e.source === "email" ? <Mail size={13} aria-label="Email" /> : <Globe size={13} aria-label="Website" />} {relativeDays(today, e.received)}</span></span>
                  <span className="enquiry-type">{r.type ?? "Event type not given"}</span>
                  <span className="facts">
                    <span className={r.guests ? "" : "missing"}>{r.guests ? `${r.guests} guests` : "Guests?"}</span>
                    <span className={r.date ? "" : "missing"}>{r.date ? shortDate(r.date) : "Date?"}</span>
                    {r.budget && <span>{money(r.budget)}</span>}
                  </span>
                </button>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
      {!enquiries.length && <p className="empty">The inbox is clear. Paste an email, or send one from the client page.</p>}
    </section>
  );
}
