"use client";

// A PREVIEW, on Halden Coffee's sample proposal only (?talk, never in production): the contract before it is signed, where
// either side can suggest a change to any line and the two settle it there. Nothing is stored. The switch at the bottom is
// for trying both sides; the real page knows who is reading.
import { AnimatePresence, motion } from "motion/react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/platform/button";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { formatRupees } from "@/lib/platform/format";
import type { Person } from "@/lib/platform/project";
import { cn } from "@/lib/utils";
import { Face } from "./face";
import { Body, Panel } from "./panel";
import { useProject } from "./project-provider";
import { SignHere } from "./sign-here";

type Side = "client" | "crew";
type Words = { title: string; note: string; price: number };
type Move = { by: Side; kind: "offer" | "no" | "say"; why: string; words?: Words };
type Row = Words & { id: string; phase: string; moves: Move[] };
type Settled = { id: number; text: string; by: Side };

const L = 100_000_00;
const phases = [
  { id: "discovery", name: "Discovery", when: "19 Jan to 30 Jan" },
  { id: "ordering", name: "Ordering", when: "2 Feb to 9 Mar" },
  { id: "loyalty", name: "Loyalty", when: "12 Mar to 8 Apr" },
];
const start: Row[] = [
  { id: "week", phase: "discovery", title: "A week in three of your cafés", note: "We stand at the counter and time the queue", price: 0.6 * L, moves: [] },
  {
    id: "ahead", phase: "ordering", title: "Order ahead and pick up", note: "All 14 cafés from the first day", price: 1.5 * L,
    moves: [{ by: "crew", kind: "offer", why: "Four cafés first means we fix what goes wrong before all 14 depend on it. The other ten follow on 30 March.", words: { title: "Order ahead and pick up", note: "4 cafés on 9 March, the other 10 on 30 March", price: 1.5 * L } }],
  },
  { id: "menu", phase: "ordering", title: "A menu for each café", note: "Each manager changes their own prices and sold-out items", price: 0.6 * L, moves: [] },
  { id: "screen", phase: "ordering", title: "Order screen behind the counter", note: "On the tablets you already have", price: 0.3 * L, moves: [] },
  { id: "loyalty", phase: "loyalty", title: "Loyalty app", note: "Points, and a free coffee without a paper card", price: 1.8 * L, moves: [] },
];

/** Ways to do the same work for a different amount at a time. `later` is what waits. */
const ways = [
  { id: "all", name: "All of it", says: "Everything live by 8 April", pays: "Three payments", later: [] as string[] },
  { id: "first", name: "Ordering first", says: "Live by 9 March. Add loyalty when you want it", pays: "Three payments", later: ["loyalty"] },
  { id: "monthly", name: "All of it, monthly", says: "Everything live by 8 April", pays: "₹80,000 a month for 6 months", later: [] as string[] },
] as const;

const other = (s: Side): Side => (s === "client" ? "crew" : "client");
const offerOf = (r: Row) => r.moves.findLast((m) => m.kind === "offer");
/** The words on the table: the last ones suggested, unless they were turned down. */
const proposed = (r: Row) => (r.moves.at(-1)?.kind === "no" ? undefined : offerOf(r)?.words);

const field = "w-full rounded-lg bg-overlay px-3 py-2 text-[14px] leading-5 text-ink outline-none! placeholder:text-faint max-md:text-[16px]";

function Was({ was, now, children }: { was: string; now: string | undefined; children?: ReactNode }) {
  if (now === undefined || now === was) return <>{was}{children}</>;
  return (
    <>
      <del className="text-faint decoration-ink-4">{was}</del> <ins className="text-ink no-underline">{now}</ins>
      {children}
    </>
  );
}

/** Suggesting other words for a line. Only we set a price; a client says what they want and we say what it does to it. */
function Suggest({ row, side, to, onSend, onClose }: { row: Row; side: Side; to: string; onSend: (words: Words, why: string) => void; onClose: () => void }) {
  const from = proposed(row) ?? row;
  const [note, setNote] = useState(from.note);
  const [price, setPrice] = useState(String(from.price / 100));
  const [why, setWhy] = useState("");
  const paise = Number(price.replace(/[^\d]/g, "")) * 100;
  const same = note.trim() === row.note && (side === "client" || paise === row.price);
  return (
    <form
      className="mt-3 grid gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!same) onSend({ title: row.title, note: note.trim(), price: side === "crew" ? paise : row.price }, why.trim());
      }}
    >
      <div className="flex gap-2">
        <input autoFocus aria-label="How it should read" value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} className={field} />
        {side === "crew" && <input aria-label="Price in rupees" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} className={cn(field, "w-28! text-right tabular-nums")} />}
      </div>
      <textarea aria-label="Why" value={why} onChange={(e) => setWhy(e.target.value)} rows={2} placeholder={`Tell ${to} why`} className={cn(field, "resize-none")} />
      <div className="flex justify-end gap-1">
        <Button tone="ghost" onClick={onClose}>Cancel</Button>
        <Button tone="primary" type="submit" disabled={same}>Suggest it</Button>
      </div>
    </form>
  );
}

