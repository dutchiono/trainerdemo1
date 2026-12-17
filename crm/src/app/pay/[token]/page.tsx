import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getStripeStatus } from "@/lib/stripe";
import { formatCurrency } from "@/lib/billing";
import { BrandLogoMark } from "@/components/BrandLogo";
import { EmbeddedStripeCheckout } from "@/components/billing/EmbeddedStripeCheckout";

export const metadata: Metadata = {
  title: "Invoice Payment — DeLoCo Training",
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
    <main className="grid min-h-screen place-items-center bg-[#2A2926] px-4 py-10 text-[#EEF0EA]">
      <section className="w-full max-w-2xl rounded-3xl border border-[#BDB2A1]/25 bg-[#33312D] p-6 shadow-2xl sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <BrandLogoMark variant="on-dark" size={42} />
            <div>
              <p className="text-xs font-bold uppercase tracking-[.18em] text-[#BDB2A1]">
                DeLoCo Training · @delo_lifts
              </p>
              <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-[#EEF0EA]">
                Invoice {invoice.number}
              </h1>
              <p className="mt-1 text-sm text-[#BDB2A1]">
                For {invoice.client.firstName} {invoice.client.lastName}
                {dueLabel ? ` · Due ${dueLabel}` : ""}
              </p>
            </div>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider ${
              invoice.status === "PAID"
                ? "bg-[#EEF0EA] text-[#2A2926]"
                : "border border-[#BDB2A1]/35 bg-[#2A2926] text-[#EEF0EA]"
            }`}
          >
            {invoice.status}
          </span>
        </div>

        {/* Line items */}
        <div className="my-6 divide-y divide-[#BDB2A1]/20 border-y border-[#BDB2A1]/20">
          {invoice.lineItems.map((line) => (
            <div key={line.id} className="flex items-start justify-between gap-4 py-4 text-sm">
              <div>
                <p className="font-semibold text-[#EEF0EA]">{line.description}</p>
                {line.quantity > 1 && (
                  <p className="mt-0.5 text-xs text-[#BDB2A1]">
                    {line.quantity} × {formatCurrency(line.unitPriceCents, invoice.currency)}
                  </p>
                )}
              </div>
              <strong className="shrink-0 font-bold text-[#EEF0EA]">
                {formatCurrency(line.totalCents, invoice.currency)}
              </strong>
            </div>
          ))}
        </div>

        {/* Totals breakdown */}
        <div className="mb-6 space-y-2 text-sm">
          {(invoice.discountCents > 0 || invoice.amountPaidCents > 0) && (
            <div className="flex justify-between text-[#BDB2A1]">
              <span>Subtotal</span>
              <span>{formatCurrency(invoice.subtotalCents, invoice.currency)}</span>
            </div>
          )}

          {invoice.discountCents > 0 && (
            <div className="flex justify-between text-[#EEF0EA]">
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
            <div className="flex justify-between text-[#BDB2A1]">
              <span>Already paid</span>
              <span>−{formatCurrency(invoice.amountPaidCents, invoice.currency)}</span>
            </div>
          )}

          <div className="flex items-baseline justify-between border-t border-[#BDB2A1]/20 pt-3">
            <span className="text-[#BDB2A1]">
              {invoice.status === "PAID"
                ? "Total paid"
                : invoice.amountPaidCents > 0
                  ? "Balance due"
                  : "Total due"}
            </span>
            <strong className="text-3xl font-bold text-[#EEF0EA]">
              {formatCurrency(
                invoice.status === "PAID" ? invoice.totalCents : balanceCents,
                invoice.currency,
              )}
            </strong>
          </div>
        </div>

        {invoice.notes && (
          <div className="mb-6 rounded-2xl border border-[#BDB2A1]/20 bg-[#2A2926]/60 p-4 text-sm text-[#EEF0EA]/90">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#BDB2A1]">
              Note from coach
            </p>
            <p className="mt-1 whitespace-pre-line">{invoice.notes}</p>
          </div>
        )}

        {invoice.status === "PAID" || balanceCents <= 0 ? (
          <div className="rounded-2xl border border-[#BDB2A1]/35 bg-[#2A2926] p-5 text-[#EEF0EA]">
            <p className="text-base font-bold">Paid in full</p>
            <p className="mt-1 text-sm text-[#BDB2A1]">
              {invoice.paidAt
                ? `Payment recorded on ${new Date(invoice.paidAt).toLocaleDateString("en-US", {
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
            ctaLabel={`Pay ${formatCurrency(balanceCents, invoice.currency)}`}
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
