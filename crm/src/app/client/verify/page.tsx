import type { Metadata } from "next";
import { AthleteAccessForm } from "@/components/AthleteAccessForm";
export const metadata: Metadata = { referrer: "no-referrer", robots: { index: false, follow: false } };
export default function Page() { return <AthleteAccessForm mode="verify" />; }
