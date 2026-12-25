// The end of a project: a letter, a link to the handover doc, what we delivered, the client's referral link and the words
// they let us quote. Pure: the forms, both sides' pages, the emails and the server read what each thing says from here.
import { shortDate } from "@/lib/platform/format";
import type { LifecycleEntry } from "@/lib/platform/lifecycle";
import { allApproved, type Mailed, type Work } from "@/lib/work/plan";

/** Something we delivered, by its link. */
export type FileLink = { id: number; phaseId: string | null; label: string; url: string };

/** none: no words yet. draft: only the crew has them. asked: the client has them and hasn't answered. declined: they said no, and the words are gone. */
export type QuoteState = "none" | "draft" | "asked" | "approved" | "declined";
export type Quote = {
  words: string;
  name: string;
  role: string;
  state: QuoteState;
  /** the day they were asked, approved it or said no */
  onIso: string | null;
  /** the last email that was only about it */
  mailed: Mailed;
  /** they were asked or reminded today, which is all a day allows */
  today: boolean;
};

export type Handover = {
  letter: string;
  docUrl: string | null;
  /** null while it is a draft */
  sentIso: string | null;
  /** who sent it */
  by: { name: string; initials: string } | null;
  openedIso: string | null;
  mailed: Mailed;
  quote: Quote;
  rev: number;
};

export type QuoteFields = { quote: string; quoteName: string; quoteRole: string };
export type HandoverFields = { letter: string; docUrl: string } & QuoteFields;
export type FileFields = { label: string; url: string; phaseId: string | null };

export const MAX_LETTER = 4000;
export const MAX_QUOTE = 400;
export const MAX_NAME = 80;
export const MAX_FILE_LABEL = 80;
export const MAX_URL = 2000;

/** What the Client page has about the end of a stored project. `ready` is whether there is something to hand over yet. */
export type HandoverFacts = { ready: boolean; handover: Handover | null };

/** What a press on the Client page does about the handover. */
export type HandoverPress = "write" | "resend" | "remind" | "quote";

/** There is something to hand over once every phase is approved, or the project is live. */
export const isReady = (work: Work | null, launchedIso: string | null, todayIso: string): boolean => (work !== null && allApproved(work)) || (launchedIso !== null && launchedIso <= todayIso);

/** `text` as a web address we can link to, or null. Only https, since it is a client who opens it. */
export function webAddress(text: string): string | null {
  const url = text.trim();
  if (url.length > MAX_URL || /\s/.test(url) || !URL.canParse(url)) return null;
  const { protocol, hostname, username, password, href } = new URL(url);
  return protocol === "https:" && hostname.includes(".") && !username && !password ? href : null;
}

/** "github.com": where a link goes, beside its name. */
export const hostOf = (url: string): string => (URL.canParse(url) ? new URL(url).hostname.replace(/^www\./, "") : "");

const NOT_A_LINK = "Paste a link that starts with https://";

/** Why the words can't be shown to the client as they are, or null. */
export function quoteProblem(f: QuoteFields): string | null {
  if (!f.quote.trim()) return "Write the words.";
  if (f.quote.trim().length > MAX_QUOTE) return `Keep the words to ${MAX_QUOTE} characters.`;
  if (!f.quoteName.trim()) return "Say whose words they are.";
  if (f.quoteName.trim().length > MAX_NAME || f.quoteRole.trim().length > MAX_NAME) return `Keep the name and role to ${MAX_NAME} characters.`;
  return null;
}

/** Why a handover can't be kept, or with `send` sent, as it is. The form and the server both ask. */
export function handoverProblem(f: HandoverFields, send: boolean): string | null {
  if (send && !f.letter.trim()) return "Write the letter.";
  if (f.letter.trim().length > MAX_LETTER) return `Keep the letter to ${MAX_LETTER} characters.`;
  if (f.docUrl.trim() && !webAddress(f.docUrl)) return NOT_A_LINK;
  // the quote can be left out, and asked for later
  return f.quote.trim() ? quoteProblem(f) : null;
}

export function fileProblem(f: Pick<FileFields, "label" | "url">): string | null {
  if (!f.label.trim()) return "Give it a name.";
  if (f.label.trim().length > MAX_FILE_LABEL) return `Keep the name to ${MAX_FILE_LABEL} characters.`;
  return webAddress(f.url) ? null : NOT_A_LINK;
}

/** What the letter starts as. It says only what is true of any project. */
export const starterLetter = (them: string, title: string): string =>
  `Hi ${them},\n\nThank you for working with us on ${title}. Your handover is on your project page, and it stays there.\n\nIf something needs a change, reply to this and it comes to me.`;

/** Files under their phases, the latest phase first, after what belongs to the whole project. */
export function filesByPhase(files: readonly FileLink[], phases: readonly { id: string; name: string }[]): { id: string; name: string; files: FileLink[] }[] {
  const known = new Set(phases.map((p) => p.id));
  const whole = { id: "", name: phases.length ? "The whole project" : "Everything", files: files.filter((f) => f.phaseId === null || !known.has(f.phaseId)) };
  return [whole, ...[...phases].reverse().map((p) => ({ id: p.id, name: p.name, files: files.filter((f) => f.phaseId === p.id) }))].filter((g) => g.files.length > 0);
}

export const fileCount = (n: number) => `${n} ${n === 1 ? "file" : "files"}`;

/** Where the quote stands, to the crew. */
export function quoteLine(q: Quote, them: string, sent: boolean): string {
  const on = q.onIso ? ` ${shortDate(q.onIso)}` : "";
  switch (q.state) {
    case "none":
      return sent ? "Not asked" : "Goes with the letter, if you write one";
    case "draft":
      return sent ? `Draft, ${them} hasn't been asked` : "Goes with the letter";
    case "asked":
      return q.mailed === "failed" ? `${them} hasn't been told. The email didn't send` : `Waiting for ${them} since${on}`;
    case "approved":
      return `${them} approved it${on}`;
    case "declined":
      return `${them} said no${on}`;
  }
}

/** The lifecycle with its tenth step as far as the handover has got; `finished` is every phase approved. `them` is the client's first name, or null to say "you". A paused project keeps the pause's own step. */
export function withHandover(entries: LifecycleEntry[], h: { sentIso: string | null; openedIso: string | null; finished: boolean; paused: boolean }, them: string | null): LifecycleEntry[] {
  if (!h.sentIso && (!h.finished || h.paused)) return entries;
  const sent = h.sentIso;
  return entries.map((e): LifecycleEntry => {
    if (e.id === "handover") {
      if (!sent) return { ...e, state: "now", glyph: "active", fact: them ? `The work is done. ${them}'s letter is next` : "The work is done. We're putting your handover together" };
      return { ...e, state: "done", glyph: "done", fact: them ? (h.openedIso ? `Sent, and ${them} opened it ${shortDate(h.openedIso)}` : `Sent to ${them}`) : "Your letter, your files and your referral link", dateIso: sent };
    }
    return e.state === "now" && !h.paused ? { ...e, state: "done", glyph: "done" } : e;
  });
}
