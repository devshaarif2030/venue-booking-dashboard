"use client";

import { useCallback, type PointerEvent as ReactPointerEvent } from "react";
import { motionValue } from "motion/react";
import { moveBooking, placeEnquiry } from "@/lib/actions";
import type { ISODate } from "@/lib/dates";
import { useVenue } from "@/lib/store";
import { useUi, type DragItem } from "@/lib/ui-store";

/** Pointer position, kept outside React so the card follows without re-rendering the diary. */
export const dragX = motionValue(0);
export const dragY = motionValue(0);

const THRESHOLD = 6;
const LONG_PRESS = 260;
/** The top zone is taller because the room names stay pinned there. */
const EDGE_TOP = 62;
const EDGE_BOTTOM = 44;

/** Mouse drags start on movement. Touch drags start on a long press, so the page can still be scrolled. */
export function useDrag(today: ISODate) {
  return useCallback((e: ReactPointerEvent, item: DragItem, blocked?: string) => {
    if (e.button !== 0) return;
    const touch = e.pointerType !== "mouse";
    const from = { x: e.clientX, y: e.clientY };
    let active = false;
    let scroll = 0;
    let point = from;

    const begin = () => {
      if (blocked) {
        useVenue.getState().say(blocked, true);
        finish();
        return;
      }
      active = true;
      dragX.jump(point.x);
      dragY.jump(point.y);
      useUi.setState({ drag: item, over: null });
      document.body.classList.add("dragging");
      if (touch) navigator.vibrate?.(12);
      scroll = requestAnimationFrame(autoScroll);
    };
    const timer = touch ? window.setTimeout(begin, LONG_PRESS) : 0;

    const locate = () => {
      const cell = document.elementFromPoint(point.x, point.y)?.closest<HTMLElement>("[data-cell]");
      const next = cell ? { roomId: cell.dataset.room!, date: cell.dataset.date! } : null;
      const now = useUi.getState().over;
      if (next?.roomId !== now?.roomId || next?.date !== now?.date) useUi.setState({ over: next });
    };
    /** Near the top or bottom edge the diary scrolls by itself. */
    const autoScroll = () => {
      const box = document.querySelector<HTMLElement>("[data-diary]");
      if (box) {
        const r = box.getBoundingClientRect();
        if (point.x > r.left && point.x < r.right && point.y > r.top) {
          const up = r.top + EDGE_TOP - point.y;
          const down = point.y - (Math.min(r.bottom, window.innerHeight) - EDGE_BOTTOM);
          const speed = up > 0 ? -up : down > 0 ? down : 0;
          if (speed) { box.scrollTop += Math.max(-18, Math.min(18, speed * 0.28)); locate(); }
        }
      }
      scroll = requestAnimationFrame(autoScroll);
    };

    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      point = { x: ev.clientX, y: ev.clientY };
      if (!active) {
        const far = Math.hypot(point.x - from.x, point.y - from.y) > THRESHOLD;
        if (far && touch) finish();
        else if (far) begin();
        return;
      }
      dragX.set(point.x);
      dragY.set(point.y);
      locate();
    };
    const hold = (ev: TouchEvent) => { if (active) ev.preventDefault(); };
    const cancel = (ev?: Event) => { if (!(ev instanceof KeyboardEvent) || ev.key === "Escape") finish(); };
    const drop = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      const { over } = useUi.getState();
      if (active) {
        // The click that follows a drag must not open the details panel.
        const swallow = (c: MouseEvent) => { c.stopPropagation(); c.preventDefault(); };
        window.addEventListener("click", swallow, { capture: true });
        window.setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 60);
      }
      const dropped = active && over;
      finish();
      if (!dropped) return;
      const slot = { ...over, start: item.start, end: item.end };
      const result = useVenue.getState().run((d) => (item.kind === "enquiry" ? placeEnquiry(d, item.id, slot, today) : moveBooking(d, item.id, slot, today)));
      if (result.ok && result.id) useUi.setState({ landed: result.id });
    };
    function finish() {
      window.clearTimeout(timer);
      cancelAnimationFrame(scroll);
      active = false;
      document.body.classList.remove("dragging");
      useUi.setState({ drag: null, over: null });
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", cancel);
      window.removeEventListener("touchmove", hold);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", cancel);
    window.addEventListener("touchmove", hold, { passive: false });
  }, [today]);
}
