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

/** An amount our own sentences carry: ", ₹5,80,000 a month", " at ₹90,000". Typed words need `withoutTypedAmounts`. */
const AMOUNT = /,?(?: (?:at|for|of))? ?₹[\d,]+(?:\.\d+)?(?: a month)?/g;
export const withoutAmounts = (text: string) => text.replace(AMOUNT, "");

// An amount as a person types one: "Rs. 4,50,000", "INR 4.5 lakh", "₹450k", "4-5 lakh", "4,50,000/-", "$5,000". Without a
// currency, lakh, crore and cr make a number money. So do L, k and commas in the Indian places ("4.5L", "4,50,000"), unless
// what it counts comes next: "450k visits" and "a 10 L tank" stay. And so does any long number after a word about money
// ("quoted 45,000"). When it could be either it goes, because a price that is seen can't be unseen.
const GAP = String.raw`[ \t\u00a0\u202f]*`;
const CURRENCY = String.raw`(?:[₹$€£]|(?<![a-z])(?:rupees?|rs\.?|inr|usd|eur|gbp|aed))(?:${GAP}:)?${GAP}`;
const NUMBER = String.raw`\d+(?:,\d+){0,8}(?:\.\d+)?`;
const BIG = String.raw`${GAP}(?:lakhs?|lacs?|crores?|cr)(?![a-z0-9])`;
const SHORT = String.raw`${GAP}(?:[kl]|thousand|million|mn)(?![a-z0-9])`;
const UNIT = String.raw`(?:${BIG}|${SHORT})`;
// the second half of a range, where it can only be money too: "-5,000", " to ₹5,000", " to 5 lakh", " to 600", but not " to 5 people"
const PLAIN = String.raw`(?:\d{3,}(?:\.\d+)?|\d+(?!${GAP}[a-z])|\d+(?= (?:a|per) month))(?![-/.,]?\d)`;
const UP_TO = String.raw`(?:[-–](?:${CURRENCY})?${NUMBER}${UNIT}?|${GAP}(?:[-–]|to)${GAP}(?:${CURRENCY}${NUMBER}${UNIT}?|${NUMBER}${UNIT}|\d+(?:,\d+)+|${PLAIN}))`;
// what a number that isn't money counts, with a word or two before it: "450k visits", "2k more users", "10L-tank"
const COUNTED = String.raw`\+?(?:(?: |-(?=[a-z]))(?:more|new|extra|other|unique|concurrent|simultaneous|organic|active|monthly|daily|weekly|yearly|total|paying|registered|page|web|api|context))*(?: |-(?=[a-z]))(?:farmer|device|window|visit|visitor|view|user|people|person|patient|client|customer|member|subscriber|follower|lead|contact|student|employee|row|record|request|call|message|email|sms|session|signup|download|install|order|booking|appointment|slot|product|item|sku|page|image|photo|video|file|document|word|character|token|line|impression|click|event|hit|search|searche|transaction|seat|unit|piece|step|time|litre|liter|tank|bottle|water|shaped|screen|display|monitor|resolution|footage|pixel|px|run|race|km|metre|meter|hour|minute|second)s?(?![a-z])(?! (?:re)?(?:design|build|shoot|edit|develop|site|app))`;
const NOT_COUNTED = String.raw`(?!(?:(?:[-–]| to )${NUMBER}(?:${SHORT})?)?${COUNTED})`;
const INDIAN = String.raw`\d{1,2}(?:,\d\d){1,6},\d{3}(?:\.\d+)?`;
const BARE = String.raw`(?:${NUMBER}(?:${SHORT})?(?:[-–]| to ))?${NUMBER}${SHORT}\+?${NOT_COUNTED}|(?:${INDIAN}(?:[-–]| to ))?${INDIAN}(?!,?\d)${NOT_COUNTED}`;
const LONG = String.raw`(?:\d{4,}|\d{1,3}(?:,\d{2,3}){1,8})(?:\.\d+)?`;
// a long number near a word about money, or joined to one that is: "the cost will be 45,000", "45k + 20,000 for hosting"; never part of a date, a phone number or an id
const MONEY_WORD = String.raw`(?<![a-z])(?:costs?|costing|price[ds]?|pricing|quot(?:e[ds]?|ing|ations?)|pay(?:s|ing|ments?)?|paid|charg(?:e[ds]?|ing)|budget(?:ed)?|fees?|worth|bill(?:ed|ing)|discount|advance|deposit|retainer)(?![a-z])`;
const SOME = String.raw`${NUMBER}${UNIT}?`;
const ABOUT_MONEY = String.raw`(?<=${MONEY_WORD}[^\d\n.;!?]{0,24}(?:(?<![\d.,])${SOME}[^\d\n.;!?]{1,8}){0,2}|(?<![\d.,\-/a-z])${NUMBER}${UNIT} ?[+&] ?)(?<![\d.,/][-.,/]?|\d[- ])(?!(?:19|20)\d\d(?![\d,]))(?:${LONG}(?:[-–]| to ))?${LONG}(?![-/.,]?\d| \d{4})${NOT_COUNTED}`;
const TYPED = new RegExp(
  String.raw`,?(?: (?:at|for|of))? ?(?:${CURRENCY}${NUMBER}${UNIT}?${UP_TO}?(?:${GAP}/-)?|(?<![\d.,\-/a-z])${NUMBER}(?:(?:[-–]| to )${NUMBER})?(?:${BIG}|${GAP}/-|${GAP}(?:rupees?|inr)(?![a-z0-9])(?!${GAP}(?:\d{3}|\d+,\d))|${GAP}(?:(?:rs|usd|eur|gbp|aed|dollars?|euros?|pounds?)(?![a-z0-9])|[₹$€£])(?![.:]?${GAP}\d))|(?<![\d.,\-/a-z])(?:(?![48]k(?![a-z0-9]))${BARE}|${LONG}(?= (?:a|per) month|/month))|${ABOUT_MONEY})(?: a month| per month|/month)?`,
  "gi",
);
/** For words someone in the crew typed, on their own or inside one of our sentences. A pattern can't catch every way to write a price. */
export const withoutTypedAmounts = (text: string) => text.replace(TYPED, "");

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
