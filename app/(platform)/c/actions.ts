"use server";

// A referrer asks, from their home in /c, for someone to refer people too (lib/referrals/invite.ts). Only a signed-in
// referrer can; the crew answers in /admin/referrals.
import { Schema } from "effect";
import { revalidatePath } from "next/cache";
import { requireViewer } from "@/lib/auth/server";
import { askInvite } from "@/lib/referrals/invite";
import { cut } from "@/lib/requests/body";
import { hasDatabase, run } from "@/lib/server/runtime";
import { notSaved, saved, type Saved } from "@/lib/server/saved";

const Inviting = Schema.Struct({ name: cut(80), email: cut(120), note: cut(300) });

export async function inviteAction(input: unknown): Promise<Saved> {
  const me = await requireViewer("/c");
  const decoded = Schema.decodeUnknownExit(Inviting)(input);
  if (me.kind !== "client" || !me.referrerId || !hasDatabase() || decoded._tag === "Failure") return notSaved();
  const result = await run(saved(askInvite({ referrerId: me.referrerId, ...decoded.value }), { refused: (reason) => reason }));
  revalidatePath("/c");
  revalidatePath("/admin/referrals");
  return result;
}
