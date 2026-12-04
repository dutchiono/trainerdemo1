export type DiscountInput = {
  type: "PERCENT" | "FIXED" | null;
  value: number | null;
  label?: string | null;
};

export const PAYMENT_METHODS = [
  { value: "ZELLE", label: "Zelle" },
  { value: "VENMO", label: "Venmo" },
  { value: "CASH", label: "Cash" },
  { value: "CHECK", label: "Check" },
  { value: "OTHER", label: "Other" },
] as const;

export function formatCurrency(cents: number, currency = "usd") {
  const safeCents = Number.isFinite(cents) ? cents : 0;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency.toUpperCase(),
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safeCents / 100);
  } catch {
    return `$${(safeCents / 100).toFixed(2)}`;
  }
}

export function dollarsToCents(input: string | number): number {
  const num = typeof input === "number" ? input : Number.parseFloat(String(input).replace(/[^0-9.-]/g, ""));
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

export function centsToDollarString(cents: number): string {
  return ((Number.isFinite(cents) ? cents : 0) / 100).toFixed(2);
}

export function computeYearlyPricing(
  monthlyCents: number,
  yearlyPriceCents?: number | null,
  yearlyDiscountPercent?: number | null,
) {
  const safeMonthly = Math.max(0, Math.round(monthlyCents || 0));
  const annualFullCents = safeMonthly * 12;

  let resolvedYearlyCents = annualFullCents;
  if (yearlyPriceCents != null && yearlyPriceCents > 0) {
    resolvedYearlyCents = Math.round(yearlyPriceCents);
  } else if (yearlyDiscountPercent != null && yearlyDiscountPercent > 0 && yearlyDiscountPercent <= 95) {
    resolvedYearlyCents = Math.round(annualFullCents * (1 - yearlyDiscountPercent / 100));
  }

  const savingsCents = Math.max(0, annualFullCents - resolvedYearlyCents);
  const effectiveDiscountPercent =
    annualFullCents > 0 && savingsCents > 0
      ? Math.round((savingsCents / annualFullCents) * 100)
      : 0;
  const effectiveMonthlyCents = Math.round(resolvedYearlyCents / 12);

  return {
    annualFullCents,
    yearlyCents: resolvedYearlyCents,
    savingsCents,
    discountPercent: effectiveDiscountPercent,
    effectiveMonthlyCents,
  };
}

export function computeInvoiceTotals(
  items: Array<{ quantity: number; unitPriceCents: number }>,
  discount?: DiscountInput | null,
) {
  const subtotalCents = items.reduce(
    (sum, item) => sum + Math.max(1, Math.round(item.quantity)) * Math.max(0, Math.round(item.unitPriceCents)),
    0,
  );

  let discountCents = 0;
  if (discount?.type === "PERCENT" && discount.value != null && discount.value > 0) {
    const pct = Math.min(100, Math.max(0, Math.round(discount.value)));
    discountCents = Math.round((subtotalCents * pct) / 100);
  } else if (discount?.type === "FIXED" && discount.value != null && discount.value > 0) {
    discountCents = Math.min(subtotalCents, Math.round(discount.value));
  }

  const totalCents = Math.max(0, subtotalCents - discountCents);
  return { subtotalCents, discountCents, totalCents };
}

export function getInvoiceStatusTone(status: string): string {
  switch (status) {
    case "PAID":
      return "bg-[#e7f4e4] text-[#285a24]";
    case "PARTIAL":
      return "bg-[#fef3c7] text-[#92400e]";
    case "PAST_DUE":
      return "bg-[#fee2e2] text-[#991b1b]";
    case "VOID":
      return "bg-[#f1f3f1] text-[#6b756d]";
    default:
      return "bg-[#edf2ff] text-[#2d4a9e]";
  }
}

export function getSubscriptionStatusTone(status: string, cancelAtPeriodEnd?: boolean): string {
  if (status === "ACTIVE" && cancelAtPeriodEnd) {
    return "bg-[#fef3c7] text-[#92400e]";
  }
  switch (status) {
    case "ACTIVE":
      return "bg-[#e7f4e4] text-[#285a24]";
    case "PAST_DUE":
      return "bg-[#fee2e2] text-[#991b1b]";
    case "PAUSED":
      return "bg-[#fef3c7] text-[#92400e]";
    case "CANCELLED":
      return "bg-[#f1f3f1] text-[#6b756d]";
    default:
      return "bg-[#edf2ff] text-[#2d4a9e]";
  }
}

export function formatSubscriptionStatus(status: string, cancelAtPeriodEnd?: boolean): string {
  if (status === "ACTIVE" && cancelAtPeriodEnd) return "Cancels at renewal";
  switch (status) {
    case "INCOMPLETE":
      return "Pending setup";
    case "ACTIVE":
      return "Active";
    case "PAST_DUE":
      return "Past due";
    case "PAUSED":
      return "Paused";
    case "CANCELLED":
      return "Cancelled";
    default:
      return status;
  }
}
