import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getStripe, stripeRequestOptions } from "@/lib/stripe";

export async function POST(
  _request: Request,
  context: { params: Promise<{ invoiceId: string }> },
) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { invoiceId } = await context.params;
  const invoice = await prisma.invoice.findFirst({
    where: { id: invoiceId, organizationId: session.user.organizationId, ...(session.user.role === "CLIENT" ? { client: { userId: session.user.id } } : {}) },
    include: { client: true, lineItems: { orderBy: { sortOrder: "asc" } }, organization: true },
  });

  if (!invoice) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
  if (["PAID", "VOID"].includes(invoice.status)) {
    return NextResponse.json({ error: `Invoice is ${invoice.status.toLowerCase()}` }, { status: 409 });
  }

  const appUrl = process.env.APP_URL;
  if (!appUrl) return NextResponse.json({ error: "APP_URL is not configured" }, { status: 500 });

  const lineItems = invoice.lineItems.length
    ? invoice.lineItems.map((item) => ({
        quantity: item.quantity,
        price_data: {
          currency: invoice.currency,
          unit_amount: item.unitPriceCents,
          product_data: { name: item.description },
        },
      }))
    : [
        {
          quantity: 1,
          price_data: {
            currency: invoice.currency,
            unit_amount: invoice.totalCents,
            product_data: { name: `Invoice ${invoice.number}` },
          },
        },
      ];

  const metadata = { invoiceId: invoice.id, organizationId: invoice.organizationId };
  const checkout = await getStripe().checkout.sessions.create(
    {
      mode: "payment",
      customer_email: invoice.client.email ?? undefined,
      client_reference_id: invoice.id,
      line_items: lineItems,
      metadata,
      payment_intent_data: { metadata },
      success_url: `${appUrl}/billing?payment=success&invoice=${invoice.id}`,
      cancel_url: `${appUrl}/billing?payment=cancelled&invoice=${invoice.id}`,
    },
    stripeRequestOptions(invoice.organization.stripeAccountId),
  );

  await prisma.invoice.update({
    where: { id: invoice.id },
    data: { stripeCheckoutSessionId: checkout.id, status: "OPEN" },
  });

  return NextResponse.json({ checkoutUrl: checkout.url });
}
