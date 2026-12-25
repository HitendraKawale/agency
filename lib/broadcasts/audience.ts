// Who a broadcast goes to. Pure: the page counts people with it and the send checks the same answer again.
export const audiences = ["clients", "referrers", "everyone"] as const;
export type Audience = (typeof audiences)[number];
export const audienceLabel: Record<Audience, string> = { clients: "Clients", referrers: "Referrers", everyone: "Clients and referrers" };

/** Someone we could write to. `email` is lowercase; `of` is their company, when that isn't their own name. */
export type Person = { email: string; name: string; of: string | null; as: "client" | "referrer" };
/** Everyone we could write to, and the addresses that asked us not to. */
export type Lists = { clients: Person[]; referrers: Person[]; left: string[] };

/** One person for each address. Someone who is both is a client. */
export function peopleIn(audience: Audience, lists: Lists): { people: Person[]; left: Person[] } {
  const all = [...(audience === "referrers" ? [] : lists.clients), ...(audience === "clients" ? [] : lists.referrers)];
  const each = new Map<string, Person>();
  for (const p of all) if (!each.has(p.email)) each.set(p.email, p);
  const left = new Set(lists.left);
  const everyone = [...each.values()];
  return { people: everyone.filter((p) => !left.has(p.email)), left: everyone.filter((p) => left.has(p.email)) };
}

export const peopleCount = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

/** Broadcasts go in small lots behind every other email: Resend's free plan sends 100 a day, and receipts, invoices and proposals need theirs. */
export const PER_TICK = 5;
export const PER_DAY = 60;

/** How long `n` of them take, at best; null when they all go at once. */
export function takes(n: number): string | null {
  if (n > PER_DAY) return `${PER_DAY} go out a day, so it takes ${Math.ceil(n / PER_DAY)} days.`;
  if (n > PER_TICK) return `They go out over about ${Math.ceil(n / PER_TICK)} minutes.`;
  return null;
}

/** "Tue 16 Dec, 09:30", on the India clock. */
export function whenLabel(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("weekday")} ${get("day")} ${get("month")}, ${get("hour")}:${get("minute")}`;
}
