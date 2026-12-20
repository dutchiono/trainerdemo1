"use client";

import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

type Option = { id: string; name: string };
type Service = Option & { priceCents: number; recurring: boolean };

export function InvoiceBuilder({ clients, services }: { clients: Option[]; services: Service[] }) {
  const router = useRouter();
  const [items, setItems] = useState([{ serviceId: services[0]?.id || "", quantity: 1 }]);
  const [error, setError] = useState("");
  const total = useMemo(() => items.reduce((sum, item) => sum + (services.find((service) => service.id === item.serviceId)?.priceCents || 0) * item.quantity, 0), [items, services]);
  const update = (index: number, field: "serviceId" | "quantity", value: string) => setItems((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, [field]: field === "quantity" ? Math.max(1, Number(value) || 1) : value } : row));
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/invoices", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clientId: form.get("clientId"), dueAt: form.get("dueAt"), items }) });
    if (!response.ok) return setError((await response.json()).error || "Could not create invoice");
    setItems([{ serviceId: services[0]?.id || "", quantity: 1 }]); router.refresh();
  }
  return <form onSubmit={submit} className="mb-6 rounded-2xl border border-field-line bg-white p-5"><div className="grid gap-3 md:grid-cols-2"><label className="grid gap-1 text-sm font-bold">Client<select name="clientId" required className="rounded-lg border border-field-stone px-3 py-2 font-normal"><option value="">Select client</option>{clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}</select></label><label className="grid gap-1 text-sm font-bold">Due date<input name="dueAt" type="date" className="rounded-lg border border-field-stone px-3 py-2 font-normal" /></label></div><div className="my-4 space-y-2">{items.map((item, index) => <div key={index} className="grid gap-2 md:grid-cols-[1fr_100px_120px_auto]"><select value={item.serviceId} onChange={(event) => update(index, "serviceId", event.target.value)} className="rounded-lg border border-field-stone px-3 py-2"><option value="">Select service</option>{services.map((service) => <option key={service.id} value={service.id}>{service.name}{service.recurring ? " · recurring" : ""}</option>)}</select><input aria-label="Quantity" type="number" min="1" max="100" value={item.quantity} onChange={(event) => update(index, "quantity", event.target.value)} className="rounded-lg border border-field-stone px-3 py-2" /><strong className="py-2 text-right">${(((services.find((service) => service.id === item.serviceId)?.priceCents || 0) * item.quantity) / 100).toFixed(2)}</strong><button type="button" onClick={() => setItems((rows) => rows.filter((_, rowIndex) => rowIndex !== index))} disabled={items.length === 1} className="rounded-lg border border-[#DEC7C4] px-3 py-2 text-red-700 disabled:opacity-40">Remove</button></div>)}</div><div className="flex flex-wrap items-center justify-between gap-3 border-t border-field-line pt-4"><button type="button" onClick={() => setItems((rows) => [...rows, { serviceId: services[0]?.id || "", quantity: 1 }])} className="rounded-lg border border-field-stone px-4 py-2 font-bold">Add item</button><div className="flex items-center gap-4"><strong className="text-xl">Total: ${(total / 100).toFixed(2)}</strong><button className="rounded-lg bg-field-forest px-4 py-2 font-bold text-white">Create invoice</button></div></div>{error && <p className="mt-3 text-sm text-red-700">{error}</p>}</form>;
}
