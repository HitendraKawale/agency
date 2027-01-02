"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, ButtonLink } from "@/components/platform/button";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { agoLabel, firstName, shortDate } from "@/lib/platform/format";
import { problemGlyph, type SiteFacts } from "@/lib/platform/project";
import { cn } from "@/lib/utils";
import { FixForm, type Fixing } from "@/components/platform/fix-form";
import { eveningOf } from "@/lib/requests/promise";
import { lineHref } from "./activity";
import { Face } from "./face";
import { Body, None, Panel } from "./panel";
import { useProject } from "./project-provider";

const total = (days: SiteFacts["days"], k: "visits" | "errors") => days.reduce((n, d) => n + d[k], 0);

export function Site() {
  const { side, act, facts, history, href, problems, person, yours, lead, todayIso, write, writes } = useProject();
  const site = facts.site;
  const [at, setAt] = useState<number | null>(null);
  const [fixing, setFixing] = useState<(Fixing & { open: boolean; id: string }) | null>(null);
  if (!site) return <Body><None>Visits and problems show here once there is a site to watch.</None></Body>;
  // visits aren't collected for a stored project, so it has its address and its problems
  // and a client isn't shown visits to a site only we and they can see
  const watched = site.days.length > 0 && (side === "crew" || site.stage === "Live");
  const max = Math.max(...site.days.map((d) => d.visits));
  const from = Math.max(...site.sources.map((s) => s.visits));
  const day = at === null ? null : site.days[at]!;
  const open = problems.filter((p) => p.state === "open").length;
  return (
    <Body className="grid gap-2.5">
      {fixing && <FixForm key={fixing.id} about={fixing} open={fixing.open} onOpenChange={(open) => setFixing((f) => f && { ...f, open })} onFix={(note) => act({ kind: "fixed", problem: fixing.id, ...(note && { note }) }, `Telling ${fixing.them} it's fixed`, true)} />}
      <Address />
      {watched && <Panel className={side === "client" ? "order-last" : undefined} title="Visits" note={`${site.stage}, last ${site.days.length} days`}>
        <p className="flex h-8 items-baseline gap-3 text-[22px] font-semibold tracking-[-0.03em] tabular-nums text-ink">
          {day ? day.visits : total(site.days, "visits")}
          <span className="text-[13px] font-normal tracking-normal text-faint">
            {day ? shortDate(day.iso) : ""}
            {day && day.errors > 0 && `, ${day.errors} ${day.errors === 1 ? "error" : "errors"}`}
          </span>
        </p>
        <div className="mt-3 flex h-40 gap-1.5" onPointerLeave={() => setAt(null)}
          role="slider"
          tabIndex={0}
          aria-label={`Visits a day, ${shortDate(site.days[0]!.iso)} to ${shortDate(site.days.at(-1)!.iso)}. Highest ${max}. Arrow keys go through the days`}
          aria-valuemin={1}
          aria-valuemax={site.days.length}
          aria-valuenow={(at ?? site.days.length - 1) + 1}
          aria-valuetext={(({ iso, visits, errors }) => `${shortDate(iso)}, ${visits} visits, ${errors} ${errors === 1 ? "error" : "errors"}`)(site.days[at ?? site.days.length - 1]!)}
          onBlur={() => setAt(null)}
          onKeyDown={(e) => {
            const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
            if (!by) return;
            e.preventDefault();
            setAt(Math.min(site.days.length - 1, Math.max(0, (at ?? site.days.length - 1) + by)));
          }}>
          {site.days.map((d, i) => (
            <span key={d.iso} onPointerEnter={() => setAt(i)} className="flex flex-1 flex-col justify-end gap-1.5">
              {d.errors > 0 && <span className="mx-auto size-1.5 rounded-full bg-state-bad" />}
              <span className={cn("mx-auto w-full max-w-8 rounded-[3px] transition-colors duration-150", (at ?? site.days.length - 1) === i ? "bg-ink" : "bg-ink-4")} style={{ height: `${(d.visits / max) * 86}%` }} />
            </span>
          ))}
        </div>
        <p className="mt-2 flex justify-between text-[12px] text-faint">
          <span>{shortDate(site.days[0]!.iso)}</span>
          <span className="flex items-center gap-2">
            <span className="size-1.5 rounded-full bg-state-bad" />A day with errors
          </span>
          <span>Today</span>
        </p>
      </Panel>}
      <div className={cn("grid gap-2.5", watched && "lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]")}>
        <Panel title="Problems" note={open ? `${open} open` : "None open"}>
          {!watched && problems.length === 0 && <None>{side === "client" ? "Tell us when something breaks and it shows here until it is fixed." : "What they report shows here until you mark it fixed."}</None>}
          <ul>
            {problems.map((p) => (
              <li key={p.id} className="flex gap-3 py-2.5 text-[13px]">
                <span className="pt-[3px]">
                  <StatusGlyph state={problemGlyph(p)} />
                </span>
                <span className="min-w-0 flex-1">
                  {(() => {
                    const said = history.find((c) => (c.says ?? c.id) === p.id);
                    const cls = cn("block font-medium", p.state === "open" ? "text-ink" : "text-ink-2");
                    // one that somebody told us about opens what they wrote
                    return said ? <Link href={lineHref(href("activity"), said)} className={cn(cls, "underline decoration-transparent underline-offset-4 transition-colors duration-150 hover:text-ink hover:decoration-ink-3")}>{p.title}</Link> : <span className={cls}>{p.title}</span>;
                  })()}
                  <span className="mt-0.5 block text-faint">
                    {p.state === "fixed" ? `Fixed. ${(side === "crew" || p.from ? p.note : null) ?? (p.from ? (yours(p.from) ? "You told us." : `${person(p.from).name} told us.`) : "")}` : p.from ? (yours(p.from) ? `${p.answered ? `${lead?.name ?? "We"} ${lead ? "is" : "are"} on it.` : `You told us. ${lead ? `${lead.name} has it.` : ""}${p.byIso && p.byIso >= todayIso ? ` You'll hear by ${eveningOf(p.byIso)}.` : ""}`}` : `${person(p.from).name} told us.${p.blocking ? " Nobody can use the site." : ""}${side === "crew" ? (p.answered ? " Answered, not fixed yet." : p.byIso ? ` They hear by ${eveningOf(p.byIso)}.` : "") : ""}`) : side === "client" ? "We found it." : `Seen ${p.seen === 1 ? "once" : `${p.seen} times`} on ${p.where}`}
                  </span>
                </span>
                <span className="flex h-5 shrink-0 items-center gap-2 text-faint">
                  {agoLabel(p.whenIso, todayIso)}
                  {p.from && p.state === "open" && side === "crew" && writes && <Button onClick={() => setFixing({ open: true, id: p.id, title: p.title, them: firstName(person(p.from!).name) })}>Mark it fixed</Button>}
                  {p.who && <Face person={person(p.who)} title={person(p.who).name} />}
                </span>
              </li>
            ))}
          </ul>
          {side === "client" && writes && (
            <span className="mt-auto pt-3">
              <Button size="md" onClick={() => write({ title: "What's broken?", about: null, broken: true, placeholder: "What did you do, and what happened? A screenshot helps." })}>Report a problem</Button>
            </span>
          )}
        </Panel>
        {watched && <Panel title="Where they came from">
          <ul className="grid gap-1.5">
            {site.sources.map((s) => (
              <li key={s.name} className="relative flex h-8 items-center justify-between px-2 text-[13px] text-ink-1">
                <span className="absolute inset-y-0 left-0 rounded-md bg-raised" style={{ width: `${(s.visits / from) * 100}%` }} />
                <span className="relative truncate">{s.name}</span>
                <span className="relative tabular-nums text-ink-2">{s.visits}</span>
              </li>
            ))}
          </ul>
        </Panel>}
      </div>
    </Body>
  );
}

