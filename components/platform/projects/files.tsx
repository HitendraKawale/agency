"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { SwitchTabs } from "@/components/platform/view-tabs";
import { docsOf, useViewer, type Doc } from "@/components/platform/viewer";
import { hostOf } from "@/lib/handover/handover";
import { firstName, formatRupees, istDate, shortDate } from "@/lib/platform/format";
import { cn } from "@/lib/utils";
import { Glyph, glyphs } from "./glyph";
import { Body, None } from "./panel";
import { usePapers } from "./papers";
import { Resources } from "./resources";
import { useProject } from "./project-provider";
import { Write } from "./write";

type File = { id: string; name: string; who: string; /** empty for a link, which shows where it goes instead */ iso: string; picture?: string; /** drawn as the page it is: the contract's cover, or an invoice and what it asks for */ page?: "contract" | { paise: number; title: string }; /** opens over the page */ doc?: Doc; /** somewhere else */ href?: string };

/** Everything either side has handed over: what was sent, the contract's versions and the invoices. Newest first. */
export function Files() {
  const { side, facts, history, record, money, theirs, lead, me, person, act, delivered, writes, alone, to, overview } = useProject();
  const [whose, setWhose] = useState<"all" | "them" | "us" | "resources">(useSearchParams().get("show") === "resources" ? "resources" : "all");
  const client = side === "client";
  const papers = usePapers();
  const show = useViewer();
  /** whoever of ours it says sent it; they may not lead the project any more */
  const from = (name: string | undefined) => facts.people.find((p) => p.name === name && !theirs(p.id))?.id ?? lead?.id ?? "blank";
  const files: File[] = [
    ...delivered.map((f) => ({ id: `d${f.id}`, name: f.label, who: lead?.id ?? "blank", iso: "", href: f.url })),
    ...history.flatMap((c) => [
      ...(c.picture ? [{ id: `${c.id}-p`, name: c.text, who: c.who, iso: c.whenIso, picture: c.picture.src, doc: { id: `${c.id}-p`, name: c.text, kind: "image" as const, src: c.picture.src } }] : []),
      ...(c.pieces ?? []).filter((p) => p.kind !== "voice").map((p) => ({ id: p.id, name: p.name, who: c.who, iso: c.whenIso, picture: p.kind === "image" ? p.src : undefined, doc: docsOf([p])[0] })),
    ]),
    ...(record?.versions ?? []).map((v) => ({
      id: `v${v.version}`,
      name: `Contract, version ${v.version}`,
      who: from(v.by.name),
      iso: istDate(new Date(v.sentAtIso)),
      page: "contract" as const,
      doc: papers.contract(v.version) ?? undefined,
    })),
    ...(money?.all.invoices ?? []).flatMap((i) => (i.number && i.issuedIso ? [{ id: `i${i.id}`, name: `Invoice, ${i.title}`, who: from(i.issuedBy?.name), iso: i.issuedIso, page: { paise: i.totalPaise, title: i.title }, doc: papers.invoice(i) ?? undefined }] : [])),
    // what we delivered stands first
  ].sort((a, b) => (a.iso && b.iso ? b.iso.localeCompare(a.iso) : a.iso.localeCompare(b.iso)));
  const shown = whose === "resources" ? [] : files.filter((f) => whose === "all" || theirs(f.who) === (whose === "them"));
  const docs = shown.flatMap((f) => f.doc ?? []);
  return (
    <Body>
      {writes && whose !== "resources" && (
        <div className="mb-6">
          <Write placeholder={client ? "Drop files here, or paste a link we should look at" : `Drop files here for ${to}`} onSend={(d) => void act({ kind: "say", ...d }, `Sent to ${to}`)} />
        </div>
      )}
      <SwitchTabs label="Whose" className="mb-4 flex gap-1.5" active={whose} onChange={setWhose} tabs={[{ id: "all", label: "Everything" }, { id: "them", label: alone ? "From you" : `From ${overview.shortName}` }, { id: "us", label: "From us" }, ...(client ? [] : [{ id: "resources" as const, label: "Resources" }])]} />
      {whose === "resources" && (
        <div className="max-w-[640px]">
          <p className="mb-3 text-[13px] text-faint">{`Only we see these, until one is sent to ${to}.`}</p>
          <Resources />
        </div>
      )}
      {whose !== "resources" && shown.length === 0 && <None>{whose === "them" ? "Nothing yet. Photos, PDFs and links show here as they are sent." : "Nothing yet."}</None>}
      <ul className="grid grid-cols-2 gap-x-2.5 gap-y-5 md:grid-cols-3 xl:grid-cols-4">
        {shown.map((f) => {
          const inside = (
            <>
              <span className="grid aspect-[4/3] place-items-center overflow-hidden rounded-2xl bg-overlay text-ink-4 transition-colors duration-150 group-hover/file:bg-raised">
                {f.picture ? (
                  // eslint-disable-next-line @next/next/no-img-element -- already the size it is shown at
                  <img src={f.picture} alt="" className="size-full object-cover object-left-top" />
                ) : f.page ? (
                  <Page of={f.page} />
                ) : (
                  <Glyph d={glyphs.sheet} size={44} />
                )}
              </span>
              <span className="mt-2.5 block truncate text-[13px] font-medium text-ink-1">{f.name}</span>
              <span className="block truncate text-[13px] text-faint">
                {f.iso ? `${f.who === me ? "You" : firstName(person(f.who).name)}, ${shortDate(f.iso)}` : hostOf(f.href ?? "")}
              </span>
            </>
          );
          const cls = "group/file block w-full text-left";
          return (
            <li key={f.id} className="min-w-0">
              {!f.href ? (
                <button type="button" className={cn(cls, !f.doc && "opacity-60")} disabled={!f.doc} onClick={() => show(docs, docs.indexOf(f.doc!))}>
                  {inside}
                </button>
              ) : (
                <a className={cls} href={f.href} target="_blank" rel="noreferrer">
                  {inside}
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </Body>
  );
}

/** The top of an A4 page, standing in its tile. */
function Page({ of }: { of: NonNullable<File["page"]> }) {
  const cls = "mt-auto flex h-[84%] w-[52%] flex-col overflow-hidden rounded-t-[5px] p-[5%] transition-transform duration-300 ease-expo group-hover/file:-translate-y-1 motion-reduce:transition-none";
  if (of === "contract")
    return (
      <span className={cn(cls, "bg-noir")} aria-hidden>
        <span className="block h-[16%] shrink-0 bg-white [mask:url(/platform/wordmark.svg)_left_top/70%_auto_no-repeat]" />
        {/* eslint-disable-next-line @next/next/no-img-element -- a cover this small needs no resizing */}
        <img src="/platform/pdf/colour.webp" alt="" width={96} height={177} className="ml-auto min-h-0 w-[68%] flex-1 object-cover object-top" />
      </span>
    );
  return (
    <span className={cn(cls, "bg-white text-noir")} aria-hidden>
      <span className="block h-[14%] w-[46%] bg-noir [mask:url(/platform/wordmark.svg)_left_top/contain_no-repeat]" />
      <span className="mt-auto text-[11px] text-noir/55">{of.title}</span>
      <span className="text-[17px] font-semibold tracking-[-0.04em] tabular-nums">{formatRupees(of.paise)}</span>
    </span>
  );
}
