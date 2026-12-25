import { sheetOf, type SheetFacts } from "@/lib/invoices/sheet";
import { wordmark } from "@/lib/platform/pdf/noir";
import { cn } from "@/lib/utils";

/**
 * An invoice or a credit note on screen, as the A4 page its PDF is (lib/platform/pdf/invoice-document.tsx): both draw
 * `sheetOf`'s words. Every size is a part of the sheet's width (`--u`, shell.css), so it scales as one.
 */
export function Sheet({ facts }: { facts: SheetFacts }) {
  const sheet = sheetOf(facts);
  return (
    <div className="pf-sheet-box">
      <article className="pf-sheet" aria-label={facts.number ?? "Draft invoice"}>
        <svg viewBox="0 0 1030 240" role="img" aria-label="Blank">
          <path d={wordmark} fillRule="evenodd" />
        </svg>
        <div className="pf-sheet-meta" data-titled={sheet.title ? "" : undefined}>
          {sheet.title && <h2>{sheet.title}</h2>}
          <p>
            {sheet.meta.map((m) => (
              <span key={m}>{m}</span>
            ))}
          </p>
        </div>
        <div className="pf-sheet-cols">
          {(["from", "to"] as const).map((side) => (
            <section key={side}>
              <h3>{side === "from" ? "From" : "To"}</h3>
              {sheet[side].map((l, i) => (
                <p key={i} className={cn(l.strong && "strong", l.underline && "underline")}>
                  {l.text}
                </p>
              ))}
            </section>
          ))}
        </div>
        <table>
          <thead>
            <tr>
              <th>Description</th>
              <th>Quantity</th>
              <th>Price</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {sheet.rows.map((r, i) => (
              <tr key={i}>
                <td>{r.what}</td>
                <td>1</td>
                <td>{r.price}</td>
                <td>{r.price}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="pf-sheet-sums">
          <div>
            {sheet.sums.map((s) => (
              <p key={s.label}>
                <span>{s.label}</span>
                <span>{s.amount}</span>
              </p>
            ))}
          </div>
          <p>
            <span>{sheet.total.label}</span>
            <strong>{sheet.total.amount}</strong>
          </p>
        </div>
        <div className="pf-sheet-cols pf-sheet-end">
          <section>
            <h3>{sheet.left.heading}</h3>
            {sheet.left.lines.map((l) => (
              <p key={l}>{l}</p>
            ))}
            {sheet.left.after && <p className="gap">{sheet.left.after}</p>}
          </section>
          <section>
            {sheet.note.length > 0 && <h3>Note</h3>}
            {sheet.note.map((p, i) => (
              <p key={i} className={cn(i > 0 && "gap")}>
                {p}
              </p>
            ))}
          </section>
        </div>
        {sheet.foot && <p className="pf-sheet-foot">{sheet.foot}</p>}
      </article>
    </div>
  );
}
