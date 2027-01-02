"use client";

// The project at a glance, as Linear has it: one column that says how it is going, and beside it the facts about the project,
// each of which can be pressed. What there is to do is Work, what was said is Activity, and neither is repeated here.
import Link from "next/link";
import { Button } from "@/components/platform/button";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { agoWords, daysBetween, firstName, shortDate } from "@/lib/platform/format";
import { cn } from "@/lib/utils";
import { healthWord, STALE_DAYS } from "@/lib/work/plan";
import { Body, Panel } from "./panel";
import { useProject } from "./project-provider";
import { Properties } from "./properties";
import { Resources } from "./resources";
import { Road } from "./road";
import { Words } from "./words";

export function Overview() {
  const { overview, liveIso } = useProject();
  return (
    <Body>
      <div className="grid items-start gap-x-10 gap-y-6 pt-2 lg:grid-cols-[minmax(0,1fr)_304px]">
        <div className="flex min-w-0 flex-col gap-2.5">
          <h2 className="mb-4 max-w-[24ch] text-balance text-[30px] font-semibold leading-[1.1] tracking-[-0.045em] text-ink max-md:text-[24px]">{overview.headline}</h2>
          <ToDo />
          <Standing />
          {overview.phases.length > 0 && liveIso && <Road />}
          <Panel title="Resources">
            <Resources most={5} />
          </Panel>
        </div>
        <Properties />
      </div>
    </Body>
  );
}

const tile = "flex min-w-0 flex-col rounded-2xl bg-overlay p-4 text-[13px]";

/** How much is waiting, and the first of it. The rest, with its buttons, is in Work. */
function ToDo() {
  const { overview, href } = useProject();
  const sides = [
    { n: overview.onUs.length, title: `${overview.onUs.length} things need us`, one: "Needs us", first: overview.onUs[0] },
    { n: overview.onClient.length, title: `${overview.onClient.length} things wait on ${overview.shortName}`, one: `Waiting on ${overview.shortName}`, first: overview.onClient[0] },
  ].filter((s) => s.n > 0);
  if (!sides.length) return null;
  return (
    <div className={cn("grid gap-2.5", sides.length > 1 && "sm:grid-cols-2")}>
      {sides.map((s) => (
        <Link key={s.title} href={href("calendar")} className={cn(tile, "transition-colors duration-150 hover:bg-raised hover:duration-0")}>
          <span className="flex items-center gap-2.5 font-medium text-ink">
            <StatusGlyph state={s.first!.glyph} />
            {/* one thing is named, and more are counted */}
            <span className="truncate">{s.n === 1 ? s.first!.title : s.title}</span>
          </span>
          <span className="mt-1 truncate pl-6 text-faint">{s.n === 1 ? s.one : `${s.first!.title}, and ${s.n - 1} more`}</span>
        </Link>
      ))}
    </div>
  );
}

/** How we last told the client it was going, and the way to tell them again. Only once there is work to tell them about. */
function Standing() {
  const { update, work, postUpdate, person, todayIso, them } = useProject();
  if (!work && !update) return null;
  // after two weeks the word no longer says how it is
  const old = update && daysBetween(update.iso, todayIso) >= STALE_DAYS;
  return (
    <section className={tile} aria-label="The last update">
      <span className="flex min-h-7 items-center gap-2">
        {update && !old && <StatusGlyph state={update.health} />}
        <span className="font-medium text-ink">{!update ? `${firstName(them.name)} hasn't had an update yet` : old ? `Nothing since ${shortDate(update.iso)}` : healthWord[update.health]}</span>
        {update && !old && <span className="truncate text-faint">{`${person(update.who).name}, ${agoWords(update.iso, todayIso)}`}</span>}
        {work && <span className="ml-auto"><Button hint="U" onClick={postUpdate}>{update ? "Update" : "Write one"}</Button></span>}
      </span>
      {update && <Words text={update.body} className="mt-2 line-clamp-4 text-[14px] leading-5 text-ink-1" />}
    </section>
  );
}
