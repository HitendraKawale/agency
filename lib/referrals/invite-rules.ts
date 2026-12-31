// What an invite to refer people is, and the checks the page and the server share (lib/referrals/invite.ts writes them). Pure.
import { EMAIL } from "@/lib/requests/body";

/** How many invites a referrer may have waiting at once, so the form can't send us a list. */
export const MAX_WAITING = 3;
export const inviteKey = (id: number) => `referral-invite:${id}`;

export type InviteAnswer = "yes" | "no";
/** An invite as the referrer sees it on their home. */
export type SentInvite = { id: number; name: string; atIso: string; answer: InviteAnswer | null };

/** What the referrer typed; the same checks on the page and the server. Null when it can be sent. */
export function wrongInvite(d: { name: string; email: string; note: string }): string | null {
  if (!d.name.trim()) return "Who is it? Type their name.";
  if (!EMAIL.test(d.email.trim())) return "That doesn't look like an email.";
  if (d.name.trim().length > 80 || d.email.trim().length > 120 || d.note.trim().length > 300) return "That's longer than we can keep. Shorten it.";
  return null;
}

