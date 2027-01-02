"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useMay } from "@/components/platform/access";
import { Button, ButtonLink } from "@/components/platform/button";
import { PdfMenu } from "@/components/platform/pdf-menu";
import { priceWord } from "@/components/platform/proposal/read";
import { Signature } from "@/components/platform/proposal/signature";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { daysBetween, firstName, formatRupees, istDate, shortDate } from "@/lib/platform/format";
import { notIncludedItems, paymentAmounts, paymentLabel, phaseTotal, rangeLabel, total } from "@/lib/proposals/content";
import { aboutLine, CONTRACT, daysOf, daysWord, talkOn, titlesOf } from "@/lib/platform/desk";
import type { ProposalRecord } from "@/lib/proposals/load";
import { cn } from "@/lib/utils";
import { Asked } from "./asked";
import { Body, None, Panel } from "./panel";
import { SignHere } from "./sign-here";
import { useProject } from "./project-provider";
import { StrandActs } from "./strand";

/** What was agreed: the words, who signed them, and every version that led there. The versions on the right pick what is read. */
export function Contract() {
  const { side, row, record, changes, lead, write, live, writes, said, strands } = useProject();
  // ?part= is the line a message was about: it is brought into view
  const part = useSearchParams().get("part");
  const client = side === "client";
  const priced = useMay("money");
  const signed = record?.signed ?? null;
  const [at, setAt] = useState(signed?.version ?? record?.versions.at(-1)?.version ?? 0);
  const shown = record?.versions.find((v) => v.version === at);
  useEffect(() => {
    if (part) document.querySelector(`[data-part="${CSS.escape(part)}"]`)?.scrollIntoView({ block: "center" });
  }, [part]);
  const pdf = client || live ? `/c/${row.id}/proposal/pdf` : `/admin/projects/${row.id}/contract/pdf`;
  const builder = `/admin/clients/${row.id}?tab=proposal`;
  if (!priced) return <Body><None>Prices aren&apos;t open to you.</None></Body>;
  if (!record || !shown)
    return (
      <Body>
        <div className="flex items-center justify-between gap-4 rounded-2xl bg-overlay p-6 text-[13px]">
          <span className="text-ink-2">{client ? `${lead?.name ?? "We"} ${lead ? "is" : "are"} writing it. It shows here, and we email you.` : `Nothing has been sent to ${firstName(row.contact.name)} yet.`}</span>
          {!client && <ButtonLink href={builder} tone="primary">Write it</ButtonLink>}
        </div>
      </Body>
    );
  const c = shown.content;
  const agreed = signed?.version === shown.version;
  const extras = changes;
  const terms = [
    ["Payments", c.payments.length ? <ul key="p">{c.payments.map((p, i) => <li key={p.id}><span className="tabular-nums text-ink-1">{formatRupees(paymentAmounts(c)[i]!)}</span>, {paymentLabel(p)}</li>)}</ul> : null],
    ["Changes to the design", c.revisions],
    ["After launch", c.afterLaunch],
    ["Not included", notIncludedItems(c).map((s, i) => (i ? s[0]!.toLowerCase() + s.slice(1) : s).replace(/\.$/, "")).join(", ")],
  ] as const;
  // only the newest one is still being talked about
  const asks = client && writes && shown === record.versions.at(-1);
  const ask = (title: string, quote?: string) => write({ title, quote, about: aboutLine(title), placeholder: "What would you like to know, or change?" });
  const talk = (titles: readonly string[]) => talkOn(said, titles.map(aboutLine));
  /** it is always in sight, and as big as a thumb on a phone */
  const askButton = (title: string, quote?: string) =>
    asks && talk([title]).length === 0 && (
      <button type="button" aria-label={`Ask about ${title}`} onClick={() => ask(title, quote)} className="-my-1.5 -mr-2 flex min-h-8 items-center rounded-md px-2 text-[13px] font-normal text-faint transition-colors duration-150 hover:bg-raised hover:text-ink hover:duration-0 max-md:-my-3 max-md:min-h-11 max-md:min-w-11 max-md:justify-center">
        Ask
      </button>
    );
  return (
    <Body>
      <div className="grid items-start gap-2.5 lg:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
        <article className="rounded-2xl bg-overlay p-5 md:p-8" aria-label={`Version ${shown.version}`}>
          <div className="flex items-start justify-between gap-4">
            <h2 className="max-w-[16ch] text-balance text-[34px] font-semibold leading-[1.02] tracking-[-0.045em] text-ink">{c.title}</h2>
            <PdfMenu href={`${pdf}?version=${shown.version}`} name={`Contract, version ${shown.version}`} tone={client && !signed ? "quiet" : "primary"} />
          </div>
          <p className="mt-4 max-w-[56ch] text-pretty text-[15px] leading-6 text-ink-2">{c.intro}</p>
          {c.phases.map((p) => (
            <section key={p.id} className="mt-9">
              <h3 className="flex items-baseline gap-3 text-[15px] font-semibold tracking-[-0.02em] text-ink">
                {p.name}
                <span className="text-[13px] font-normal tracking-normal text-faint">{rangeLabel(p.startIso, p.endIso)}</span>
                <span className="ml-auto text-[13px] tabular-nums tracking-normal">{formatRupees(phaseTotal(p))}</span>
              </h3>
              <ul className="mt-3 grid gap-3">
                {p.lines.map((l) => {
                  const titles = titlesOf(record, l.id, l.title);
                  const quote = [l.note, priceWord(l.pricePaise)].filter(Boolean).join("\n");
                  const asked = talk(titles);
                  return (
                    <li key={l.id} data-part={l.title} className="text-[13px]">
                      <div className="flex justify-between gap-4">
                        <span>
                          <span className="block text-ink-1">{l.title}</span>
                          {l.note && <span className="block leading-5 text-faint">{l.note}</span>}
                        </span>
                        <span className="flex shrink-0 items-start gap-2">
                          {asked.length === 0 && <span className={p.lines.length > 1 ? "mr-2" : undefined}>{askButton(l.title, quote)}</span>}
                          {/* a phase of one line has said it */}
                          {p.lines.length > 1 && <span className="tabular-nums text-faint">{priceWord(l.pricePaise)}</span>}
                        </span>
                      </div>
                      <Asked talk={asked} settled={signed !== null} onMore={asks ? () => ask(l.title, quote) : undefined} />
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          <p className="mt-9 flex items-baseline justify-between text-[22px] font-semibold tracking-[-0.035em] text-ink">
            Total <span className="tabular-nums">{formatRupees(total(c))}</span>
          </p>
          <dl className="mt-9 grid gap-x-8 gap-y-6 text-[13px] sm:grid-cols-2">
            {terms.filter(([, words]) => words).map(([name, words]) => (
              <div key={name} data-part={name}>
                <dt className="flex items-center justify-between gap-4 font-medium text-ink">
                  {name}
                  {askButton(name, typeof words === "string" ? words : undefined)}
                </dt>
                <dd className="mt-1 text-pretty leading-5 text-ink-2">
                  {words}
                  <Asked talk={talk([name])} settled={signed !== null} onMore={asks ? () => ask(name) : undefined} />
                </dd>
              </div>
            ))}
          </dl>
        </article>

        <div className="grid gap-2.5 lg:sticky lg:top-4">
          <Signed record={record} builder={builder} />
          <Panel title="Versions">
            <ul className="-mx-2 -mb-2" role="listbox" aria-label="Versions">
              {record.versions.toReversed().map((v) => (
                <li key={v.id} role="presentation">
                  <button type="button" role="option" aria-selected={v.version === at} onClick={() => setAt(v.version)} className={cn("flex w-full items-start gap-3 rounded-lg px-2 py-2 text-left text-[13px] transition-colors duration-150 hover:bg-raised hover:duration-0", v.version === at && "bg-raised")}>
                    <span className="min-w-0 flex-1">
                      <span className="flex justify-between gap-3 font-medium text-ink">
                        <span>
                          Version {v.version}
                          {(signed ? signed.version === v.version : v === record.versions.at(-1)) && <span className="ml-2 font-normal text-state-good">{signed ? "Signed" : "Newest"}</span>}
                        </span>
                        <span className="font-normal tabular-nums text-faint">{shortDate(istDate(new Date(v.sentAtIso)))}</span>
                      </span>
                      <span className="mt-0.5 block text-pretty leading-[18px] text-faint">{v.note}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Panel>
          {agreed && extras.length > 0 && (
            <Panel title="Asked for since">
              <ul className="grid gap-3">
                {extras.map((x) => (
                  <li key={x.id} className="flex items-start gap-3 text-[13px]">
                    <span className="pt-[3px]">
                      <StatusGlyph state={x.answer === "yes" ? "done" : x.answer === "no" ? "closed" : "proposal"} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-ink">{x.title}</span>
                      <span className="block leading-[18px] text-faint">
                        {formatRupees(x.pricePaise)}, {x.answer ? `${client ? "you" : firstName(row.contact.name)} ${x.answer === "yes" ? "agreed" : "said no"}` : `${client ? "you haven't" : `${firstName(row.contact.name)} hasn't`} answered`}. {x.answer !== "no" && daysOf(x) > 0 && `It adds ${daysWord(daysOf(x))}.`}
                      </span>
                      {/* the answer is given where the question is read */}
                      {client && !x.answer && !x.asked && writes && strands.filter((s) => s.change?.id === x.id).map((s) => <span key={s.id} className="mt-3 flex flex-wrap gap-2"><StrandActs strand={s} /></span>)}
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>
    </Body>
  );
}

/** The signature itself, or how long they still have to sign. */
function Signed({ record, builder }: { record: ProposalRecord; builder: string }) {
  const { side, row, todayIso, said, act, write, live, company, person, me, untilIso, facts } = useProject();
  const { signed } = record;
  if (signed)
    return (
      <section className="rounded-2xl bg-overlay p-4 text-[13px] [&_.pf-sign-ink]:h-auto [&_.pf-sign-ink]:w-full" aria-label="Signature">
        <Signature path={signed.signature} label={`${signed.signerName}'s signature`} />
        <p className="mt-2 flex justify-between gap-4 font-medium text-ink">
          {signed.signerName}
          <span className="shrink-0 font-normal text-faint">Signed {shortDate(signed.dayIso)}</span>
        </p>
        <p className="mt-0.5 text-faint">{signed.company}</p>
      </section>
    );
  const latest = record.versions.at(-1)!;
  const until = untilIso ?? latest.validUntilIso;
  // one with a monthly price to choose is signed on a page of its own
  const choose = live && latest.content.monthly !== null;
  const left = daysBetween(todayIso, until);
  // about the whole of it, and not one line
  const talk = talkOn(said, [CONTRACT]);
  const differ = () => write({ title: "What should be different?", about: CONTRACT, placeholder: "Something to add, take out or change" });
  if (side === "client" && !facts.stopped && left >= 0)
    return (
      <section data-part={CONTRACT} className="grid gap-3 rounded-2xl bg-overlay p-4 text-[13px]" aria-label="Signature">
        <div>
          <h3 className="text-[15px] font-semibold tracking-[-0.02em] text-ink">Sign version {latest.version}</h3>
          <p className="text-faint">{`Open until ${left === 0 ? "tonight" : shortDate(until)}`}</p>
        </div>
        {choose ? (
          <span>
            <ButtonLink size="md" tone="primary" href={`/c/${row.id}/proposal/accept`}>Pick a price and sign</ButtonLink>
          </span>
        ) : (
          <SignHere name={person(me).name} company={company} onSign={(s) => void act({ kind: "sign", version: latest.version, ...s }, "Signed. Welcome to Blank.")} />
        )}
        {talk.length > 0 ? (
          <Asked talk={talk} settled={false} onMore={differ} />
        ) : (
          <p className="flex items-center justify-between gap-4 text-faint">
            Not quite right?
            <Button onClick={differ}>Ask to change it</Button>
          </p>
        )}
      </section>
    );
  return (
    <section className="flex min-h-[172px] flex-col rounded-2xl bg-overlay p-4 text-[13px]" aria-label="Signature">
      <p className="font-medium text-ink">{side === "client" ? "Not signed" : `Waiting for ${firstName(row.contact.name)} to sign`}</p>
      <p className="text-faint">{left >= 0 ? `Open until ${shortDate(until)}` : `It ended on ${shortDate(until)}`}</p>
      <Asked talk={talk} settled={false} />
      <p className="mt-auto flex items-end pt-4 justify-between gap-4">
        <span className="flex items-baseline gap-2 text-ink">
          <span className="text-[34px] font-semibold leading-none tracking-[-0.045em]">{Math.max(0, left)}</span>
          <span className="text-[15px] font-semibold tracking-[-0.02em]">{left === 1 ? "day left" : "days left"}</span>
        </span>
        {side === "crew" ? <ButtonLink href={builder}>Change it</ButtonLink> : left < 0 && !facts.stopped && <Button onClick={() => write({ title: "Ask for new dates", about: CONTRACT, placeholder: "Say when you could start" })}>Ask for new dates</Button>}
      </p>
    </section>
  );
}
