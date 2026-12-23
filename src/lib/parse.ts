import { addDays, makeDate, MONTHS, monthOf, weekday, WEEKDAYS, yearOf, type ISODate } from "./dates";
import type { EnquiryDetails, EventType } from "./types";

const TYPE_WORDS: [EventType, RegExp][] = [
  ["Wedding", /\b(wedding|getting married|marry|bride|groom|reception)\b/i],
  ["Charity gala", /\b(charity|gala|fundrais\w+)\b/i],
  ["Product launch", /\b(product launch|launch(?:ing)?(?: party| event)?)\b/i],
  ["Conference", /\b(conference|summit|annual meeting)\b/i],
  ["Workshop", /\b(workshop|training day|offsite)\b/i],
  ["Birthday", /\b(birthday|\d{2}th birthday|turning \d{2})\b/i],
  ["Corporate dinner", /\b(corporate|company|team|staff|client) (?:dinner|party|event)\b|\bdinner\b/i],
];

/** Usual hours for an event when the client does not give any. */
export const USUAL_HOURS: Record<EventType, [number, number]> = {
  Wedding: [16 * 60, 23 * 60],
  Conference: [9 * 60, 17 * 60],
  Birthday: [18 * 60, 23 * 60],
  "Corporate dinner": [18 * 60, 23 * 60],
  "Product launch": [17 * 60, 22 * 60],
  "Charity gala": [18 * 60, 24 * 60],
  Workshop: [9 * 60, 15 * 60],
};

const MONTH_RE = `${MONTHS.map((m) => `${m}|${m.slice(0, 3)}`).join("|")}|Sept`;
const monthIndex = (s: string) => MONTHS.findIndex((m) => m.slice(0, 3).toLowerCase() === s.slice(0, 3).toLowerCase());

function findDate(text: string, today: ISODate): { date: ISODate; quote: string } | null {
  const iso = text.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/);
  if (iso) {
    const date = makeDate(+iso[1], +iso[2] - 1, +iso[3]);
    if (date) return { date, quote: iso[0] };
  }
  // 14/05/2027 and 5/14/2027 are clear. 03/04/2027 means different days in the US and Europe, so a person decides.
  const slashed = text.match(/\b(\d{1,2})[/.](\d{1,2})[/.](20\d\d)\b/);
  if (slashed) {
    const [a, b, y] = [+slashed[1], +slashed[2], +slashed[3]];
    const date = a > 12 ? makeDate(y, b - 1, a) : b > 12 || a === b ? makeDate(y, a - 1, b) : null;
    if (date) return { date, quote: slashed[0] };
  }
  const day = "(\\d{1,2})(?:st|nd|rd|th)?";
  const year = "(?:,?\\s+(20\\d\\d))?";
  const dayFirst = text.match(new RegExp(`\\b${day}\\s+(?:of\\s+)?(${MONTH_RE})\\b${year}`, "i"));
  const monthFirst = text.match(new RegExp(`\\b(${MONTH_RE})\\s+${day}\\b${year}`, "i"));
  const hit = dayFirst
    ? { d: +dayFirst[1], m: monthIndex(dayFirst[2]), y: dayFirst[3], quote: dayFirst[0] }
    : monthFirst
      ? { d: +monthFirst[2], m: monthIndex(monthFirst[1]), y: monthFirst[3], quote: monthFirst[0] }
      : null;
  if (hit) {
    let date = makeDate(hit.y ? +hit.y : yearOf(today), hit.m, hit.d);
    // Without a year, a date that has passed means next year.
    if (date && !hit.y && date < today) date = makeDate(yearOf(today) + 1, hit.m, hit.d);
    if (date) return { date, quote: hit.quote };
  }
  // "a Saturday in March" becomes the first one that has not passed.
  const loose = text.match(new RegExp(`\\b(${WEEKDAYS.join("|")})s?\\s+in\\s+(${MONTH_RE})\\b`, "i"));
  if (loose) {
    const wd = WEEKDAYS.findIndex((w) => w.toLowerCase() === loose[1].toLowerCase());
    const m = monthIndex(loose[2]);
    const y = m < monthOf(today) ? yearOf(today) + 1 : yearOf(today);
    let date = makeDate(y, m, 1)!;
    if (date < today) date = today;
    while (weekday(date) !== wd) date = addDays(date, 1);
    return { date, quote: loose[0] };
  }
  return null;
}

function toMinutes(h: string, m: string | undefined, half: string | undefined): number {
  let hour = +h % 12;
  if (half?.toLowerCase() === "pm") hour += 12;
  if (!half && +h >= 12) hour = +h;
  return hour * 60 + (m ? +m : 0);
}

function findTimes(text: string): { start: number; end: number; quote: string } | null {
  const t = "(\\d{1,2})(?::(\\d\\d))?\\s*(am|pm)?";
  const m = text.match(new RegExp(`\\b${t}\\s*(?:to|until|till|and|[-\u2013\u2014])\\s*(?:(midnight)|(\\d{1,2})(?::(\\d\\d))?\\s*(am|pm))(?!\\w)`, "i"));
  if (!m) return null;
  const end = m[4] ? 1440 : toMinutes(m[5], m[6], m[7]);
  // "6 to 11 pm" means 6 pm.
  const half = m[3] ?? (m[4] ? "pm" : +m[1] < +m[5] && +m[1] !== 12 ? m[7] : m[7]?.toLowerCase() === "pm" ? "am" : "pm");
  const start = toMinutes(m[1], m[2], half);
  return { start, end: end <= start ? end + 1440 : end, quote: m[0] };
}

const rest = (text: string, m: RegExpMatchArray) => text.slice(m.index! + m[0].length);

