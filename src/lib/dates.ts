/** Calendar dates are plain "YYYY-MM-DD" strings, so a booking never shifts with the viewer's time zone. */
export type ISODate = string;

const DAY_MS = 86_400_000;
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export const dayNumber = (d: ISODate) => Math.round(Date.parse(`${d}T00:00:00Z`) / DAY_MS);
export const fromDayNumber = (n: number): ISODate => new Date(n * DAY_MS).toISOString().slice(0, 10);
export const addDays = (d: ISODate, n: number) => fromDayNumber(dayNumber(d) + n);
export const daysBetween = (from: ISODate, to: ISODate) => dayNumber(to) - dayNumber(from);
export const weekday = (d: ISODate) => new Date(`${d}T00:00:00Z`).getUTCDay();
export const monthOf = (d: ISODate) => Number(d.slice(5, 7)) - 1;
export const yearOf = (d: ISODate) => Number(d.slice(0, 4));
export const dayOf = (d: ISODate) => Number(d.slice(8, 10));
export const monthKey = (d: ISODate) => d.slice(0, 7);

/** Builds a date only when it exists: makeDate(2027, 1, 30) is null because there is no 30 February. */
export function makeDate(year: number, month: number, day: number): ISODate | null {
  const d = new Date(Date.UTC(year, month, day));
  return d.getUTCMonth() === month && d.getUTCDate() === day ? d.toISOString().slice(0, 10) : null;
}

export function addMonths(key: string, n: number): string {
  const total = Number(key.slice(0, 4)) * 12 + Number(key.slice(5, 7)) - 1 + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

export function localToday(): ISODate {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/** "Sat 16 Jan" */
export const shortDate = (d: ISODate) => `${WEEKDAYS[weekday(d)].slice(0, 3)} ${dayOf(d)} ${MONTHS[monthOf(d)].slice(0, 3)}`;
/** "Saturday 16 January 2027" */
export const longDate = (d: ISODate) => `${WEEKDAYS[weekday(d)]} ${dayOf(d)} ${MONTHS[monthOf(d)]} ${yearOf(d)}`;

export function relativeDays(from: ISODate, to: ISODate): string {
  const n = daysBetween(from, to);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

/** Minutes after midnight as "6 pm" or "11:30 pm". Values past 1440 are the next morning. */
export function clock(min: number): string {
  const m = ((min % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return `${h % 12 || 12}${mm ? `:${String(mm).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
}

export const money = (n: number) => `${n < 0 ? "-" : ""}$${Math.abs(Math.round(n)).toLocaleString("en-US")}`;
