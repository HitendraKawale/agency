"use client";

// Rupees and dates as they are typed in the platform's forms.
import { useState } from "react";
import { Field } from "@/components/platform/primitives";
import { formatRupees } from "@/lib/platform/format";

export const grouped = (paise: number | null) => (paise === null ? "" : formatRupees(paise).slice(1));

/** Paise out of what was typed or pasted: "₹1,20,000.50" is 1,20,000 rupees, and 50 paise when they count (`exact`). Null for none. */
function paiseOf(text: string, exact: boolean): number | null {
  const [whole = "", part = ""] = text.replace(/[^\d.]/g, "").split(".");
  const digits = whole.slice(0, 9);
  if (digits === "") return null;
  return Number(digits) * 100 + (exact ? Number(part.slice(0, 2).padEnd(2, "0")) : 0);
}

/** An amount keeps the digits as they are typed, and groups them once you leave it. */
export function useAmount(paise: number | null, onChange: (paise: number | null) => void, exact = false) {
  const [typed, setTyped] = useState<string | null>(null);
  return {
    value: typed !== null && paiseOf(typed, exact) === paise ? typed : grouped(paise),
    onChange: (text: string) => {
      setTyped(text.replace(/[^\d,.]/g, ""));
      onChange(paiseOf(text, exact));
    },
    onBlur: () => setTyped(null),
  };
}

/** `exact` keeps paise, for money that has moved or been billed; a price is whole rupees. */
export function AmountField({ label, paise, exact, required, onChange }: { label: string; paise: number | null; exact?: boolean; required?: boolean; onChange: (paise: number | null) => void }) {
  const { value, onChange: type, onBlur } = useAmount(paise, onChange, exact);
  return (
    <div className="pf-amount" onBlur={onBlur}>
      <Field label={label} inputMode={exact ? "decimal" : "numeric"} autoComplete="off" required={required} value={value} onChange={type} />
    </div>
  );
}

export function DateField({ label, iso, required, onChange }: { label: string; iso: string | null; required?: boolean; onChange: (iso: string | null) => void }) {
  return <Field label={label} type="date" required={required} value={iso ?? ""} onChange={(v) => onChange(v || null)} />;
}
