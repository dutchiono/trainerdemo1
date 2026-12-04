import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getStripeStatus } from "@/lib/stripe";
import { formatCurrency } from "@/lib/billing";
import { EmbeddedStripeCheckout } from "@/components/billing/EmbeddedStripeCheckout";

export const metadata: Metadata = {
  title: "Invoice Payment",
  robots: { index: false, follow: false },
};

export default async function PayInvoicePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ session_id?: string; payment?: string }>;
}) {
  const [{ token }, query] = await Promise.all([params, searchParams]);
  const invoice = await prisma.invoice.findUnique({
    where: { publicToken: token },
    include: {
      client: { select: { firstName: true, lastName: true } },
      organization: { select: { name: true, email: true } },
      lineItems: { orderBy: { sortOrder: "asc" } },
    },
  });

  if (!invoice || invoice.status === "VOID") notFound();

  const stripeStatus = getStripeStatus();
  const balanceCents = Math.max(0, invoice.totalCents - invoice.amountPaidCents);
  const dueLabel = invoice.dueAt
    ? new Date(invoice.dueAt).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : null;

  return (
    <main className="grid min-h-screen place-items-center bg-[#0f1511] px-4 py-10 text-white">
      <section className="w-full max-w-2xl rounded-3xl border border-white/10 bg-[#17211b] p-6 shadow-2xl sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-black uppercase tracking-[.18em] text-[#c9efad]">
              {invoice.organization.name}
            </p>
            <h1 className="mt-2 text-3xl font-black tracking-tight">Invoice {invoice.number}</h1>
            <p className="mt-1 text-sm text-white/65">
              For {invoice.client.firstName} {invoice.client.lastName}
              {dueLabel ? ` · Due ${dueLabel}` : ""}
            </p>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider ${
              invoice.status === "PAID"
                ? "bg-[#234726] text-[#c9efad]"
                : invoice.status === "PARTIAL"
                  ? "bg-amber-500/20 text-amber-200"
                  : "bg-white/10 text-white/80"
            }`}
          >
            {invoice.status}
          </span>
        </div>

        {/* Line items */}
        <div className="my-6 divide-y divide-white/10 border-y border-white/10">
          {invoice.lineItems.map((line) => (
            <div key={line.id} className="flex items-start justify-between gap-4 py-4 text-sm">
              <div>
                <p className="font-semibold text-white">{line.description}</p>
                {line.quantity > 1 && (
                  <p className="mt-0.5 text-xs text-white/55">
                    {line.quantity} × {formatCurrency(line.unitPriceCents, invoice.currency)}
                  </p>
                )}
              </div>
              <strong className="shrink-0 font-bold">
                {formatCurrency(line.totalCents, invoice.currency)}
              </strong>
            </div>
          ))}
        </div>

        {/* Totals breakdown */}
        <div className="mb-6 space-y-2 text-sm">
          {(invoice.discountCents > 0 || invoice.amountPaidCents > 0) && (
            <div className="flex justify-between text-white/65">
              <span>Subtotal</span>
              <span>{formatCurrency(invoice.subtotalCents, invoice.currency)}</span>
            </div>
          )}

          {invoice.discountCents > 0 && (
            <div className="flex justify-between text-[#c9efad]">
              <span>
                Discount
                {invoice.discountLabel
                  ? ` (${invoice.discountLabel})`
                  : invoice.discountType === "PERCENT" && invoice.discountValue
                    ? ` (${invoice.discountValue}% off)`
                    : ""}
              </span>
              <span>−{formatCurrency(invoice.discountCents, invoice.currency)}</span>
            </div>
          )}

          {invoice.amountPaidCents > 0 && (
            <div className="flex justify-between text-white/70">
              <span>Already paid</span>
              <span>−{formatCurrency(invoice.amountPaidCents, invoice.currency)}</span>
            </div>
          )}

          <div className="flex items-baseline justify-between border-t border-white/10 pt-3">
            <span className="text-white/70">
              {invoice.status === "PAID"
                ? "Total paid"
                : invoice.amountPaidCents > 0
                  ? "Balance due"
                  : "Total due"}
            </span>
            <strong className="text-3xl font-black">
              {formatCurrency(
                invoice.status === "PAID" ? invoice.totalCents : balanceCents,
                invoice.currency,
              )}
            </strong>
          </div>
        </div>

        {invoice.notes && (
          <div className="mb-6 rounded-2xl border border-white/10 bg-white/5 p-4 text-sm text-white/80">
            <p className="text-[11px] font-bold uppercase tracking-wider text-white/50">
              Note from coach
            </p>
            <p className="mt-1 whitespace-pre-line">{invoice.notes}</p>
          </div>
        )}

        {invoice.status === "PAID" || balanceCents <= 0 ? (
          <div className="rounded-2xl border border-[#72c45a]/40 bg-[#1f3b22] p-5 text-[#d9f7cf]">
            <p className="text-base font-black">Paid in full</p>
            <p className="mt-1 text-sm text-[#c6e8bc]">
              Thank you!{" "}
              {invoice.paidAt
                ? `Recorded on ${new Date(invoice.paidAt).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}.`
                : "This invoice is settled."}
            </p>
          </div>
        ) : (
          <EmbeddedStripeCheckout
            checkoutEndpoint={`/api/pay/${token}/checkout`}
            statusEndpoint={`/api/pay/${token}/status`}
            ctaLabel={`Pay ${formatCurrency(balanceCents, invoice.currency)} securely`}
            stripeConfigured={stripeStatus.configured}
            publishableKey={stripeStatus.publishableKey}
            sessionId={query.session_id}
            paymentState={query.payment}
            modeLabel={
              stripeStatus.mode === "test"
                ? "Stripe Test Mode"
                : stripeStatus.embeddedReady
                  ? "Embedded Checkout"
                  : undefined
            }
          />
        )}
      </section>
    </main>
  );
}
