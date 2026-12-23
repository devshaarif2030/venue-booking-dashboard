import type { Metadata } from "next";
import { EnquireClient } from "@/components/Client";

export const metadata: Metadata = {
  title: "Find your date at Marlowe House",
  description: "Pick a day, see the room price and send an enquiry. Demo client page of the Venue Booking Dashboard.",
};

export default function Page() {
  return <EnquireClient />;
}
