// Where the invoice pages read from: Postgres when DATABASE_URL is set, the fixtures otherwise or on a pinned `?today=`
// (development only), like lib/server/pipeline.ts. The list is read once per request: the sidebar counts what is overdue
// in it and Cmd K searches it.
import { cache } from "react";
import { billables } from "@/lib/invoices/billable";
import { liveOf, loadBusiness, loadInvoices, loadProjectInvoices, loadToBill, projectOfInvoice, type ProjectInvoices, type ProjectToBill } from "@/lib/invoices/load";
import type { InvoiceRecord } from "@/lib/invoices/record";
import { lumenBooks, lumenInvoices } from "@/lib/platform/fixtures/invoices";
import { istDate } from "@/lib/platform/format";
import { pinnedDay } from "./pipeline";
import { hasDatabase, run } from "./runtime";

/** `live` is false on the fixtures, which nothing can be written to. */
export type InvoicesData = { invoices: InvoiceRecord[]; todayIso: string; live: boolean };

const stored = cache(() => run(loadInvoices()));

export async function invoicesData(today?: string): Promise<InvoicesData> {
  const todayIso = pinnedDay(today) ?? istDate(new Date());
  if (pinnedDay(today) || !hasDatabase()) return { invoices: lumenInvoices(todayIso), todayIso, live: false };
  return { invoices: await stored(), todayIso, live: true };
}

/** What New invoice can bill; nothing on the fixtures. */
export const toBillData = async (data: InvoicesData): Promise<ProjectToBill[]> => (data.live ? run(loadToBill(data.invoices)) : []);

export type Books = ProjectInvoices & { live: boolean };

const storedBooks = cache((projectId: string) => run(loadProjectInvoices(projectId)));

/** One project's invoices and what surrounds them, or null when there are none to show. */
export async function projectBooks(projectId: string, today?: string): Promise<Books | null> {
  const todayIso = pinnedDay(today) ?? istDate(new Date());
  if (pinnedDay(today) || !hasDatabase()) {
    const books = lumenBooks(todayIso);
    return books.toBill.id === projectId ? { ...books, live: false } : null;
  }
  const books = await storedBooks(projectId);
  return books && { ...books, live: true };
}

/**
 * What a client may see of their project's money: what has been issued to them, newest first, and the payments still to
 * come. A draft is left out, so the payment it bills counts as still to come.
 */
export async function clientBooks(projectId: string, today?: string) {
  const books = await projectBooks(projectId, today);
  if (!books) return null;
  const { agreed, toBill, billing, todayIso } = books;
  const invoices = books.invoices.filter((i) => i.number !== null);
  return {
    invoices,
    toCome: agreed ? billables(agreed, liveOf(invoices)) : toBill.billables,
    project: { name: books.live ? toBill.name : toBill.summary, clientName: toBill.clientName, contactEmail: toBill.contactEmail },
    billing: billing.details,
    todayIso,
  };
}

const projectOf = cache((invoiceId: number) => run(projectOfInvoice(invoiceId)));

/** Invoice `id` from the URL with its project's books, or null. */
export async function invoiceBooks(id: string, today?: string): Promise<{ invoice: InvoiceRecord; books: Books } | null> {
  if (!/^\d{1,9}$/.test(id)) return null;
  const fixtures = Boolean(pinnedDay(today)) || !hasDatabase();
  const projectId = fixtures ? lumenBooks(istDate(new Date())).toBill.id : await projectOf(Number(id));
  const books = projectId ? await projectBooks(projectId, today) : null;
  const invoice = books?.invoices.find((i) => i.id === Number(id));
  return books && invoice ? { invoice, books } : null;
}

export type BusinessData = Awaited<ReturnType<typeof loadStoredBusiness>>;
const loadStoredBusiness = () => run(loadBusiness());

/** Our details for Settings; null without a database, which is where they live. */
export const businessData = async (): Promise<BusinessData | null> => (hasDatabase() ? loadStoredBusiness() : null);
