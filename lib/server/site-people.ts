// The crew as the public site shows them: the `crew` table, or the ones in content/people.ts with no database. The pages
// that ask are static, and a save in Settings makes them again (`refreshSite`), so a visitor doesn't wake the database.
import { Effect } from "effect";
import { revalidatePath } from "next/cache";
import { cache } from "react";
import { people, type Person } from "@/content/people";
import { readPeople } from "@/lib/crew/profile";
import { Db } from "@/lib/db/db";
import { hasDatabase, run } from "./runtime";

/** A failure is thrown: a page being made again then keeps its last good copy. */
export const sitePeople = cache(async (): Promise<readonly Person[]> => {
  if (!hasDatabase()) return people.crew.people;
  return run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      return yield* use(readPeople);
    }),
  );
});

/** Make every public page that names the crew again. */
export function refreshSite(): void {
  revalidatePath("/people");
  revalidatePath("/contact");
  // the machine view's home and people pages, and their .md twins
  for (const path of ["/ai/home", "/ai/people", "/md", "/md/people"]) revalidatePath(path);
}
