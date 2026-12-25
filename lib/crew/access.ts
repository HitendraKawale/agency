// Who in the crew may do what. An admin may do everything, and admins decide the rest: each member has the abilities an
// admin switched on for them in Settings (lib/crew/people.ts). Pure, so the server that enforces it and the pages that
// leave out what someone can't do read the same rules. The server is the check: every action asks for its ability
// (`allowed`, lib/auth/server.ts), and prices are taken out where the data is read, not where it is drawn.

export const roles = ["admin", "member"] as const;
export type Role = (typeof roles)[number];
export const roleLabel: Record<Role, string> = { admin: "Admin", member: "Member" };

export const abilities = ["projects", "clients", "money"] as const;
export type Ability = (typeof abilities)[number];
export const abilityLabel: Record<Ability, { name: string; does: string }> = {
  projects: { name: "Change projects", does: "Take, assign, pause and close them, and add new ones" },
  clients: { name: "Write to clients", does: "Reply in the Inbox, and open a project to its client" },
  money: { name: "See prices", does: "Proposals, invoices and what each project is worth" },
};

export type Access = { role: Role; can: readonly Ability[] };

export const isAbility = (v: unknown): v is Ability => abilities.includes(v as Ability);
export const isAdmin = (a: Pick<Access, "role">) => a.role === "admin";
/** People are an admin's; anything else is an admin's, or a member's who was given it. */
export const may = (a: Access, what: Ability | "people") => isAdmin(a) || (what !== "people" && a.can.includes(what));

/** Changing the address a client signs in with: whoever does could sign in as that client, so it takes both of what that shows. */
export const mayMoveSignIn = (a: Access) => may(a, "clients") && may(a, "money");

/** What a new member starts with unless the invite says otherwise. */
export const usual: readonly Ability[] = ["projects"];

/** "Admin", or a member's abilities in a line. */
export function accessLine(a: Access): string {
  if (isAdmin(a)) return "Everything, and the crew";
  const names = abilities.filter((x) => a.can.includes(x)).map((x) => abilityLabel[x].name.toLowerCase());
  if (names.length === 0) return "Can look, and write crew notes";
  const line = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return `Can ${line}`;
}

/** An amount our own sentences carry: ", ₹5,80,000 a month", " at ₹90,000". */
const AMOUNT = /,?(?: (?:at|for|of))? ?₹[\d,]+(?:\.\d+)?(?: a month)?/g;
export const withoutAmounts = (text: string) => text.replace(AMOUNT, "");

/** `value` with every amount gone: text loses them, and a number kept under a name ending in Paise becomes 0. For the drawn fixtures. */
export function withoutMoney<T>(value: T): T {
  const strip = (v: unknown, key: string): unknown => {
    if (typeof v === "string") return withoutAmounts(v);
    if (typeof v === "number") return key.endsWith("Paise") ? 0 : v;
    if (Array.isArray(v)) return v.map((x) => strip(x, key));
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, strip(x, k)]));
    return v;
  };
  return strip(value, "") as T;
}
