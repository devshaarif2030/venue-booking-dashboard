import type { Metadata, Viewport } from "next";
import "@fontsource-variable/geist";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://venue-booking-dashboard.vercel.app"),
  title: "Venue Booking Dashboard",
  description: "Booking dashboard for event venues: drag enquiries onto a live diary, catch double bookings, track holds and deposits.",
  authors: [{ name: "DevShaarif", url: "https://devshaarif.com" }],
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f1f1f1" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
