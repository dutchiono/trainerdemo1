import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getStripe, stripeRequestOptions } from "@/lib/stripe";

export async function POST(_request: Request, context: { params: Promise<{ token: string }> }) {
  if (!process.env.STRIPE_SECRET_KEY) return NextResponse.json({ error: "Stripe is not connected yet" }, { status: 503 });
  const { token } = await context.params;
  const invoice = await prisma.invoice.findUnique({ where: { publicToken: token }, include: { client: true, organization: true, lineItems: { orderBy: { sortOrder: "asc" } } } });
  if (!invoice) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
  if (["PAID", "VOID"].includes(invoice.status)) return NextResponse.json({ error: `Invoice is ${invoice.status.toLowerCase()}` }, { status: 409 });
  const appUrl = process.env.APP_URL;
  if (!appUrl) return NextResponse.json({ error: "APP_URL is not configured" }, { status: 500 });
  const metadata = { invoiceId: invoice.id, organizationId: invoice.organizationId };
  const checkout = await getStripe().checkout.sessions.create({ mode: "payment", customer_email: invoice.client.email || undefined, client_reference_id: invoice.id, line_items: invoice.lineItems.map((line) => ({ quantity: line.quantity, price_data: { currency: invoice.currency, unit_amount: line.unitPriceCents, product_data: { name: line.description } } })), metadata, payment_intent_data: { metadata }, success_url: `${appUrl}/pay/${token}?payment=success`, cancel_url: `${appUrl}/pay/${token}?payment=cancelled` }, stripeRequestOptions(invoice.organization.stripeAccountId));
  await prisma.invoice.update({ where: { id: invoice.id }, data: { stripeCheckoutSessionId: checkout.id, status: "OPEN" } });
  return NextResponse.json({ checkoutUrl: checkout.url });
}
