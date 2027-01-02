"use client";

import Link from "next/link";
import { useProject } from "@/components/platform/projects/project-provider";
import { stepWord } from "@/lib/platform/pipeline";
import { Ahead, Count, Countdown, Cover, Now, Paid, Recent, tile } from "@/components/platform/projects/overview";
import { Body } from "@/components/platform/projects/panel";
import { Signature } from "@/components/platform/proposal/signature";
import { greeting, needLine } from "@/lib/platform/desk";
import { agoLabel, daysBetween, firstName, shortDate } from "@/lib/platform/format";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { eveningOf } from "@/lib/requests/promise";
import { cn } from "@/lib/utils";
import { YourTurn } from "./turn";

const press = "transition-colors duration-150 hover:bg-raised hover:duration-0";

/** The client's first page: hello, what needs them, and a look into every section. The crew's Overview, told to the person it is for. */
export function ClientHome({ hour }: { hour: number }) {
  const { overview, facts, agreedIso, liveIso, todayIso, money, turns, lead, me, person, record, handover, row } = useProject();
  const left = liveIso ? daysBetween(todayIso, liveIso) : null;
  // once it is over, or held, that is what there is to say
  const held = facts.cared ? `It's done, and everything here stays yours. ${turns.length ? needLine(turns.length) : "If something breaks, tell us here."}` : handover && row.step === "closed" ? "It's done, and everything here stays yours." : `It's ${stepWord(row).toLowerCase()}. ${turns.length ? needLine(turns.length) : "Reply to any of our emails and it reaches us."}`;
  const over = facts.stopped ? held : row.step === "paused" ? "It's paused until we hear from you." : null;
  const where =
    over ?? (left !== null
      ? `${left > 0 ? `You go live in ${left} ${left === 1 ? "day" : "days"}` : "You're live"}. ${needLine(turns.length, turns.length && left > 0 ? " first" : "")}`
      : turns.length
        ? needLine(turns.length)
        : record?.signed
          ? "It's signed. We take it from here."
          : `${lead ? `${lead.name} has` : "We have"} the next move.`);
  // the small tiles stack beside the history, which has the rest of the calendar's row
  const visits = Boolean(facts.site?.days.length);
  const small = [visits, Boolean(handover), Boolean(facts.site && (visits || record?.signed))].filter(Boolean).length;
  const alone = small === 1 ? "lg:row-span-2" : undefined;
  return (
    <Body>
      <h1 className="mb-8 mt-3 text-[44px] font-semibold leading-[1.02] tracking-[-0.05em] text-ink max-md:mb-6 max-md:text-[32px]">
        {greeting(hour)}, {firstName(person(me).name)}. <span className="block text-balance text-ink-3">{where}</span>
      </h1>
      <div className="grid grid-flow-dense auto-rows-[minmax(172px,auto)] grid-cols-2 gap-2.5 lg:grid-cols-4">
        <YourTurn />
        <YouAsked />
        {liveIso && <Countdown />}
        <WhoIsOnIt />
        {overview.phases.length > 0 && <Now />}
        {record?.signed && <Agreed />}
        {/* the contract waiting for them says it already */}
        {(facts.shot || !turns.some((t) => t.kind === "sign")) && <Cover />}
        {money && <Paid />}
        {agreedIso && <Ahead />}
        {/* in this order the two small ones stack between the tall ones */}
        {visits && <Count of="visits" title="Visits" />}
        {handover && <HandedOver className={alone} />}
        <Recent className={money ? cn("lg:row-span-2", !small && agreedIso && "lg:col-span-3") : undefined} />
        {facts.site && (visits || record?.signed) && <Problems className={alone} />}
      </div>
    </Body>
  );
}

