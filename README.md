# Venue Booking Dashboard

A booking dashboard for event venues. Client emails become enquiry cards, and you drag them onto a live diary. While you drag, every free slot shows its price and every blocked slot shows why.

![Dragging an enquiry onto the diary](docs/drag-to-hold.gif)

**Live demo:** [venue-booking-dashboard.vercel.app](https://venue-booking-dashboard.vercel.app) (client page: [/enquire](https://venue-booking-dashboard.vercel.app/enquire))

> Marlowe House and all of its clients, bookings and prices are made up. The demo saves to your own browser, so nothing you type is shared and you can reset it at any time.

## The problem

Venues with a few rooms often run on an inbox, a spreadsheet and a wall calendar. That leads to four expensive mistakes:

- Two events in one room, or two events too close together to reset the room.
- Holds that nobody chases, which block a Saturday someone else would have paid for.
- Slow replies, because someone has to check dates, room sizes and prices by hand.
- Deposits that quietly go overdue.

## What it does

- **Reads enquiries.** Paste an email and it fills in the event, guests, date, times and budget, and highlights the words each answer came from. Anything the client left out is marked, not guessed.
- **Drag to hold.** Drop a card on the diary to pencil it in. Rooms that are too small, booked, or without reset time are blocked with the reason.
- **First and second holds.** A contested date can take a second hold. You can challenge the first client to decide in 2 days, and sending a contract releases the holds behind it.
- **Live quotes.** Room hire by weekday, peak month and hours, plus food, drinks, service and tax. Agreed prices stay fixed when rates change.
- **Payments.** Deposit, second payment and balance are scheduled from the event date. Overdue ones rise to the top.
- **Overview.** Enquiry to paid funnel, value by month, busiest days, the next 12 Saturdays, and a search box that understands "Saturdays in May for 150 guests".
- **Client page.** Clients see open dates and prices and send an enquiry, which lands in the dashboard. Open both in two windows to watch it arrive.

![Overview](docs/01-overview.png)
![Enquiry with the source of each answer highlighted](docs/03-enquiry.png)
![Mobile](docs/04-mobile.png)

## How a slot is checked

```
blocked      date has passed, too many guests, a signed event overlaps,
             the gap to a signed event is shorter than the room's reset time,
             or two holds are already there
second hold  exactly one hold is in the way
free         everything else
```

Times are compared in minutes across days, so a wedding that ends at 1 am still blocks an early setup the next morning. The rules live in [`src/lib/slots.ts`](src/lib/slots.ts) and [`src/lib/actions.ts`](src/lib/actions.ts) as plain functions with tests.

## AI is optional

`/api/read-enquiry` uses a language model through Vercel AI Gateway when `AI_GATEWAY_MODEL` is set. If the model fails, times out, or quotes words that are not in the email, the built-in rules answer instead. The screen always says which one did the reading. Prices, availability and holds never go through AI.

## Stack

Next.js 16, React 19, TypeScript, Zustand, Motion, AI SDK, Zod, Vitest. The moving gradient is a small WebGL shader and the charts are plain SVG and CSS.

## Run it

Needs Node.js 22 or later.

```bash
npm install
npm run dev
npm test
```

Copy `.env.example` to `.env.local` only if you want to turn AI reading on.

## Not in this version

There are no user accounts, no shared database, and no emails or contracts are really sent. "Send contract" and "Mark paid" update the diary only.

---

Built by [DevShaarif](https://devshaarif.com). MIT licence.
