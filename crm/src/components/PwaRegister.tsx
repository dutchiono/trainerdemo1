"use client";

import { useEffect } from "react";
import { feedback } from "@/lib/tactile";

/** Registers the service worker and adds a global light tap sound/haptic to buttons and links. */
export function PwaRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator && window.location.protocol === "https:") {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    function onPointer(event: PointerEvent) {
      const target = event.target as HTMLElement | null;
      const el = target?.closest("button, a, [role='button'], summary");
      if (!el || (el as HTMLButtonElement).disabled) return;
      if (el.hasAttribute("data-no-tactile")) return;
      feedback("tap");
    }

    document.addEventListener("pointerdown", onPointer, { passive: true });
    return () => document.removeEventListener("pointerdown", onPointer);
  }, []);

  return null;
}
