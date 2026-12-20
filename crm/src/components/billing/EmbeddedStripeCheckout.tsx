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
  const [stage, setStage] = useState<
    "idle" | "loading" | "embedded" | "confirming" | "confirmed" | "cancelled"
  >(() => {
    if (sessionId) return "confirming";
    if (paymentState === "cancelled") return "cancelled";
    if (paymentState === "success") return "confirming";
    return "idle";
  });
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const mountRef = useRef<HTMLDivElement | null>(null);
  const checkoutInstanceRef = useRef<StripeEmbeddedCheckout | null>(null);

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
              : "Payment received by Stripe. Your account is updating now.",
          );
          return;
        }

        if (attempts < 6 && active) {
          setTimeout(() => void checkStatus(), 1500);
        } else if (active) {
          setStage("confirmed");
          setStatusMessage("Payment submitted. Your receipt and updated status will appear shortly.");
        }
      } catch {
        if (active) {
          setStage("confirmed");
          setStatusMessage("Payment submitted. Refresh shortly to view your updated receipt.");
        }
      }
    }

    void checkStatus();
    return () => {
      active = false;
    };
  }, [stage, sessionId, statusEndpoint]);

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
        setError(data.error || "Unable to start secure checkout.");
        setStage("idle");
        return;
      }

      if (data.uiMode === "embedded" && data.clientSecret && publishableKey) {
        setStage("embedded");
        const stripe = await loadStripe(publishableKey);
        if (!stripe) {
          setError("Could not load Stripe.js. Refresh and try again.");
          setStage("idle");
          return;
        }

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
      setError("Network error starting checkout. Try again.");
      setStage("idle");
    }
  }

  if (stage === "confirming") {
    return (
      <div className="rounded-2xl border border-field-stone/30 bg-field-forest/80 p-5 text-sm text-field-mist">
        <p className="font-bold">Confirming payment…</p>
        <p className="mt-1 text-field-stone">
          Keep this tab open briefly while Stripe verifies the transaction.
        </p>
      </div>
    );
  }

  if (stage === "confirmed") {
    return (
      <div className="rounded-2xl border border-field-stone/40 bg-field-forest p-5 text-sm text-field-mist">
        <p className="text-base font-bold">Payment recorded</p>
        <p className="mt-1 text-field-stone">{statusMessage}</p>
        <button
          type="button"
          onClick={() => window.location.replace(window.location.pathname)}
          className="mt-4 rounded-full border border-field-stone/40 px-4 py-2 text-xs font-bold text-field-mist hover:bg-field-mist/10"
        >
          Refresh receipt
        </button>
      </div>
    );
  }

  if (!stripeConfigured) {
    return (
      <div className="rounded-2xl border border-field-stone/25 bg-field-forest/70 p-5 text-sm text-field-mist/80">
        <p className="font-bold text-field-mist">Online card checkout pending setup</p>
        <p className="mt-1 text-field-stone">
          Stripe is not connected yet. Contact your coach directly for payment instructions or check
          back once online checkout is active.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {stage === "cancelled" && (
        <div className="rounded-xl border border-field-stone/35 bg-field-stone/10 p-3.5 text-sm text-field-mist">
          Checkout was cancelled. No charge was made.
        </div>
      )}

      {stage === "embedded" ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-field-stone">
            <span>Embedded checkout · Stripe</span>
            <button
              type="button"
              onClick={() => {
                checkoutInstanceRef.current?.destroy();
                checkoutInstanceRef.current = null;
                setStage("idle");
              }}
              className="underline hover:text-field-mist"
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
          className="w-full rounded-full bg-field-mist px-5 py-4 text-base font-bold text-field-forest transition hover:bg-field-surface-muted disabled:opacity-60"
        >
          {stage === "loading" ? "Opening Stripe checkout…" : ctaLabel}
        </button>
      )}

      {error && (
        <p className="rounded-xl border border-[#e5a29c]/35 bg-[#993932]/25 px-4 py-3 text-sm text-[#f7cbc7]">
          {error}
        </p>
      )}

      <p className="flex flex-wrap items-center justify-between gap-2 text-xs text-field-stone">
        <span>256-bit TLS encrypted · Card details go directly to Stripe</span>
        {modeLabel && (
          <span className="rounded-full border border-field-stone/30 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-field-mist/80">
            {modeLabel}
          </span>
        )}
      </p>
    </div>
  );
}
