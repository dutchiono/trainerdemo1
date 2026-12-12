import type { Metadata } from "next";
import { AthleteAccessForm } from "@/components/AthleteAccessForm";
export const metadata: Metadata = { referrer: "no-referrer", robots: { index: false, follow: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string }> }) { const query = await searchParams; return <AthleteAccessForm mode="verify" token={typeof query.token === "string" ? query.token : ""} />; }
