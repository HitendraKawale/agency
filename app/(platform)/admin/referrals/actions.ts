"use server";

// The crew's writes about referrers (lib/referrals/write.ts). All of it is money, and what is emailed to a referrer takes
// writing to clients as well. Each answers with a result the page can act on, never a throw (lib/server/saved.ts).
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { allowed, allowedToSend } from "@/lib/auth/server";
import { ReferrerDetails } from "@/lib/referrals/details";
import { answerInvite, undoInviteAnswer } from "@/lib/referrals/invite";
import { loadSource } from "@/lib/referrals/load";
import { payoutMethods } from "@/lib/referrals/share";
import { addCost, addReferrer, editReferrer, endReferrer, MAX_COST_LABEL, recordPayout, removeCost, removePayout, resendReferral, tagProject, tellReferrer, untellReferrer } from "@/lib/referrals/write";
import { cut } from "@/lib/requests/body";
import { hasDatabase, run } from "@/lib/server/runtime";
import { NOT_YOURS, notSaved, saved, type Saved } from "@/lib/server/saved";

const fresh = <A>(result: A): A => {
  revalidatePath("/admin", "layout");
  return result;
};
const id = Schema.Number.check(Schema.isInt());

const Add = Schema.Struct({ details: ReferrerDetails });

export async function addReferrerAction(input: unknown): Promise<Saved<{ id: string }>> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Add)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  const add = addReferrer({ ...decoded.value, by }).pipe(Effect.map(({ id }) => ({ id })));
  return fresh(await run(saved(add, { refused: "Someone with that email or client is a referrer already." })));
}

const Edit = Schema.Struct({ id: Schema.String, from: ReferrerDetails, to: ReferrerDetails });

export async function editReferrerAction(input: unknown): Promise<Saved> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Edit)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(editReferrer({ ...decoded.value, by }).pipe(Effect.as({})), { refused: "Another referrer has that email or client, or that client is one they sent us." })));
}

const End = Schema.Struct({ id: Schema.String, ended: Schema.Boolean });

export async function endReferrerAction(input: unknown): Promise<Saved> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(End)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(endReferrer({ ...decoded.value, by }).pipe(Effect.as({})))));
}

/** The Source property's menu, read when it opens. */
export async function sourceAction(projectId: unknown): Promise<Saved<{ current: string | null; referrers: { id: string; name: string }[] }>> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  if (!hasDatabase() || typeof projectId !== "string") return notSaved("Didn't load. Try again.");
  const source = await run(loadSource(projectId).pipe(Effect.catchTag("DbError", (e) => Effect.logError("source not read", e.cause).pipe(Effect.as(null)))));
  return source ? { ok: true, ...source } : notSaved("Didn't load. Try again.");
}

const Tag = Schema.Struct({ projectId: Schema.String, from: Schema.NullOr(Schema.String), to: Schema.NullOr(Schema.String) });

export async function tagProjectAction(input: unknown): Promise<Saved> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Tag)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(tagProject({ ...decoded.value, by }).pipe(Effect.as({})), { refused: "Nobody can refer themselves, and it can't go to someone who has ended." })));
}

const NewCost = Schema.Struct({ invoiceId: id, label: cut(MAX_COST_LABEL), paise: id });

export async function addCostAction(input: unknown): Promise<Saved<{ costId: number }>> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(NewCost)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(addCost({ ...decoded.value, by }).pipe(Effect.map(({ costId }) => ({ costId }))))));
}

const OldCost = Schema.Struct({ costId: id });

export async function removeCostAction(input: unknown): Promise<Saved> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(OldCost)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved("Didn't remove it. Try again.");
  return fresh(await run(saved(removeCost({ ...decoded.value, by }).pipe(Effect.as({})), { refused: "It was already removed." })));
}

const Payout = Schema.Struct({
  referrerId: Schema.String,
  owedPaise: id,
  email: Schema.Boolean,
  paid: Schema.Struct({ paise: id, method: Schema.Literals(payoutMethods), reference: cut(60), onIso: Schema.String }),
});

export async function recordPayoutAction(input: unknown): Promise<Saved<{ payoutId: number }>> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Payout)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  if (decoded.value.email && !(await allowedToSend())) return notSaved(NOT_YOURS);
  const record = recordPayout({ ...decoded.value, by }).pipe(Effect.map(({ payoutId }) => ({ payoutId })));
  return fresh(await run(saved(record, { then: "Check what is owed and record it again." })));
}

const OldPayout = Schema.Struct({ payoutId: id, undo: Schema.Boolean });

export async function removePayoutAction(input: unknown): Promise<Saved> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(OldPayout)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved("Didn't remove it. Try again.");
  const refused = decoded.value.undo ? "Too late to undo. The email has gone." : "It was already removed.";
  return fresh(await run(saved(removePayout({ ...decoded.value, by }).pipe(Effect.as({})), { refused })));
}

const NOT_SENT = "Didn't send. Try again.";
const Tell = Schema.Struct({ referrerId: Schema.String, owedPaise: id });

export async function tellReferrerAction(input: unknown): Promise<Saved<{ auditId: number }>> {
  const by = await allowedToSend();
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Tell)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved(NOT_SENT);
  const tell = tellReferrer({ ...decoded.value, by }).pipe(Effect.map(({ auditId }) => ({ auditId })));
  return fresh(await run(saved(tell, { then: "Check what is owed and when they were last emailed.", refused: NOT_SENT })));
}

const Untell = Schema.Struct({ auditId: id });

export async function untellReferrerAction(input: unknown): Promise<Saved> {
  const by = await allowedToSend();
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Untell)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(untellReferrer({ ...decoded.value, by }).pipe(Effect.as({})), { refused: "Too late to undo. The email has gone." })));
}

const Again = Schema.Struct({ what: Schema.Union([Schema.Struct({ payoutId: id }), Schema.Struct({ auditId: id })]) });

export async function resendReferralAction(input: unknown): Promise<Saved> {
  const by = await allowedToSend();
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Again)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved(NOT_SENT);
  return fresh(await run(saved(resendReferral({ ...decoded.value, by }).pipe(Effect.as({})), { refused: NOT_SENT })));
}

const Answer = Schema.Struct({ id, answer: Schema.Literals(["yes", "no"]) });

/** Say yes or no to someone a referrer invited (lib/referrals/invite.ts). A yes makes them a referrer and emails them 10 s later. */
export async function answerInviteAction(input: unknown): Promise<Saved> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Answer)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(answerInvite({ ...decoded.value, by }).pipe(Effect.as({})), { refused: (reason) => reason })));
}

/** Undo an answer within its 10 seconds. */
export async function undoInviteAnswerAction(input: unknown): Promise<Saved> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Schema.Struct({ id }))(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(undoInviteAnswer({ ...decoded.value, by }).pipe(Effect.as({})), { refused: (reason) => reason })));
}
