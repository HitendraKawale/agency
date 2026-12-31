"use server";

// The crew's writes about referrers (lib/referrals/write.ts, credit.ts, join.ts and invite.ts). All of it is money. Each answers with a result the page can act on, never a throw (lib/server/saved.ts).
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { authOrigins } from "@/lib/auth/auth";
import { allowed } from "@/lib/auth/server";
import { istDate } from "@/lib/platform/format";
import { linkProjects, setCut, undoCredit, unlinkProject } from "@/lib/referrals/credit";
import { ReferrerDetails } from "@/lib/referrals/details";
import { answerInvite, undoInviteAnswer } from "@/lib/referrals/invite";
import { emailJoining, joiningLink, joinPath, stopJoiningEmail } from "@/lib/referrals/join";
import { loadSource } from "@/lib/referrals/load";
import { addCost, deleteReferrer, editReferrer, endReferrer, MAX_COST_LABEL, removeCost, startReferrer, tagProject } from "@/lib/referrals/write";
import { cut } from "@/lib/requests/body";
import { hasDatabase, run } from "@/lib/server/runtime";
import { NOT_YOURS, notSaved, saved, type Saved } from "@/lib/server/saved";

const fresh = <A>(result: A): A => {
  revalidatePath("/admin", "layout");
  return result;
};
const id = Schema.Number.check(Schema.isInt());

const percent = Schema.Number.check(Schema.isInt());
const Picked = Schema.Struct({ kind: Schema.Literals(["project", "client"]), id: Schema.String });
const said = (reason: string) => reason;
type Made = { id: string; url: string; untilIso: string };
const urlOf = (linkId: number) => `${authOrigins().baseURL}${joinPath(linkId)}`;

const Start = Schema.Struct({ name: cut(80), past: Schema.Boolean, picks: Schema.Array(Schema.Struct({ kind: Schema.Literals(["project", "client"]), id: Schema.String, pct: percent })) });

/** Add someone by name, with what they brought and their cut of each. Answers with the link they join with. */
export async function startReferrerAction(input: unknown): Promise<Saved<Made>> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Start)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  const start = startReferrer({ ...decoded.value, by }).pipe(Effect.map(({ id, linkId, expiresAt }) => ({ id, url: urlOf(linkId), untilIso: istDate(expiresAt) })));
  return fresh(await run(saved(start, { refused: said })));
}

/** The joining link of someone who hasn't joined: the one that works, or a new one. */
export async function joiningLinkAction(referrerId: unknown): Promise<Saved<Made>> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  if (!hasDatabase() || typeof referrerId !== "string") return notSaved();
  const link = joiningLink({ referrerId, by }).pipe(Effect.map(({ linkId, expiresAt }) => ({ id: referrerId, url: urlOf(linkId), untilIso: istDate(expiresAt) })));
  return fresh(await run(saved(link, { refused: said })));
}

const Mail = Schema.Struct({ referrerId: Schema.String, to: cut(254) });

export async function emailJoiningAction(input: unknown): Promise<Saved<{ key: string }>> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Mail)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved("Didn't send. Try again.");
  return fresh(await run(saved(emailJoining({ ...decoded.value, by }).pipe(Effect.map(({ key }) => ({ key }))), { refused: said })));
}

export async function stopJoiningEmailAction(key: unknown): Promise<Saved> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  if (!hasDatabase() || typeof key !== "string") return notSaved();
  return fresh(await run(saved(stopJoiningEmail(key).pipe(Effect.as({})), { refused: said })));
}

const Link = Schema.Struct({ referrerId: Schema.String, past: Schema.Boolean, picks: Schema.Array(Picked), pct: percent });

export async function linkProjectsAction(input: unknown): Promise<Saved<{ auditIds: number[] }>> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Link)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(linkProjects({ ...decoded.value, by }).pipe(Effect.map(({ auditIds }) => ({ auditIds }))), { refused: said })));
}

const Unlink = Schema.Struct({ referrerId: Schema.String, projectId: Schema.String });

export async function unlinkProjectAction(input: unknown): Promise<Saved<{ auditIds: number[] }>> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Unlink)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(unlinkProject({ ...decoded.value, by }).pipe(Effect.map(({ auditIds }) => ({ auditIds }))), { refused: said })));
}

export async function undoCreditAction(auditIds: unknown): Promise<Saved> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Schema.Array(id))(auditIds);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(undoCredit({ auditIds: decoded.value, by }).pipe(Effect.as({})), { refused: said })));
}

const NewCut = Schema.Struct({ referrerId: Schema.String, projectId: Schema.String, pct: percent });

export async function setCutAction(input: unknown): Promise<Saved> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(NewCut)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(setCut({ ...decoded.value, by }).pipe(Effect.as({})), { refused: said })));
}

export async function deleteReferrerAction(referrerId: unknown): Promise<Saved> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  if (!hasDatabase() || typeof referrerId !== "string") return notSaved();
  return fresh(await run(saved(deleteReferrer({ id: referrerId, by }).pipe(Effect.as({})), { refused: said })));
}

const Edit = Schema.Struct({ id: Schema.String, from: ReferrerDetails, to: ReferrerDetails });

export async function editReferrerAction(input: unknown): Promise<Saved> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Edit)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(editReferrer({ ...decoded.value, by }).pipe(Effect.as({})), { refused: "Another referrer has that email, or it belongs to a client they sent us." })));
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

export async function tagProjectAction(input: unknown): Promise<Saved<{ auditIds: number[] }>> {
  const by = await allowed("money");
  if (!by) return notSaved(NOT_YOURS);
  const decoded = Schema.decodeUnknownExit(Tag)(input);
  if (!hasDatabase() || decoded._tag === "Failure") return notSaved();
  return fresh(await run(saved(tagProject({ ...decoded.value, by }).pipe(Effect.map(({ auditIds }) => ({ auditIds }))), { refused: "Nobody can refer themselves, and it can't go to someone who has ended." })));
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
