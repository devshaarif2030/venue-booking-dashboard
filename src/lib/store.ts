"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Data, Outcome } from "./actions";
import { localToday, type ISODate } from "./dates";
import { demoData } from "./seed";

export const STORE_KEY = "venue-booking-demo";

interface Toast {
  key: number;
  text: string;
  bad?: boolean;
  undo?: Data;
}

interface VenueStore {
  data: Data;
  /** The day the demo data was built for. */
  seededOn: ISODate;
  toast: Toast | null;
  /** Runs an action, saves its result and tells the person what happened. */
  run: (action: (d: Data) => Outcome, quiet?: boolean) => Outcome;
  setPrices: (change: (p: Data["prices"]) => Data["prices"]) => void;
  undo: () => void;
  say: (text: string, bad?: boolean) => void;
  dismiss: () => void;
  reset: () => void;
}

let toastKey = 0;
const withoutUndo = (t: Toast | null) => (t?.undo ? { ...t, undo: undefined } : t);

export const useVenue = create<VenueStore>()(
  persist(
    (set, get) => ({
      data: demoData(localToday()),
      seededOn: localToday(),
      toast: null,
      run: (action, quiet) => {
        const before = get().data;
        const result = action(before);
        if (result.ok) {
          // Undo puts back everything as it was, so it is only offered until the next change.
          set((s) => ({ data: result.data, toast: quiet ? withoutUndo(s.toast) : { key: ++toastKey, text: result.message, undo: before } }));
        } else {
          set({ toast: { key: ++toastKey, text: result.message, bad: true } });
        }
        return result;
      },
      setPrices: (change) => set((s) => ({ data: { ...s.data, prices: change(s.data.prices) }, toast: withoutUndo(s.toast) })),
      undo: () => {
        const undo = get().toast?.undo;
        if (undo) set({ data: undo, toast: null });
      },
      say: (text, bad) => set({ toast: { key: ++toastKey, text, bad } }),
      dismiss: () => set({ toast: null }),
      reset: () => set((s) => ({ data: demoData(localToday()), seededOn: localToday(), toast: { key: ++toastKey, text: "Demo data restored.", undo: s.data } })),
    }),
    {
      name: STORE_KEY,
      // Raising the version gives every visitor a fresh demo once.
      version: 2,
      migrate: () => undefined,
      partialize: (s) => ({ data: s.data, seededOn: s.seededOn }),
      // A demo saved weeks ago would open on a stale calendar, so it starts fresh after 14 days.
      merge: (saved, current) => {
        const s = saved as Partial<VenueStore> | undefined;
        if (!s?.data || !s.seededOn) return current;
        const age = (Date.parse(localToday()) - Date.parse(s.seededOn)) / 86_400_000;
        return age > 14 ? current : { ...current, data: s.data, seededOn: s.seededOn, toast: withoutUndo(current.toast) };
      },
    },
  ),
);

/** Keeps the dashboard and the client page in step when both are open in the same browser. */
export function syncTabs() {
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORE_KEY) void useVenue.persist.rehydrate();
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}
