// Every word on /apply, the form for working here. It is /contact's form with other questions (content/contact.ts). No role
// is open anywhere on the site, so the form asks what someone does instead of offering a list.

export type ApplyField = "name" | "email" | "role" | "links" | "body";
export type ApplyAnswers = Record<ApplyField, string>;
export type ApplyStep = {
  field: ApplyField;
  line: string;
  placeholder: string;
  /** shown when the answer is missing; without it the answer can be left out */
  need?: string;
  /** a longer answer: typed smaller, Shift Return for a new line */
  long?: boolean;
  /** the most it holds, as lib/applications/body.ts cuts it */
  max: number;
};

const first = (name: string) => name.trim().split(/\s+/)[0] ?? "";

export const apply = {
  title: "Join the Crew",
  steps: [
    { field: "name", line: "Hi, who are we speaking with?", placeholder: "Your full name", need: "Your name is needed", max: 80 },
    { field: "email", line: "What's the best email to reach you?", placeholder: "you@example.com", need: "Your email is needed", max: 120 },
    { field: "role", line: "What do you do?", placeholder: "In a few words", need: "What you do is needed", max: 120 },
    { field: "links", line: "Where can we see your work?", placeholder: "Links, if you have any", long: true, max: 1000 },
    { field: "body", line: "What should we know about you?", placeholder: "Something you made, and what you want to make here", need: "A few words are needed", long: true, max: 2000 },
  ] satisfies ApplyStep[],
  /** the last screen, above Send */
  close: (a: ApplyAnswers) => `If we'd like to talk, we'll write to ${a.email.trim()}. Only our crew reads this, and we'll delete it whenever you ask.`,
  sent: (name: string) => (first(name) ? `Thanks, ${first(name)}. We have it.` : "Thanks. We have it."),
  buttons: { next: "Next", send: "Send application", sending: "Sending", back: "Back" },
  hints: { press: "or press", next: "next", newLine: "for a new line" },
  errors: {
    email: "That email looks incomplete",
    limit: "That's a lot from here. Try again later.",
    down: "It didn't send. Write to requests@blankinterfaces.com instead.",
    check: "Our bot check stopped this one. Write to requests@blankinterfaces.com instead.",
  },
} as const;
