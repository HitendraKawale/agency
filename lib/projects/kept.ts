// Which projects count. One whose request is spam, or that the crew deleted, is out of every list, total and automatic email
// until it is put back, so a loader of projects asks this rather than writing the rule again.
import { and, isNotNull, isNull, notInArray } from "drizzle-orm";
import type { Database } from "@/lib/db/db";
import { project, request } from "@/lib/db/schema";

type Reader = Pick<Database, "select">;
const spam = (db: Reader) => db.select({ id: request.projectId }).from(request).where(isNotNull(request.spamAt));

export const kept = (db: Reader) => and(isNull(project.deletedAt), notInArray(project.id, spam(db)));
/** The ones the crew deleted, for the Projects page's Deleted filter. */
export const deleted = (db: Reader) => and(isNotNull(project.deletedAt), notInArray(project.id, spam(db)));
