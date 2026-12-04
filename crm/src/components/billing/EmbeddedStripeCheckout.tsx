"use client";

import { useEffect, useRef, useState } from "react";
import { loadStripe, type StripeEmbeddedCheckout } from "@stripe/stripe-js";

type Props = {
  checkoutEndpoint: string;
  statusEndpoint: string;
  ctaLabel: string;
  stripeConfigured: boolean;
  publishableKey: string | null;
  sessionId?: string | null;
  paymentState?: string | null;
  modeLabel?: string;
};

export function EmbeddedStripeCheckout({
  checkoutEndpoint,
  statusEndpoint,
  ctaLabel,
  stripeConfigured,
  publishableKey,
  sessionId,
  paymentState,
  modeLabel,
}: Props) {
  const [stage, setStage] = useState<"idle" | "loading" | "embedded" | "confirming" | "confirmed" | "cancelled">(
    () => {
      if (sessionId) return "confirming";
      if (paymentState === "cancelled") return "cancelled";
      if (paymentState === "success") return "confirming";
      return "idle";
    },
  );
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const mountRef = useRef<HTMLDivElement | null>(null);
  const checkoutInstanceRef = useRef<StripeEmbeddedCheckout | null>(null);

  // Poll status endpoint when returning from Stripe checkout
  useEffect(() => {
    if (stage !== "confirming") return;
    let active = true;
    let attempts = 0;

    async function checkStatus() {
      attempts += 1;
      try {
        const url = sessionId
          ? `${statusEndpoint}?session_id=${encodeURIComponent(sessionId)}`
          : statusEndpoint;
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) throw new Error("Could not check payment status");
        const data = await res.json();

        const isDone =
          data.status === "PAID" ||
          data.status === "ACTIVE" ||
          data.stripePaymentStatus === "paid" ||
          data.stripeSessionStatus === "complete";

        if (isDone && active) {
          setStage("confirmed");
          setStatusMessage(
            data.status === "PAID" || data.status === "ACTIVE"
              ? "Payment confirmed and recorded on your account."
              : "Payment received by Stripe — your account is updating now.",
          );
          return;
        }

        if (attempts < 6 && active) {
          setTimeout(() => void checkStatus(), 1500);
        } else if (active) {
          setStage("confirmed");
          setStatusMessage(
            "Payment submitted — your receipt and updated status will appear shortly.",
          );
        }
      } catch {
        if (active) {
          setStage("confirmed");
          setStatusMessage("Payment submitted — please check back in a moment for confirmation.");
        }
      }
    }

    void checkStatus();
    return () => {
      active = false;
    };
  }, [stage, sessionId, statusEndpoint]);

  // Clean up embedded checkout on unmount
  useEffect(() => {
    return () => {
      if (checkoutInstanceRef.current) {
        checkoutInstanceRef.current.destroy();
        checkoutInstanceRef.current = null;
      }
    };
  }, []);

  async function startCheckout() {
    setError("");
    setStage("loading");

    try {
      const canEmbed = Boolean(publishableKey);
      const res = await fetch(checkoutEndpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ uiMode: canEmbed ? "embedded" : "hosted" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to start secure checkout");
        setStage("idle");
        return;
      }

      if (data.uiMode === "embedded" && data.clientSecret && publishableKey) {
        setStage("embedded");
        const stripe = await loadStripe(publishableKey);
        if (!stripe) {
          setError("Could not load Stripe.js. Please refresh and try again.");
          setStage("idle");
          return;
        }

        // Wait a frame so mountRef is mounted
        await new Promise((resolve) => requestAnimationFrame(resolve));
        if (!mountRef.current) return;

        if (checkoutInstanceRef.current) {
          checkoutInstanceRef.current.destroy();
          checkoutInstanceRef.current = null;
        }

        const embedded = await stripe.createEmbeddedCheckoutPage({
          fetchClientSecret: async () => data.clientSecret as string,
        });
        checkoutInstanceRef.current = embedded;
        embedded.mount(mountRef.current);
        return;
      }

      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }

      setError("Checkout session did not return a payment form.");
      setStage("idle");
    } catch {
      setError("Network error starting checkout. Please try again.");
      setStage("idle");
    }
  }

  if (stage === "confirming") {
    return (
      <div className="rounded-2xl border border-[#c9efad]/30 bg-[#c9efad]/10 p-5 text-sm text-[#e7f7dc]">
        <p className="font-bold">Confirming your payment…</p>
        <p className="mt-1 text-white/70">
          Please keep this tab open for a moment while Stripe verifies the transaction.
        </p>
      </div>
    );
  }

  if (stage === "confirmed") {
    return (
      <div className="rounded-2xl border border-[#72c45a]/40 bg-[#1f3b22] p-5 text-sm text-[#d9f7cf]">
        <p className="text-base font-black">Payment received</p>
        <p className="mt-1 text-[#c6e8bc]">{statusMessage}</p>
        <button
          type="button"
          onClick={() => window.location.replace(window.location.pathname)}
          className="mt-4 rounded-xl border border-[#c9efad]/30 px-3.5 py-2 text-xs font-bold text-[#e7f7dc] hover:bg-white/5"
        >
          Refresh receipt
        </button>
      </div>
    );
  }

  if (!stripeConfigured) {
    return (
      <div className="rounded-2xl border border-white/10 bg-white/5 p-5 text-sm text-white/75">
        <p className="font-bold text-white">Online card payment setup in progress</p>
        <p className="mt-1">
          Stripe isn&apos;t connected yet. Please reach out to your coach to complete payment or check
          back once online checkout is enabled.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {stage === "cancelled" && (
        <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3.5 text-sm text-amber-100">
          Checkout was cancelled — no charge was made. You can try again below anytime.
        </div>
      )}

      {stage === "embedded" ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-white/60">
            <span>Secure embedded checkout powered by Stripe</span>
            <button
              type="button"
              onClick={() => {
                checkoutInstanceRef.current?.destroy();
                checkoutInstanceRef.current = null;
                setStage("idle");
              }}
              className="underline hover:text-white"
            >
              Close form
            </button>
          </div>
          <div
            ref={mountRef}
            className="min-h-[420px] overflow-hidden rounded-2xl bg-white p-2 shadow-xl"
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void startCheckout()}
          disabled={stage === "loading"}
          className="w-full rounded-2xl bg-[#c9efad] px-5 py-4 text-base font-black text-[#111712] transition hover:bg-[#d8f5c2] disabled:opacity-60"
        >
          {stage === "loading" ? "Opening secure Stripe checkout…" : ctaLabel}
        </button>
      )}

      {error && (
        <p className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </p>
      )}

      <p className="flex flex-wrap items-center justify-between gap-2 text-xs text-white/50">
        <span>256-bit TLS encrypted · Card details go directly to Stripe</span>
        {modeLabel && (
          <span className="rounded-full border border-white/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white/65">
            {modeLabel}
          </span>
        )}
      </p>
    </div>
  );
}
