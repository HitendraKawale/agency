"use client";

// The project's papers, by what a line of the history is about: each version of the contract and each invoice, as the PDF that
// was sent. They open over the page (components/platform/viewer.tsx), so nobody goes looking for what they just read about.
import { docsOf, type Doc } from "@/components/platform/viewer";
import { slugOf } from "@/lib/invoices/number";
import type { InvoiceRecord } from "@/lib/invoices/record";
import type { Commit } from "@/lib/platform/project";
import { useProject } from "./project-provider";

export function usePapers() {
  const { side, row, record, money, live, href, writes } = useProject();
  const client = side === "client";
  const pdf = client || live ? `/c/${row.id}/proposal/pdf` : `/admin/projects/${row.id}/contract/pdf`;
  /** version `n` of the contract, for whoever may see its prices */
  const contract = (n: number): Doc | null => {
    const v = record?.versions.find((x) => x.version === n);
    if (!record || !v) return null;
    const src = `${pdf}?version=${n}`;
    // the newest one, unsigned, has one thing left to do with it
    const open = client && writes && !record.signed && v === record.versions.at(-1);
    return { id: `v${n}`, name: `Contract, version ${n}`, kind: "pdf", src, save: `${src}&save`, ...(open && { act: { label: "Sign it", href: href("contract") } }) };
  };
  const invoice = (i: Pick<InvoiceRecord, "id" | "number" | "title"> | undefined): Doc | null => (i?.number ? { id: `i${i.id}`, name: `Invoice, ${i.title}`, kind: "pdf", src: client ? `/c/${row.id}/invoices/${slugOf(i.number)}` : `/admin/invoices/${i.id}/pdf` } : null);
  /** everything a line of the history has to open: its paper first, then what came with it */
  const of = (c: Commit): Doc[] => {
    const { shows } = c;
    const paper = shows?.kind === "version" ? contract(shows.version) : shows ? invoice(money?.all.invoices.find((i) => i.id === shows.id)) : null;
    return [...(paper ? [paper] : []), ...(c.picture ? [{ id: `${c.id}-p`, name: c.text, kind: "image" as const, src: c.picture.src }] : []), ...docsOf(c.pieces ?? [])];
  };
  return { contract, invoice, of };
}
