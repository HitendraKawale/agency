import type { Metadata } from "next";
import { ChooseForm, ChooseSaid } from "@/components/platform/request/choose-form";
import { Db } from "@/lib/db/db";
import { iconPath } from "@/lib/icons/store";
import { firstName } from "@/lib/platform/format";
import { MAX_NAME, readChoice, type Choice } from "@/lib/requests/choose";
import { hasDatabase, run } from "@/lib/server/runtime";
import { Effect } from "effect";

export const metadata: Metadata = { title: "Your request", robots: { index: false, follow: false } };

type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ pick?: string | string[] }> };

/** What a link that can't be used says (R6). */
function line(choice: Exclude<Choice, { kind: "pick" }>): string {
  if (choice.kind === "bad") return "This link has run out. Reply to our email and we'll sort it.";
  if (choice.kind === "spent") return choice.first ? `You've already answered this one, ${choice.first}. Thanks.` : "You've already answered this one. Thanks.";
  return choice.by ? `${firstName(choice.by)} has already answered this one. The reply is in your inbox.` : "We've already picked this one up. We'll write to you about it.";
}

// /request/<token>: the page a returning client's email opens (lib/jobs/choose.ts). Reading it changes nothing, because
// mail scanners open links; the press does (./actions.ts). `pick` is the tile they tapped in the email.
export default async function RequestChoice({ params, searchParams }: Props) {
  const [{ token }, { pick }] = await Promise.all([params, searchParams]);
  if (!hasDatabase()) return <ChooseSaid line="This link has run out. Reply to our email and we'll sort it." />;
  const choice = await run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      return yield* use((db) => readChoice(db, token, new Date()));
    }).pipe(Effect.catchTag("DbError", () => Effect.succeed<Choice>({ kind: "bad" }))),
  );
  if (choice.kind !== "pick") return <ChooseSaid line={line(choice)} />;
  return (
    <ChooseForm
      token={token}
      first={choice.first}
      wrote={choice.wrote}
      picks={choice.offers.map((o) => ({ id: o.id, name: o.name, icon: iconPath(o.icon) }))}
      picked={typeof pick === "string" ? pick : ""}
      max={MAX_NAME}
    />
  );
}