/** Reads an enquiry with plain rules. Anything it cannot find stays null for a person to fill in. */
export function parseEnquiry(text: string, today: ISODate): EnquiryDetails {
  const evidence: EnquiryDetails["evidence"] = [];
  const note = (field: string, q: string) => evidence.push({ field, quote: q.trim() });

  const type = TYPE_WORDS.map(([t, re]) => ({ t, m: text.match(re) })).find((x) => x.m);
  if (type?.m) note("Event", type.m[0]);

  const g =
    text.match(/(?<![\d,.])(\d{1,2},\d{3}|\d{1,4})\s*\+?\s*(?:-\s*\d{1,4}\s*)?(?:\w+\s)?(?:guests|people|attendees|delegates|pax|of us|persons|seats)\b/i) ??
    text.match(/\b(?:guests|party of|group of|for)(?:\s*(?:count)?\s*(?:is|of|:)?\s*(?:about|around)?)\s*(\d{1,2},\d{3}|\d{1,4})\b(?!\s*(?:am\b|pm\b|:|\/|\.\d|-|st\b|nd\b|rd\b|th\b|of\b|hours?|days?|nights?|weeks?|months?|years?|k\b))/i);
  const count = g ? +g[1].replace(",", "") : null;
  // "for 14 May" is a date and "for 2027" is a year.
  const isGuests = count !== null && !(g![0].match(/^for/i) && (/^\s*[A-Za-z]+/.test(rest(text, g!)) && new RegExp(`^\\s*(?:${MONTH_RE})\\b`, "i").test(rest(text, g!)) || (count >= 2020 && count < 2100)));
  if (isGuests) note("Guests", g![0]);

  const date = findDate(text, today);
  if (date) note("Date", date.quote);

  const times = findTimes(text);
  if (times) note("Time", times.quote);

  const b = text.match(/[$]\s?(\d[\d,]*(?:\.\d+)?)\s?(k)?\b/i) ?? text.match(/\bbudget (?:is |of |around |about |up to )*(\d[\d,]*(?:\.\d+)?)\s?(k)?\b/i);
  if (b) note("Budget", b[0]);

  const email = text.match(/[\w.+-]+@[\w-]+\.[\w.-]*\w/);
  if (email) note("Email", email[0]);

  const signed =
    text.match(/(?:[Tt]hanks|[Tt]hank you|[Rr]egards|[Bb]est|[Cc]heers|[Ss]incerely|[Ww]armly)[,!.]?\s*\n+\s*([A-Z][\w'’-]+(?:[ \t]+(?:&[ \t]+|and[ \t]+)?[A-Z][\w'’-]+){0,3})/) ??
    text.match(/\b(?:[Mm]y name is|I am|I'm|[Tt]his is)\s+([A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)?)/);
  if (signed) note("Name", signed[1]);

  return {
    client: signed?.[1].trim() ?? null,
    email: email?.[0] ?? null,
    type: type?.t ?? null,
    guests: isGuests ? count : null,
    date: date?.date ?? null,
    start: times?.start ?? null,
    end: times?.end ?? null,
    budget: b ? Math.round(+b[1].replace(/,/g, "") * (b[2] ? 1000 : 1)) : null,
    evidence,
  };
}

/** Splits text so the words that were used as evidence can be highlighted. */
export function highlight(text: string, evidence: EnquiryDetails["evidence"]): { text: string; field?: string }[] {
  const marks = evidence
    .map((e) => ({ field: e.field, at: text.indexOf(e.quote), len: e.quote.length }))
    .filter((m) => m.at >= 0 && m.len > 0)
    .sort((a, b) => a.at - b.at);
  const out: { text: string; field?: string }[] = [];
  let pos = 0;
  for (const m of marks) {
    if (m.at < pos) continue;
    if (m.at > pos) out.push({ text: text.slice(pos, m.at) });
    out.push({ text: text.slice(m.at, m.at + m.len), field: m.field });
    pos = m.at + m.len;
  }
  if (pos < text.length) out.push({ text: text.slice(pos) });
  return out;
}

export interface DateSearch {
  guests: number;
  weekdays: number[];
  /** First and last date to look at. */
  from: ISODate;
  to: ISODate;
}

/** "Free Saturdays in March for 150 guests" */
export function parseDateSearch(text: string, today: ISODate): DateSearch {
  const year = text.match(/\b(20[2-9]\d)\b/);
  const g = text.replace(/\b20[2-9]\d\b/g, "").match(/\b(\d{1,4})\b(?!\s*(?:st|nd|rd|th|am|pm|days|weeks|months)\b)(?!\d)/i);
  const days = WEEKDAYS.flatMap((w, i) => (new RegExp(`\\b${w.slice(0, 3)}(?:${w.slice(3)})?s?\\b`, "i").test(text) ? [i] : []));
  if (/\bweekends?\b/i.test(text)) days.push(6, 0);
  if (/\bweekdays?\b/i.test(text)) days.push(1, 2, 3, 4);
  // "may" is also a verb, so months need "in" before them or a full name.
  const m = text.match(new RegExp(`\\b(?:in|during|for|this|next)\\s+(${MONTH_RE})\\b`, "i")) ?? text.match(new RegExp(`\\b(${MONTHS.filter((x) => x !== "May" && x !== "March").join("|")})\\b`, "i"));
  let from = today;
  let to = addDays(today, 120);
  if (m) {
    const month = monthIndex(m[1]);
    const y = year ? +year[1] : month < monthOf(today) ? yearOf(today) + 1 : yearOf(today);
    const first = makeDate(y, month, 1)!;
    from = first < today ? today : first;
    to = addDays(makeDate(month === 11 ? y + 1 : y, (month + 1) % 12, 1)!, -1);
  }
  return { guests: g ? +g[1] : 0, weekdays: [...new Set(days)], from, to };
}
