"use client";

// The client's first page. Each fact is here once and in one place: what needs them, with its answer, then what they asked us;
// the site, to open it or say it is broken; the road to launch; what happened; and the money. A tile that only repeats one of
// these doesn't belong here, and neither does one there is nothing to do with.
import Link from "next/link";
import { Button, ButtonLink } from "@/components/platform/button";
import { useProject } from "@/components/platform/projects/project-provider";
import { Paid, Recent } from "@/components/platform/projects/overview";
import { Body } from "@/components/platform/projects/panel";
import { Road } from "@/components/platform/projects/road";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { ABOUT_CONTRACT, CONTRACT, greeting } from "@/lib/platform/desk";
import { agoLabel, firstName, shortDate } from "@/lib/platform/format";
import { stepWord } from "@/lib/platform/pipeline";
import { unmarked } from "@/lib/platform/words";
import { eveningOf } from "@/lib/requests/promise";
import { cn } from "@/lib/utils";
import { NeedsYou } from "./turn";

export function ClientHome({ hour }: { hour: number }) {
  const { facts, money, me, person, handover, row, address, liveIso, overview } = useProject();
  // once it is over, or held, that is what there is to say; while it is on, the page says the rest
  const over = facts.cared || (handover && row.step === "closed") ? "It's done, and everything here stays yours." : facts.stopped ? `It's ${stepWord(row).toLowerCase()}. Reply to any of our emails and it reaches us.` : row.step === "paused" ? "It's paused until we hear from you." : null;
  const site = Boolean(address || facts.shot || facts.cared);
  const road = overview.phases.length > 0 && Boolean(liveIso);
  return (
    <Body>
      <h1 className="mb-6 mt-3 text-[28px] font-semibold leading-[1.15] tracking-[-0.04em] text-ink max-md:mb-5 max-md:text-[24px]">
        {greeting(hour)}, {firstName(person(me).name)}.{over && <span className="block text-pretty text-ink-3">{over}</span>}
      </h1>
      <div className="flex flex-col gap-2.5 lg:grid lg:grid-cols-12">
        <div className={cn("flex min-w-0 flex-col gap-2.5", site ? "lg:col-span-7" : "lg:col-span-12")}>
          <NeedsYou />
          <YouAsked />
        </div>
        {site && <TheSite />}
        {road && <Road className="lg:col-span-12" />}
        <div className={cn("flex min-w-0 flex-col gap-2.5", money ? "lg:col-span-7" : "lg:col-span-12")}>
          {handover && <HandedOver />}
          <Recent className="flex-1" />
        </div>
        {money && <Paid className="lg:col-span-5" />}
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
    ...open.filter((d) => !d.broken).map((d) => ({ id: d.id, text: unmarked(d.text.trim()) || "What you sent", glyph: "waiting" as const, at: `${has} Asked ${agoLabel(d.iso, todayIso).toLowerCase()}.`, to: d.about?.startsWith(CONTRACT) ? `${href("contract")}?part=${encodeURIComponent(d.about.slice(ABOUT_CONTRACT.length))}` : href("activity") })),
  ];
  if (!rows.length) return null;
  return (
    <section className="rounded-2xl bg-overlay p-2 text-[13px]" aria-label="You asked">
      <h2 className="px-3 pb-1 pt-2.5 font-medium text-faint">You asked</h2>
      <ul>
        {rows.slice(0, 3).map((r) => (
          <li key={r.id}>
            <Link href={r.to} className="flex min-h-[52px] items-start gap-3 rounded-xl px-3 py-2 transition-colors duration-150 hover:bg-raised hover:duration-0">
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
      {rows.length > 3 && <Link href={href("activity")} className="block px-3 py-2 text-faint hover:text-ink">{`And ${rows.length - 3} more`}</Link>}
    </section>
  );
}

/** The site as it is now. Press it to open it, and say so here when something on it is wrong. */
function TheSite() {
  const { facts, address, write, writes } = useProject();
  const url = address ? (address.startsWith("http") ? address : `https://${address}`) : null;
  const host = address?.replace(/^https?:\/\/|\/$/g, "");
  const shot = facts.shot && (
    // eslint-disable-next-line @next/next/no-img-element -- a screenshot, shown as it is
    <img src={facts.shot.src} alt={facts.shot.alt} width={1200} height={720} className="size-full object-cover object-top transition-transform duration-500 ease-expo group-hover/site:scale-[1.015] motion-reduce:transition-none" />
  );
  return (
    <section className="flex min-w-0 flex-col overflow-hidden rounded-2xl bg-overlay lg:col-span-5 lg:self-start" aria-label="Your site">
      {shot && (url ? <a href={url} target="_blank" rel="noreferrer" tabIndex={-1} aria-hidden className="group/site relative block aspect-[5/3] overflow-hidden"><span className="absolute inset-0">{shot}</span></a> : <span className="relative block aspect-[5/3] overflow-hidden"><span className="absolute inset-0">{shot}</span></span>)}
      <div className={cn("flex flex-wrap items-center justify-between gap-x-4 gap-y-3 p-4 text-[13px]", !shot && "flex-1 flex-col items-start!")}>
        <span className="min-w-0">
          <span className={cn("block truncate font-medium text-ink", !shot && "text-[20px] tracking-[-0.03em]")}>{host ?? "Your site"}</span>
          <span className="block text-faint">{facts.site?.stage === "Staging" ? "Only people with the address can see it" : facts.site?.stage}</span>
        </span>
        <span className="flex gap-2">
          {writes && <Button size="md" onClick={() => write({ title: "What's broken?", about: null, broken: true, placeholder: "" })}>Something&apos;s broken</Button>}
          {url && <ButtonLink size="md" href={url} target="_blank" rel="noreferrer">Open</ButtonLink>}
        </span>
      </div>
    </section>
  );
}

/** The letter at the end, and the quote it may ask for. */
function HandedOver() {
  const { handover, row } = useProject();
  return (
    <Link href={`/c/${row.id}/handover`} className="flex items-center justify-between gap-4 rounded-2xl bg-overlay p-4 text-[13px] transition-colors duration-150 hover:bg-raised hover:duration-0">
      <span className="min-w-0">
        <span className="block font-medium text-ink">{handover!.asks ? "Can we quote you?" : "Our letter, and everything that goes with it"}</span>
        <span className="block text-faint">{`Handover, ${shortDate(handover!.iso)}`}</span>
      </span>
      <StatusGlyph state={handover!.asks ? "waiting" : "done"} />
    </Link>
  );
}
