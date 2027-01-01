"use client";

import Link from "next/link";
import { useProject } from "@/components/platform/projects/project-provider";
import { Ahead, Count, Countdown, Cover, Now, Paid, Recent, tile } from "@/components/platform/projects/overview";
import { Body } from "@/components/platform/projects/panel";
import { Signature } from "@/components/platform/proposal/signature";
import { greeting, needLine } from "@/lib/platform/desk";
import { daysBetween, firstName, shortDate } from "@/lib/platform/format";
import { cn } from "@/lib/utils";
import { YourTurn } from "./turn";

const press = "transition-colors duration-150 hover:bg-raised hover:duration-0";

/** The client's first page: hello, what needs them, and a look into every section. The crew's Overview, told to the person it is for. */
export function ClientHome({ hour }: { hour: number }) {
  const { overview, facts, agreedIso, liveIso, todayIso, money, turns, lead, them, record } = useProject();
  const left = liveIso ? daysBetween(todayIso, liveIso) : null;
  const where =
    left !== null
      ? `${left > 0 ? `You go live in ${left} ${left === 1 ? "day" : "days"}` : "You're live"}. ${needLine(turns.length, turns.length && left > 0 ? " first" : "")}`
      : turns.length
        ? needLine(turns.length)
        : record?.signed
          ? "It's signed. We take it from here."
          : `${lead ? `${lead.name} has` : "We have"} the next move.`;
  return (
    <Body>
      <h1 className="mb-8 mt-3 text-[44px] font-semibold leading-[1.02] tracking-[-0.05em] text-ink max-md:mb-6 max-md:text-[32px]">
        {greeting(hour)}, {firstName(them.name)}. <span className="block text-balance text-ink-3">{where}</span>
      </h1>
      <div className="grid grid-flow-dense auto-rows-[minmax(172px,auto)] grid-cols-2 gap-2.5 lg:grid-cols-4">
        <YourTurn />
        {liveIso && <Countdown />}
        <WhoIsOnIt />
        {overview.phases.length > 0 && <Now />}
        {record?.signed && <Agreed />}
        {/* the contract waiting for them says it already */}
        {(facts.shot || !turns.some((t) => t.kind === "sign")) && <Cover />}
        {money && <Paid />}
        {agreedIso && <Ahead />}
        {/* in this order the two small ones stack between the tall ones */}
        {facts.site && <Count of="visits" title="Visits" />}
        <Recent />
        {facts.site && <Problems />}
      </div>
    </Body>
  );
}

/** Who answers them, by face. Press it and write. */
function WhoIsOnIt() {
  const { team, person, lead, write, liveIso, record } = useProject();
  const wide = !liveIso && !record?.signed;
  const others = team.slice(1).map((id) => person(id).name);
  return (
    <button type="button" onClick={() => write({ title: `Write to ${lead?.name ?? "us"}`, placeholder: "Tell us something, or ask" })} className={cn("group/who relative isolate flex min-w-0 flex-col items-start overflow-hidden rounded-2xl bg-overlay p-4 text-left text-[13px]", press, wide && "col-span-2")}>
      <span className="relative z-[1] font-medium text-ink">{lead ? `${lead.name} answers you` : "Write to us"}</span>
      {others.length > 0 && <span className="relative z-[1] text-faint">with {others.join(" and ")}</span>}
      <span className={cn("absolute inset-x-0 bottom-0 flex justify-center px-2", wide ? "h-full justify-end pr-6" : "h-[62%]")} aria-hidden>
        {team.map((id, i) => {
          const p = person(id);
          // eslint-disable-next-line @next/next/no-img-element -- a portrait from our own folder
          return p.photo && <img key={id} src={p.photo} alt="" width={596} height={684} className={cn("-mx-3 h-full min-w-0 max-w-[150px] flex-1 object-cover object-top mix-blend-lighten transition-[filter] duration-300", i === 0 ? "brightness-125" : "brightness-75 group-hover/who:brightness-110")} />;
        })}
      </span>
    </button>
  );
}

/** What they agreed to, and the hand they agreed with. */
function Agreed() {
  const { href, record, overview } = useProject();
  const signed = record?.signed;
  return (
    <Link href={href("contract")} className={cn(tile, press, !overview.phases.length && "col-span-2")}>
      <span className="font-medium text-ink">Contract</span>
      <span className="text-faint">{signed && `You signed version ${signed.version} on ${shortDate(signed.dayIso)}`}</span>
      {signed && (
        <span className="mt-auto block max-w-[240px] opacity-80">
          <Signature path={signed.signature} label={`${signed.signerName}'s signature`} />
        </span>
      )}
    </Link>
  );
}

function Problems() {
  const { href, problems } = useProject();
  const open = problems.filter((p) => p.state === "open");
  const fixed = problems.length - open.length;
  return (
    <Link href={href("site")} className={cn(tile, press)}>
      <span className="flex justify-between gap-3">
        <span className="font-medium text-ink">Problems</span>
        {fixed > 0 && <span className="text-faint">{fixed} fixed</span>}
      </span>
      <span className="mt-3 text-[34px] font-semibold leading-none tracking-[-0.045em] tabular-nums text-ink">{open.length}</span>
      <span className="mt-auto line-clamp-2 text-pretty text-faint">{open[0] ? open[0].title : "None that we know of"}</span>
    </Link>
  );
}