/** What they wrote that isn't settled, and where each has got to, so they never have to ask twice. */
function YouAsked() {
  const { open, problems, lead, href, todayIso } = useProject();
  const has = lead ? `${lead.name} has it.` : "We have it.";
  const rows = [
    ...problems.filter((p) => p.from && p.state === "open").map((p) => ({ id: p.id, text: p.title, glyph: p.blocking ? ("failed" as const) : ("atrisk" as const), at: p.answered ? `${lead?.name ?? "We"} ${lead ? "is" : "are"} on it.` : p.byIso ? (p.byIso < todayIso ? `${has} You should have heard from us by now. We're sorry.` : `${has} You'll hear by ${eveningOf(p.byIso)}.`) : has, to: href("site") })),
    ...open.filter((d) => !d.broken).map((d) => ({ id: d.id, text: d.text.trim() || "What you sent", glyph: "waiting" as const, at: `${has} Asked ${agoLabel(d.iso, todayIso).toLowerCase()}.`, to: href("activity") })),
  ];
  if (!rows.length) return null;
  const more = rows.length - 4;
  return (
    <section className="col-span-2 flex min-w-0 flex-col rounded-2xl bg-overlay p-4 text-[13px] lg:col-span-4" aria-label="You asked">
      <h2 className="font-medium text-ink">You asked</h2>
      <ul className="-mx-2 mt-2 grid gap-x-2.5 gap-y-1 lg:grid-cols-2">
        {rows.slice(0, 4).map((r) => (
          <li key={r.id}>
            <Link href={r.to} className="flex min-h-[52px] items-start gap-3 rounded-lg p-2 transition-colors duration-150 hover:bg-raised hover:duration-0">
              <span className="pt-[3px]">
                <StatusGlyph state={r.glyph} />
              </span>
              <span className="min-w-0">
                <span className="line-clamp-2 text-[14px] font-medium leading-5 text-ink">{r.text}</span>
                <span className="mt-0.5 block text-faint">{r.at}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {more > 0 && <Link href={href("activity")} className="mt-2 text-faint hover:text-ink">{`And ${more} more`}</Link>}
    </section>
  );
}

/** Who answers them, by face. Press it and write. */
function WhoIsOnIt() {
  const { team, person, lead, write, liveIso, record, writes } = useProject();
  const wide = !liveIso && !record?.signed;
  const others = team.slice(1).map((id) => person(id).name);
  return (
    <button type="button" disabled={!writes} onClick={() => write({ title: `Write to ${lead?.name ?? "us"}`, placeholder: "Tell us something, or ask" })} className={cn("group/who relative isolate flex min-w-0 flex-col items-start overflow-hidden rounded-2xl bg-overlay p-4 text-left text-[13px]", writes && press, wide && "col-span-2")}>
      <span className="relative z-[1] font-medium text-ink">{lead ? `${lead.name} answers you` : writes ? "Write to us" : "Blank"}</span>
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
      <span className="text-faint">{signed && `Version ${signed.version}, signed ${shortDate(signed.dayIso)}`}</span>
      {signed && (
        <span className="mt-auto block max-w-[240px] opacity-80">
          <Signature path={signed.signature} label={`${signed.signerName}'s signature`} />
        </span>
      )}
    </Link>
  );
}

/** The letter at the end, and the quote it may ask for. */
function HandedOver({ className }: { className?: string }) {
  const { handover, row } = useProject();
  return (
    <Link href={`/c/${row.id}/handover`} className={cn(tile, press, className)}>
      <span className="font-medium text-ink">Handover</span>
      <span className="text-faint">{`Sent ${shortDate(handover!.iso)}`}</span>
      <span className={cn("mt-auto text-pretty", handover!.asks ? "text-state-attention" : "text-ink-2")}>{handover!.asks ? "Can we quote you?" : "Our letter, and what goes with it"}</span>
    </Link>
  );
}

function Problems({ className }: { className?: string }) {
  const { href, problems } = useProject();
  const open = problems.filter((p) => p.state === "open");
  const fixed = problems.length - open.length;
  return (
    <Link href={href("site")} className={cn(tile, press, className)}>
      <span className="flex justify-between gap-3">
        <span className="font-medium text-ink">Problems</span>
        {fixed > 0 && <span className="text-faint">{fixed} fixed</span>}
      </span>
      <span className="mt-3 text-[34px] font-semibold leading-none tracking-[-0.045em] tabular-nums text-ink">{open.length}</span>
      <span className="mt-auto line-clamp-2 text-pretty text-faint">{open[0] ? open[0].title : "None that we know of"}</span>
    </Link>
  );
}
