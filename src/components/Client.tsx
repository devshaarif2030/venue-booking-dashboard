"use client";

import dynamic from "next/dynamic";

// Both screens depend on the visitor's own date and saved demo, so they only render in the browser.
const Waiting = () => <div className="waiting" role="status"><span className="sr-only">Loading</span><i /><i /><i /></div>;
export const DashboardClient = dynamic(() => import("./Dashboard"), { ssr: false, loading: Waiting });
export const EnquireClient = dynamic(() => import("./Enquire"), { ssr: false, loading: Waiting });
