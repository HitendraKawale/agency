import { formatRupees } from "@/lib/platform/format";
import type { MonthBar } from "@/lib/platform/money";

// Charts, drawn flat in the platform's own idiom after ComposeUI's forms (the segmented gauge, the hatched
// bars): no bevels, no colour beyond the ink tones. The gauge is the Doop SegmentGauge; the month bars are the
// Money tab frame's own layout.

/** The 14 wedges of the gauge, as drawn on the canvas (pad 2.2°, radii 100 and 72, centre 110,106). */
const wedges = [
  "M10.00 106.00A100 100 0 0 1 11.78 87.24L39.28 92.49A72 72 0 0 0 38.00 106.00Z",
  "M12.57 83.48A100 100 0 0 1 18.52 65.60L44.14 76.91A72 72 0 0 0 39.85 89.79Z",
  "M20.14 62.12A100 100 0 0 1 29.97 46.04L52.38 62.83A72 72 0 0 0 45.30 74.41Z",
  "M32.33 43.01A100 100 0 0 1 45.53 29.56L63.58 50.96A72 72 0 0 0 54.08 60.65Z",
  "M48.51 27.14A100 100 0 0 1 64.40 17.00L77.17 41.92A72 72 0 0 0 65.73 49.22Z",
  "M67.85 15.32A100 100 0 0 1 85.61 9.02L92.44 36.17A72 72 0 0 0 79.65 40.71Z",
  "M89.36 8.15A100 100 0 0 1 108.08 6.02L108.62 34.01A72 72 0 0 0 95.14 35.55Z",
  "M111.92 6.02A100 100 0 0 1 130.64 8.15L124.86 35.55A72 72 0 0 0 111.38 34.01Z",
  "M134.39 9.02A100 100 0 0 1 152.15 15.32L140.35 40.71A72 72 0 0 0 127.56 36.17Z",
  "M155.60 17.00A100 100 0 0 1 171.49 27.14L154.27 49.22A72 72 0 0 0 142.83 41.92Z",
  "M174.47 29.56A100 100 0 0 1 187.67 43.01L165.92 60.65A72 72 0 0 0 156.42 50.96Z",
  "M190.03 46.04A100 100 0 0 1 199.86 62.12L174.70 74.41A72 72 0 0 0 167.62 62.83Z",
  "M201.48 65.60A100 100 0 0 1 207.43 83.48L180.15 89.79A72 72 0 0 0 175.86 76.91Z",
  "M208.22 87.24A100 100 0 0 1 210.00 106.00L182.00 106.00A72 72 0 0 0 180.72 92.49Z",
] as const;

/** A part of a whole: `part` of `whole` lights that share of the 14 wedges, and the percentage sits inside. */
export function SegmentGauge({ part, whole, label, title }: { part: number; whole: number; label: string; title: string }) {
  const share = whole > 0 ? Math.min(1, Math.max(0, part / whole)) : 0;
  const filled = Math.round(share * wedges.length);
  const percent = Math.round(share * 100);
  return (
    <div className="gz" data-pf="SegmentGauge" data-filled={filled} role="img" aria-label={title}>
      <svg viewBox="0 0 220 110" aria-hidden>
        {wedges.map((d) => (
          <path key={d} className="gw" d={d} />
        ))}
      </svg>
      <div className="gzv">
        <span className="gzn">{percent}%</span>
        <span className="gzl">{label}</span>
      </div>
    </div>
  );
}

const monthName = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleString("en-IN", { month: "short", timeZone: "UTC" });

/**
 * Billing by month: paid (solid), invoiced and not paid (hatched), still to invoice (raised). A bar's height is
 * its month's total against the tallest month, as the Money tab frame lays it out; a month with anything in it
 * keeps at least a 3px sliver. A month with more than one kind stacks them, paid at the bottom.
 */
export function MonthBars({ months }: { months: MonthBar[] }) {
  const total = (m: MonthBar) => m.paidPaise + m.owedPaise + m.laterPaise;
  const max = Math.max(1, ...months.map(total));
  return (
    <>
      <div className="pf-bars" role="img" aria-label={`Billing by month, ${monthName(months[0]?.monthIso ?? "")} to ${monthName(months.at(-1)?.monthIso ?? "")}`}>
        {months.map((m) => (
          <div key={m.monthIso} className="pf-bar-col">
            <span className="pf-bar-v">{total(m) > 0 ? formatRupees(total(m)) : ""}</span>
            {total(m) > 0 && (
              <div className="pf-bar" style={{ height: `max(3px, ${((total(m) / max) * 100).toFixed(1)}%)` }}>
                {m.laterPaise > 0 && <div className="later" style={{ flexGrow: m.laterPaise }} />}
                {m.owedPaise > 0 && <div className="owed" style={{ flexGrow: m.owedPaise }} />}
                {m.paidPaise > 0 && <div className="paid" style={{ flexGrow: m.paidPaise }} />}
              </div>
            )}
            <span className="pf-bar-m">{monthName(m.monthIso)}</span>
          </div>
        ))}
      </div>
      <div className="pf-bar-key">
        <span>
          <i className="paid" />
          Paid
        </span>
        <span>
          <i className="owed" />
          Invoiced, not paid
        </span>
        <span>
          <i className="later" />
          To invoice
        </span>
      </div>
    </>
  );
}