export function BriefPreview() {
  const { row: p, lead, person } = useProject();
  const [side, setSide] = useState<Side>("client");
  const [rows, setRows] = useState(start);
  const [openId, setOpenId] = useState<string | null>("ahead");
  const [writing, setWriting] = useState<"offer" | "no" | null>(null);
  const [no, setNo] = useState("");
  const [way, setWay] = useState<(typeof ways)[number]["id"]>("all");
  const [settled, setSettled] = useState<Settled[]>([]);
  const [signed, setSigned] = useState(false);

  const client = { name: "Ritika", person: { initials: "RM" } as Person };
  const ours = { name: lead?.name ?? "Aryan", person: lead ?? person("aryan") };
  const who = (s: Side) => (s === "client" ? client : ours);
  const them = who(other(side)).name;
  const chosen = ways.find((w) => w.id === way) ?? ways[0];
  const waits = (r: Row) => (chosen.later as readonly string[]).includes(r.id);
  const open = rows.filter((r) => r.moves.length > 0 && !waits(r));
  const yours = (r: Row) => r.moves.at(-1)?.by !== side;
  const sum = (words: (r: Row) => Words) => rows.filter((r) => !waits(r)).reduce((n, r) => n + words(r).price, 0);
  const before = sum((r) => r);
  const after = sum((r) => proposed(r) ?? r);

  const show = (id: string | null) => (setOpenId(id), setWriting(null), setNo(""));
  const move = (id: string, m: Move) => {
    setRows((all) => all.map((r) => (r.id === id ? { ...r, moves: [...r.moves, m] } : r)));
    setWriting(null);
    setNo("");
  };
  const settle = (r: Row, words: Words, text: string) => {
    setRows((all) => all.map((x) => (x.id === r.id ? { ...x, ...words, moves: [] } : x)));
    setSettled((s) => [{ id: s.length, text, by: side }, ...s]);
    show(open.find((x) => x.id !== r.id)?.id ?? null);
  };

  return (
    <Body>
      <div className="grid items-start gap-2.5 lg:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
        <article className="rounded-2xl bg-overlay p-5 md:p-8">
          <h2 className="max-w-[16ch] text-balance text-[34px] font-semibold leading-[1.02] tracking-[-0.045em] text-ink">Ordering site and loyalty app</h2>
          <p className="mt-4 max-w-[56ch] text-pretty text-[15px] leading-6 text-ink-2">Your regulars already know what they want. Let them order it before they reach the counter, and give them a reason to come back.</p>

          {phases.map((ph) => {
            const lines = rows.filter((r) => r.phase === ph.id);
            const all = lines.every(waits);
            return (
              <section key={ph.id} className="mt-9">
                <h3 className={cn("flex items-baseline gap-3 text-[15px] font-semibold tracking-[-0.02em]", all ? "text-faint" : "text-ink")}>
                  {ph.name}
                  <span className="text-[13px] font-normal tracking-normal text-faint">{all ? "Later, if you want it" : ph.when}</span>
                  {!all && <span className="ml-auto text-[13px] tabular-nums tracking-normal">{formatRupees(lines.reduce((n, r) => n + (proposed(r) ?? r).price, 0))}</span>}
                </h3>
                <ul className="mt-2 grid gap-1">
                  {lines.map((r) => {
                    const on = openId === r.id && !waits(r);
                    const talk = r.moves.length > 0;
                    const words = proposed(r);
                    const last = r.moves.at(-1);
                    return (
                      <li key={r.id} className={cn("group/line -mx-3 rounded-xl px-3 py-2 text-[13px] transition-colors duration-150", on ? "bg-raised" : !waits(r) && "hover:bg-raised/60 hover:duration-0")}>
                        <div className="flex items-start gap-3">
                          <button type="button" aria-expanded={on} disabled={waits(r)} onClick={() => show(on ? null : r.id)} className="min-w-0 flex-1 text-left outline-offset-4">
                            <span className={cn("block", waits(r) ? "text-faint" : "text-ink-1")}>{r.title}</span>
                            <span className="block leading-5 text-faint"><Was was={r.note} now={words?.note} /></span>
                          </button>
                          {talk && !waits(r) && !on && (
                            <span className="flex items-center gap-1.5 pt-px text-ink-2">
                              <StatusGlyph state={yours(r) ? "waiting" : "proposal"} />
                              {yours(r) ? "Your turn" : `With ${them}`}
                            </span>
                          )}
                          {!talk && !on && !waits(r) && <span className="text-faint opacity-0 transition-opacity duration-150 group-hover/line:opacity-100 max-md:hidden">Change</span>}
                          <span className="shrink-0 pt-px tabular-nums text-faint"><Was was={formatRupees(r.price)} now={words && formatRupees(words.price)} /></span>
                        </div>

                        <AnimatePresence initial={false}>
                          {on && (
                            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }} className="overflow-hidden">
                              {talk && (
                                <ol className="mt-3 grid gap-3">
                                  {r.moves.map((m, i) => (
                                    <li key={i} className="flex gap-2.5">
                                      <Face person={who(m.by).person} size={20} />
                                      <div className="min-w-0 leading-5">
                                        <p className="text-faint"><span className="font-medium text-ink">{m.by === side ? "You" : who(m.by).name}</span> {m.kind === "no" ? "said no" : m.kind === "say" ? "wrote" : `suggested “${m.words?.note}”`}</p>
                                        {m.why && <p className="max-w-[60ch] text-pretty text-ink-1">{m.why}</p>}
                                      </div>
                                    </li>
                                  ))}
                                </ol>
                              )}
                              {writing === "offer" ? (
                                <Suggest key={r.moves.length} row={r} side={side} to={them} onClose={() => setWriting(null)} onSend={(w, why) => move(r.id, { by: side, kind: "offer", why, words: w })} />
                              ) : writing === "no" ? (
                                <form className="mt-3" onSubmit={(e) => { e.preventDefault(); if (no.trim()) move(r.id, { by: side, kind: "no", why: no.trim() }); }}>
                                  <textarea autoFocus aria-label="What doesn't work about it" rows={2} value={no} onChange={(e) => setNo(e.target.value)} placeholder="What doesn't work about it?" className={cn(field, "resize-none")} />
                                  <div className="mt-2 flex justify-end gap-1">
                                    <Button tone="ghost" onClick={() => setWriting(null)}>Cancel</Button>
                                    <Button tone="primary" type="submit" disabled={!no.trim()}>Say no</Button>
                                  </div>
                                </form>
                              ) : !talk ? (
                                <div className="mt-3 flex gap-1.5"><Button onClick={() => setWriting("offer")}>Suggest a change</Button></div>
                              ) : yours(r) && last?.kind === "offer" && words ? (
                                <div className="mt-3.5 flex flex-wrap gap-1.5">
                                  <Button tone="primary" onClick={() => settle(r, words, `${r.title}: ${words.note}`)}>Agree</Button>
                                  <Button onClick={() => setWriting("offer")}>Suggest something else</Button>
                                  <Button tone="ghost" onClick={() => setWriting("no")}>No</Button>
                                </div>
                              ) : yours(r) ? (
                                <div className="mt-3.5 flex flex-wrap gap-1.5">
                                  <Button tone="primary" onClick={() => setWriting("offer")}>Suggest another way</Button>
                                  <Button onClick={() => settle(r, r, `${r.title} stays as it was`)}>Keep it as it was</Button>
                                </div>
                              ) : (
                                <div className="mt-3 flex items-center gap-3 text-faint">
                                  {them} has this now.
                                  <Button tone="ghost" onClick={() => setRows((a) => a.map((x) => (x.id === r.id ? { ...x, moves: x.moves.slice(0, -1) } : x)))}>Take it back</Button>
                                </div>
                              )}
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}

          <p className="mt-9 flex items-baseline justify-between gap-4 text-[22px] font-semibold tracking-[-0.035em] text-ink">
            Total
            <span className="flex items-baseline gap-3 tabular-nums">
              {after !== before && <del className="text-[15px] font-normal tracking-normal text-faint">{formatRupees(before)}</del>}
              {formatRupees(after)}
            </span>
          </p>
          <p className="mt-1 text-right text-[13px] text-faint">{chosen.pays}</p>
        </article>

        <div className="grid gap-2.5 lg:sticky lg:top-4">
          {signed ? (
            <Panel title="Signed"><p className="text-[13px] text-ink-2">{formatRupees(before)}, {chosen.pays.toLowerCase()}. Changes after this start the same way, on the line.</p></Panel>
          ) : open.length > 0 ? (
            <Panel title="To settle" note={open.length}>
              <ul className="-mx-2 -mb-2">
                {open.map((r) => {
                  const last = r.moves.at(-1);
                  return (
                    <li key={r.id}>
                      <button type="button" onClick={() => show(r.id)} className={cn("flex w-full items-start gap-3 rounded-lg px-2 py-2 text-left text-[13px] transition-colors duration-150 hover:bg-raised hover:duration-0", openId === r.id && "bg-raised")}>
                        <span className="pt-[3px]"><StatusGlyph state={yours(r) ? "waiting" : "proposal"} /></span>
                        <span className="min-w-0 flex-1">
                          <span className="flex justify-between gap-3 font-medium text-ink">{r.title}<span className="shrink-0 font-normal text-faint">{yours(r) ? "Your turn" : `With ${them}`}</span></span>
                          <span className="mt-0.5 block truncate leading-[18px] text-faint">{last?.kind === "no" ? last.why : last?.words?.note}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-4 text-[13px] text-faint">{side === "client" ? "You can sign once these are settled." : `${client.name} can sign once these are settled.`}</p>
            </Panel>
          ) : side === "client" ? (
            <section className="grid gap-3 rounded-2xl bg-overlay p-4 text-[13px]" aria-label="Signature">
              <div>
                <h3 className="text-[15px] font-semibold tracking-[-0.02em] text-ink">Everything is settled</h3>
                <p className="text-faint">Signing fixes {formatRupees(before)} and the dates.</p>
              </div>
              <SignHere name="Ritika Menon" company={p.name} onSign={() => setSigned(true)} />
            </section>
          ) : (
            <Panel title="Everything is settled"><p className="text-[13px] text-faint">{client.name} can sign it now.</p></Panel>
          )}

          {!signed && (
            <Panel title="Ways to do it">
              <div role="radiogroup" aria-label="Ways to do it" className="-mx-2 -mb-2">
                {ways.map((w) => {
                  const price = rows.filter((r) => !(w.later as readonly string[]).includes(r.id)).reduce((n, r) => n + (proposed(r) ?? r).price, 0);
                  return (
                    <button key={w.id} type="button" role="radio" aria-checked={w.id === way} onClick={() => setWay(w.id)} className={cn("flex w-full items-start gap-3 rounded-lg px-2 py-2 text-left text-[13px] transition-colors duration-150 hover:bg-raised hover:duration-0", w.id === way && "bg-raised")}>
                      <span aria-hidden className={cn("mt-[3px] size-3.5 shrink-0 rounded-full", w.id === way ? "border-4 border-ink" : "border-[1.5px] border-ink-4")} />
                      <span className="min-w-0 flex-1">
                        <span className="flex justify-between gap-3 font-medium text-ink">{w.name}<span className="font-normal tabular-nums text-ink-2">{formatRupees(price)}</span></span>
                        <span className="mt-0.5 block leading-[18px] text-faint">{w.says}. {w.pays}.</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </Panel>
          )}

          {settled.length > 0 && (
            <Panel title="Settled">
              <ul className="grid gap-2.5">
                {settled.map((s) => (
                  <li key={s.id} className="flex items-start gap-3 text-[13px] leading-[18px] text-ink-2"><span className="pt-0.5"><StatusGlyph state="done" /></span>{s.text}</li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>

      <div className="fixed bottom-5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-xl bg-raised-hover p-1 text-[13px] shadow-[0_8px_30px_#000]" role="group" aria-label="Preview as">
        {(["client", "crew"] as const).map((s) => (
          <button key={s} type="button" aria-pressed={side === s} onClick={() => (setSide(s), setWriting(null))} className={cn("rounded-lg px-3 py-1.5", side === s ? "bg-ink font-medium text-noir" : "text-ink-2 hover:text-ink")}>As {who(s).name}</button>
        ))}
      </div>
    </Body>
  );
}
