import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PayInvoiceButton } from "@/components/PayInvoiceButton";

export default async function PayInvoicePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invoice = await prisma.invoice.findUnique({ where: { publicToken: token }, include: { client: true, organization: true, lineItems: { orderBy: { sortOrder: "asc" } } } });
  if (!invoice || invoice.status === "VOID") notFound();
  return <main className="grid min-h-screen place-items-center bg-[#101512] px-5 py-12 text-white"><section className="w-full max-w-xl rounded-3xl border border-white/10 bg-[#18211c] p-7"><p className="text-xs font-black uppercase tracking-[.18em] text-[#c9efad]">{invoice.organization.name}</p><h1 className="mt-3 text-3xl font-black">Invoice {invoice.number}</h1><p className="mt-1 text-white/60">For {invoice.client.firstName} {invoice.client.lastName}</p><div className="my-6 divide-y divide-white/10 border-y border-white/10">{invoice.lineItems.map((line) => <div key={line.id} className="flex justify-between gap-4 py-4"><span>{line.quantity} × {line.description}</span><strong>${(line.totalCents / 100).toFixed(2)}</strong></div>)}</div><div className="mb-6 flex items-center justify-between"><span className="text-white/60">Total</span><strong className="text-3xl">${(invoice.totalCents / 100).toFixed(2)}</strong></div>{invoice.status === "PAID" ? <p className="rounded-xl bg-green-900/40 p-4 font-bold text-green-200">Paid</p> : <PayInvoiceButton token={token} enabled={Boolean(process.env.STRIPE_SECRET_KEY)} />}</section></main>;
}
