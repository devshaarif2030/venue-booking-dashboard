import type { ISODate } from "./dates";

export const EVENT_TYPES = ["Wedding", "Conference", "Birthday", "Corporate dinner", "Product launch", "Charity gala", "Workshop"] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export interface Room {
  id: string;
  name: string;
  /** Most guests the room can take. */
  capacity: number;
  /** Hours needed to clear and reset between two events, in minutes. */
  turnaround: number;
  /** Room hire for up to 6 hours. */
  rates: { weekday: number; friSun: number; saturday: number };
}

export interface PriceBook {
  rooms: Room[];
  food: Record<FoodId, number>;
  drinks: Record<DrinksId, number>;
  /** Hire multiplier in peak months. */
  peakMultiplier: number;
  /** 0 = January. */
  peakMonths: number[];
  /** Added per hour beyond the first 6, as a share of the room hire. */
  extraHourShare: number;
  serviceRate: number;
  taxRate: number;
}

export type FoodId = "none" | "buffet" | "plated" | "canapes";
export type DrinksId = "none" | "soft" | "wine" | "open";

/** hold: pencilled in. contract: sent, waiting for signature and deposit. confirmed: deposit paid. */
export type Status = "hold" | "contract" | "confirmed" | "released";

export interface Payment {
  date: ISODate;
  amount: number;
}

export interface Slot {
  roomId: string;
  date: ISODate;
  /** Minutes after midnight. `end` goes past 1440 when the event runs into the next morning. */
  start: number;
  end: number;
}

export interface Booking extends Slot {
  id: string;
  client: string;
  email: string;
  type: EventType;
  guests: number;
  status: Status;
  /** Order in which holds were placed. The lowest number on a contested slot is the first hold. */
  placed: number;
  holdUntil: ISODate | null;
  contractSent: ISODate | null;
  food: FoodId;
  drinks: DrinksId;
  /** Prices agreed when the booking was placed, so later rate changes do not touch it. */
  agreed: { hire: number; foodPrice: number; drinksPrice: number };
  /** Amounts promised when the contract went out. Later price changes only move the balance. */
  terms?: { deposit: number; second: number };
  /** Last time the date or price changed after the contract, so new amounts get time to be paid. */
  changedOn?: ISODate;
  payments: Payment[];
  notes: string;
  log: { date: ISODate; text: string }[];
}

export interface Enquiry {
  id: string;
  received: ISODate;
  text: string;
  source: "email" | "website";
  read: EnquiryDetails;
}

/** What was found in an enquiry. Null means the client did not say. */
export interface EnquiryDetails {
  client: string | null;
  email: string | null;
  type: EventType | null;
  guests: number | null;
  date: ISODate | null;
  start: number | null;
  end: number | null;
  budget: number | null;
  /** Words in the original text that each answer came from. */
  evidence: { field: string; quote: string }[];
}
