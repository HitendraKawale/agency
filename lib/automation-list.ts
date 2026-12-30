// What can run by itself, by name, for the server and for Settings. lib/automations.ts reads and changes them.
export const automations = ["returning", "updates", "chase", "invoices", "costs"] as const;
export type Automation = (typeof automations)[number];

export const automationLabel: Record<Automation, { name: string; does: string }> = {
  returning: { name: "Ask returning clients", does: "When a request comes from an email we know, asks them which of their projects it is for, or what to call a new one" },
  updates: { name: "Update emails", does: "What moved on their project, Tuesday and Friday at 09:00" },
  chase: { name: "Pause quiet projects", does: "Warns a client on day 23 of waiting on them and pauses the project on day 30. Warns again on days 76 and 89, then closes it on day 90" },
  invoices: { name: "Invoice reminders", does: "The day before an invoice is due, then 3, 10 and 20 days after, until it is paid" },
  costs: { name: "Monthly costs", does: "What hosting and the rest come to, on the 1st at 09:00, for clients who are live" },
};

/** One as Settings shows it: whether it is on, and who last switched it. */
export type AutomationState = { id: Automation; on: boolean; by: string | null; atIso: string | null };
