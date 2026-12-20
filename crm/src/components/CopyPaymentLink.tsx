"use client";

import { useState } from "react";

export function CopyPaymentLink({ token }: { token: string }) {
  const [copied, setCopied] = useState(false);
  return <button onClick={async () => { await navigator.clipboard.writeText(`${window.location.origin}/pay/${token}`); setCopied(true); }} className="rounded border border-field-stone px-2 py-1 text-xs">{copied ? "Copied" : "Copy payment link"}</button>;
}
