"use client";

import { create } from "zustand";
import type { ISODate } from "./dates";

export type View = "overview" | "diary" | "payments" | "rooms";

export interface DragItem {
  kind: "enquiry" | "booking";
  id: string;
  title: string;
  guests: number;
  start: number;
  end: number;
}

interface UiStore {
  view: View;
  open: { kind: "enquiry" | "booking" | "paste"; id: string } | null;
  /** Date the diary should scroll to. `key` changes so the same date can be asked for twice. */
  jump: { date: ISODate; key: number } | null;
  drag: DragItem | null;
  over: { roomId: string; date: ISODate } | null;
  /** Booking that just landed, for the press animation. */
  landed: string | null;
  go: (view: View) => void;
  show: (open: UiStore["open"]) => void;
  jumpTo: (date: ISODate) => void;
}

export const useUi = create<UiStore>()((set) => ({
  view: "overview",
  open: null,
  jump: null,
  drag: null,
  over: null,
  landed: null,
  go: (view) => set({ view }),
  show: (open) => set({ open }),
  jumpTo: (date) => set((s) => ({ view: "diary", jump: { date, key: (s.jump?.key ?? 0) + 1 } })),
}));
