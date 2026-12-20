"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const guides = {
  coach: [
    { title: "Build a workout template", text: "Start with a reusable program. Set the training days, exercises and progression before assigning it.", href: "/programs", label: "Workout templates" },
    { title: "Assign and personalize", text: "Pick an athlete, choose their starting date and tailor their assigned plan without rewriting the original template.", href: "/client-editor", label: "Client programs" },
    { title: "Schedule an appointment", text: "Open the schedule to put a session on the calendar and link it to an athlete.", href: "/calendar", label: "Schedule" },
  ],
  athlete: [
    { title: "Start with Today", text: "See what your coach assigned, what to do today and any upcoming appointments.", href: "/dashboard", label: "Today" },
    { title: "Find your training", text: "Open Coaching to see the full plan and log your work as you complete it.", href: "/coaching", label: "Coaching" },
    { title: "Send your weekly check-in", text: "Tell your coach how the week went so they can adjust your plan.", href: "/check-ins", label: "Check-in" },
  ],
} as const;

export function WorkspaceGuide({ mode, accountId, autoStart = true, inline = false }: { mode: keyof typeof guides; accountId: string; autoStart?: boolean; inline?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const firstRunAttempted = useRef(false);
  const returnFocus = useRef(false);
  const [index, setIndex] = useState(0);
  const pathname = usePathname();
  const steps = guides[mode];
  const step = steps[index];
  const seenKey = `trainer-workspace-guide-v2:${accountId}:${mode}`;

  useEffect(() => {
    const el = dialog.current;
    if (!autoStart || pathname !== "/dashboard" || firstRunAttempted.current || !el || el.open) return;
    firstRunAttempted.current = true;
    try {
      if (!window.localStorage.getItem(seenKey)) { returnFocus.current = true; el.showModal(); }
    } catch {
      // Help remains available when a browser blocks storage.
      returnFocus.current = true;
      el.showModal();
    }
  }, [autoStart, pathname, seenKey]);

  function start() {
    setIndex(0);
    returnFocus.current = true;
    if (!dialog.current?.open) dialog.current?.showModal();
  }

  function rememberAndRestore() {
    if (autoStart) {
      try { window.localStorage.setItem(seenKey, "yes"); } catch { /* Storage is optional. */ }
    }
    if (returnFocus.current) trigger.current?.focus();
    returnFocus.current = false;
  }

  return (
    <>
      <button
        type="button"
        ref={trigger}
        aria-label={inline ? `Help: restart ${mode} guide` : `Restart ${mode} guide`}
        aria-haspopup="dialog"
        title={`Restart ${mode} guide`}
        onClick={start}
        className={inline
          ? "inline-flex min-h-11 items-center justify-center rounded-full border border-field-muted bg-field-mist px-4 text-sm font-bold text-field-forest"
          : `fixed right-4 z-40 grid size-12 place-items-center rounded-full border border-white/40 bg-field-forest text-xl font-black text-field-mist shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-field-forest ${mode === "athlete" ? "bottom-[calc(6rem+env(safe-area-inset-bottom))]" : "bottom-[calc(1rem+env(safe-area-inset-bottom))]"}`}
      >
        {inline ? "Help" : "?"}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="workspace-guide-title"
        aria-describedby="workspace-guide-description"
        onClose={rememberAndRestore}
        className="fixed inset-0 m-auto max-h-[85svh] w-[calc(100%_-_2rem)] max-w-md overflow-auto rounded-2xl border border-field-line bg-white p-5 text-field-forest shadow-xl backdrop:bg-black/65 sm:p-7"
      >
        <div aria-live="polite">
          <p className="text-xs font-bold uppercase tracking-widest text-field-forest">
            {mode === "athlete" ? "Athlete" : "Coach"} guide · {index + 1} of {steps.length}
          </p>
          <h2 id="workspace-guide-title" className="mt-2 text-2xl font-black">{step.title}</h2>
          <p id="workspace-guide-description" className="mt-2 text-sm leading-relaxed">{step.text}</p>
        </div>
        <Link href={step.href} onClick={() => dialog.current?.close()} className="mt-3 inline-block font-bold text-field-forest underline underline-offset-4">{step.label}</Link>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button type="button" className="rounded-full border border-field-line px-4 py-2 text-sm font-bold" onClick={() => dialog.current?.close()}>Skip guide</button>
          {index > 0 && <button type="button" className="rounded-full border border-field-line px-4 py-2 text-sm font-bold" onClick={() => setIndex(index - 1)}>Back</button>}
          <button
            type="button"
            className="ml-auto rounded-full bg-field-forest px-4 py-2 text-sm font-bold text-white"
            onClick={() => index + 1 === steps.length ? dialog.current?.close() : setIndex(index + 1)}
          >
            {index + 1 === steps.length ? "Done" : "Next"}
          </button>
        </div>
      </dialog>
    </>
  );
}
