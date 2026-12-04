"use client";

/**
 * Tactile feedback: synthesized Web Audio clicks + Vibration API haptics.
 * No audio files, no network, no latency. Preference is stored per device.
 */

const STORAGE_KEY = "jmdelo-tactile";

type Kind = "tap" | "select" | "set" | "done" | "warn" | "timer";

let ctx: AudioContext | null = null;

export function tactileEnabled(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(STORAGE_KEY) !== "off";
}

export function setTactileEnabled(on: boolean) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, on ? "on" : "off");
}

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx ??= new Ctor();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function blip(freq: number, duration: number, gain: number, type: OscillatorType = "sine", delay = 0) {
  const c = audio();
  if (!c) return;
  const t = c.currentTime + delay;
  const osc = c.createOscillator();
  const amp = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.6), t + duration);
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(gain, t + 0.004);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(amp).connect(c.destination);
  osc.start(t);
  osc.stop(t + duration + 0.02);
}

const haptics: Record<Kind, number | number[]> = {
  tap: 8,
  select: 10,
  set: 18,
  done: [14, 40, 22],
  warn: [30, 50, 30],
  timer: [20, 60, 20, 60, 40],
};

export function feedback(kind: Kind = "tap") {
  if (!tactileEnabled()) return;

  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(haptics[kind]);
    } catch {
      // haptics unsupported; ignore
    }
  }

  switch (kind) {
    case "tap":
      blip(1900, 0.03, 0.05, "triangle");
      break;
    case "select":
      blip(1500, 0.04, 0.06, "triangle");
      break;
    case "set":
      blip(620, 0.07, 0.09, "sine");
      blip(930, 0.09, 0.06, "sine", 0.04);
      break;
    case "done":
      blip(523, 0.14, 0.08, "sine");
      blip(659, 0.14, 0.07, "sine", 0.09);
      blip(784, 0.24, 0.07, "sine", 0.18);
      break;
    case "warn":
      blip(300, 0.12, 0.08, "square");
      break;
    case "timer":
      blip(880, 0.12, 0.08, "sine");
      blip(880, 0.12, 0.08, "sine", 0.18);
      blip(1175, 0.22, 0.08, "sine", 0.36);
      break;
  }
}
