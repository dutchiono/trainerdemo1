import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { InvoiceBuilder } from "@/components/InvoiceBuilder";
import { CopyPaymentLink } from "@/components/CopyPaymentLink";

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (session.user.role === "CLIENT") redirect("/dashboard");
  const query = await searchParams;
  const view = query.view === "collected" || query.view === "outstanding" ? query.view : null;
  const organizationId = session.user.organizationId;
  const [clients, services, allInvoices] = await Promise.all([
    prisma.client.findMany({ where: { organizationId, status: "ACTIVE" }, select: { id: true, firstName: true, lastName: true }, orderBy: { lastName: "asc" } }),
    prisma.service.findMany({ where: { organizationId, active: true }, select: { id: true, name: true, priceCents: true, recurring: true }, orderBy: { name: "asc" } }),
    prisma.invoice.findMany({ where: { organizationId }, include: { client: { select: { firstName: true, lastName: true } }, lineItems: true }, orderBy: { createdAt: "desc" } }),
  ]);
  const collected = allInvoices.reduce((sum, invoice) => sum + invoice.amountPaidCents, 0);
  const outstandingInvoices = allInvoices.filter((invoice) => ["OPEN", "PARTIAL", "PAST_DUE"].includes(invoice.status));
  const outstanding = outstandingInvoices.reduce((sum, invoice) => sum + invoice.totalCents - invoice.amountPaidCents, 0);
  const invoices = view === "collected" ? allInvoices.filter((invoice) => invoice.amountPaidCents > 0) : view === "outstanding" ? outstandingInvoices : allInvoices;
  const title = view === "collected" ? "Collected payments" : view === "outstanding" ? "Outstanding invoices" : "Billing";
  const description = view ? `The invoice detail behind the ${view === "collected" ? "Collected" : "Outstanding"} dashboard KPI.` : "Build invoices from real services and send clients a Stripe payment link.";
  return <><PageHeader eyebrow="MONEY" title={title} description={description} /><div className="mb-6 grid gap-4 sm:grid-cols-3"><article className="rounded-2xl border border-[#dce4dc] bg-white p-5"><small>Collected</small><strong className="mt-2 block text-2xl">${(collected / 100).toFixed(2)}</strong></article><article className="rounded-2xl border border-[#dce4dc] bg-white p-5"><small>Outstanding</small><strong className="mt-2 block text-2xl">${(outstanding / 100).toFixed(2)}</strong></article><article className="rounded-2xl border border-[#dce4dc] bg-white p-5"><small>{view ? "Matching invoices" : "Invoices"}</small><strong className="mt-2 block text-2xl">{invoices.length}</strong></article></div>{!view && <InvoiceBuilder clients={clients.map((client) => ({ id: client.id, name: `${client.firstName} ${client.lastName}` }))} services={services} />}<div className="overflow-x-auto rounded-2xl border border-[#dce4dc] bg-white"><table className="w-full min-w-[900px] text-left text-sm"><thead className="border-b border-[#dce4dc] bg-[#f7f9f7] text-xs uppercase text-[#69736b]"><tr><th className="p-4">Invoice</th><th>Client</th><th>Items</th><th>Total</th><th>Paid</th><th>Balance</th><th>Status</th><th>Payment</th></tr></thead><tbody>{invoices.map((invoice) => <tr key={invoice.id} className="border-b border-[#edf1ed] last:border-0"><td className="p-4 font-bold">{invoice.number}</td><td>{invoice.client.firstName} {invoice.client.lastName}</td><td>{invoice.lineItems.map((line) => `${line.quantity}× ${line.description}`).join(", ")}</td><td className="font-bold">${(invoice.totalCents / 100).toFixed(2)}</td><td>${(invoice.amountPaidCents / 100).toFixed(2)}</td><td>${((invoice.totalCents - invoice.amountPaidCents) / 100).toFixed(2)}</td><td>{invoice.status}</td><td><div className="flex gap-2"><a href={`/pay/${invoice.publicToken}`} target="_blank" className="rounded border border-[#ccd6cd] px-2 py-1 text-xs">Open</a><CopyPaymentLink token={invoice.publicToken} /></div></td></tr>)}</tbody></table>{!invoices.length && <p className="p-6 text-sm text-[#6b756d]">No invoices match this view.</p>}</div></>;
}