/** Where the site can be seen. The crew type it in once there is somewhere to look. */
function Address() {
  const { side, act, address, facts, them, writes } = useProject();
  const may = writes && side === "crew";
  const [typing, setTyping] = useState(false);
  const [url, setUrl] = useState("");
  const form = may && (typing || !address);
  return (
    <Panel title="Address" note={facts.site?.stage} className="lg:p-6">
      {form ? (
        <form
          className="flex max-w-[520px] gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (url.trim() || address) void act({ kind: "link", url: url.trim() }, url.trim() ? `${firstName(them.name)} can see it` : "Taken off").then((r) => r.ok && setTyping(false));
          }}
        >
          <input value={url} autoFocus={typing} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setTyping(false)} maxLength={2000} placeholder="staging.theirsite.com" aria-label="The site's address" className="h-8 min-w-0 flex-1 rounded-lg bg-raised px-3 text-[13px] text-ink outline-none placeholder:text-faint focus:bg-raised-hover max-md:text-[16px]" />
          <Button size="md" tone="primary" type="submit" disabled={!url.trim() && !address}>Save</Button>
          {typing && <Button size="md" tone="ghost" onClick={() => setTyping(false)}>Cancel</Button>}
        </form>
      ) : address ? (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="min-w-0 truncate text-[22px] font-semibold tracking-[-0.03em] text-ink">{address.replace(/^https?:\/\/|\/$/g, "")}</p>
          <span className="flex gap-2">
            {may && (
              <Button
                size="md"
                onClick={() => {
                  setUrl(address);
                  setTyping(true);
                }}
              >
                Change it
              </Button>
            )}
            <ButtonLink size="md" tone="primary" href={address.startsWith("http") ? address : `https://${address}`} target="_blank" rel="noreferrer">Open it</ButtonLink>
          </span>
        </div>
      ) : (
        <None>There is nowhere to look yet. The address shows here once there is.</None>
      )}
    </Panel>
  );
}
