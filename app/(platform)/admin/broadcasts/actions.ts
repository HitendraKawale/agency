"use server";

// The crew's writes to broadcasts (lib/broadcasts/write.ts). Writing one takes "Write to clients"; sending it to everyone, taking
// that back and sending failed ones again are an admin's.
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { allowed } from "@/lib/auth/server";
import { audiences } from "@/lib/broadcasts/audience";
import { NO_ADDRESS } from "@/lib/broadcasts/body";
import { cancelBroadcast, deleteBroadcast, newBroadcast, retryBroadcast, saveBroadcast, sendBroadcast, testBroadcast } from "@/lib/broadcasts/write";
import { hasDatabase, run } from "@/lib/server/runtime";
import { NOT_YOURS, notSaved, saved, type Saved } from "@/lib/server/saved";

const fresh = <A>(result: A): A => {
  revalidatePath("/admin", "layout");
  return result;
};
const NOT_SENT = "Didn't send. Try again.";
const id = Schema.Number.check(Schema.isInt());

export async function newBroadcastAction(): Promise<Saved<{ id: number }>> {
  const by = await allowed("clients");
  if (!by) return notSaved(NOT_YOURS);
  if (!hasDatabase()) return notSaved();
  return run(saved(newBroadcast({ by }).pipe(Effect.map((b) => ({ id: b.id })))));
}

const Draft = Schema.Struct({ id, rev: id, content: Schema.Struct({ subject: Schema.String, body: Schema.String, audience: Schema.Literals(audiences) }) });

/** Autosave. It doesn't read the page again: the editor already shows what it saved, and typing goes on. */
export async function saveBroadcastAction(input: unknown): Promise<Saved<{ rev: number }>> {
  if (!(await allowed("clients"))) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Draft)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return run(saved(saveBroadcast(decoded.value).pipe(Effect.map(({ rev }) => ({ rev }))), { then: "This is theirs, and your last edit wasn't kept." }));
}

const One = Schema.Struct({ id });
const Seen = Schema.Struct({ id, rev: id });

/** The page goes to the list once it is gone, so this one isn't read again. */
export async function deleteBroadcastAction(input: unknown): Promise<Saved> {
  const by = await allowed("clients");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(One)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved("Didn't delete it. Try again.");
  return run(saved(deleteBroadcast({ ...decoded.value, by }).pipe(Effect.as({})), { refused: "It has been sent since." }));
}

export async function testBroadcastAction(input: unknown): Promise<Saved<{ to: string; already: boolean }>> {
  const by = await allowed("clients");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Seen)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved(NOT_SENT);
  return run(saved(testBroadcast({ ...decoded.value, by }).pipe(Effect.map(({ to, already }) => ({ to, already }))), { then: "Try the test again.", refused: NOT_SENT }));
}

const Send = Schema.Struct({ id, rev: id, seen: Schema.Array(Schema.String).check(Schema.isMaxLength(5000)), atIso: Schema.NullOr(Schema.String) });

export async function sendBroadcastAction(input: unknown): Promise<Saved<{ people: number }>> {
  const by = await allowed("people");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Send)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved(NOT_SENT);
  const { atIso, ...what } = decoded.value;
  const at = atIso === null ? null : new Date(atIso);
  if (at && Number.isNaN(at.getTime())) return notSaved("Pick a day and a time.");
  const send = sendBroadcast({ ...what, at, by }).pipe(Effect.map(({ people }) => ({ people })));
  return fresh(await run(saved(send, { did: "changed it, or who gets it", then: "Look again and send it.", refused: (why) => (why === NO_ADDRESS ? NO_ADDRESS : at ? "It didn't take that. Pick a time in the next 90 days." : NOT_SENT) })));
}

export async function cancelBroadcastAction(input: unknown): Promise<Saved> {
  const by = await allowed("people");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(One)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved("Didn't cancel it. Try again.");
  return fresh(await run(saved(cancelBroadcast({ ...decoded.value, by }).pipe(Effect.as({})), { refused: "Too late. The first ones have gone." })));
}

export async function retryBroadcastAction(input: unknown): Promise<Saved<{ people: number }>> {
  const by = await allowed("people");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(One)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved(NOT_SENT);
  return fresh(await run(saved(retryBroadcast({ ...decoded.value, by }).pipe(Effect.map(({ people }) => ({ people }))), { refused: NOT_SENT })));
}
