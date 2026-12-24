"use server";

// What a client can do with a proposal: ask about it, or accept it. Only the signed-in client can, never the crew
// looking at their page; whether the project is theirs is checked again in lib/proposals/write.ts.
import { Effect, Schema } from "effect";
import { revalidatePath } from "next/cache";
import { requireViewer } from "@/lib/auth/server";
import { plans } from "@/lib/proposals/content";
import { acceptProposal, askAbout } from "@/lib/proposals/write";
import { hasDatabase, run } from "@/lib/server/runtime";
import { notSaved, saved, type Saved } from "@/lib/server/saved";

const fresh = <A>(result: A): A => {
  revalidatePath("/c", "layout");
  revalidatePath("/admin", "layout");
  return result;
};

const Ask = Schema.Struct({ projectId: Schema.String, kind: Schema.Literals(["question", "changes"]), anchor: Schema.NullOr(Schema.String.check(Schema.isMaxLength(120))), body: Schema.String });

const NOT_ASKED = "Didn't send. Try again.";

export async function askAction(input: unknown): Promise<Saved> {
  const me = await requireViewer("/c");
  const decoded = Schema.decodeUnknownExit(Ask)(input);
  if (me.kind !== "client" || !hasDatabase() || decoded._tag === "Failure") return notSaved(NOT_ASKED);
  return fresh(await run(saved(askAbout({ ...decoded.value, email: me.email }).pipe(Effect.as({})), { refused: NOT_ASKED })));
}

const name = Schema.String.check(Schema.isMaxLength(120));
const Accept = Schema.Struct({ projectId: Schema.String, version: Schema.Number, plan: Schema.Literals(plans), signerName: name, company: name, poNumber: Schema.String.check(Schema.isMaxLength(60)), signature: Schema.String });

const NOT_SIGNED = "That didn't go through. Reload the page and try again.";

export async function acceptAction(input: unknown): Promise<Saved> {
  const me = await requireViewer("/c");
  const decoded = Schema.decodeUnknownExit(Accept)(input);
  if (me.kind !== "client" || !hasDatabase() || decoded._tag === "Failure") return notSaved(NOT_SIGNED);
  return fresh(await run(saved(acceptProposal({ ...decoded.value, email: me.email }).pipe(Effect.as({})), { did: "sent a newer version", refused: NOT_SIGNED })));
}
