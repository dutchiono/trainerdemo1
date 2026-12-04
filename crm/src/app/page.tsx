"use client";

import { useEffect } from "react";

export default function Home() {
  useEffect(() => {
    const target = decodeURIComponent(window.location.hash).toLowerCase().includes("project costs")
      ? "/project-costs"
      : "/dashboard";
    window.location.replace(target);
  }, []);
  return (
    <main className="grid min-h-screen place-items-center bg-[#2A2926] text-[#EEF0EA]">
      Loading…
    </main>
  );
}
