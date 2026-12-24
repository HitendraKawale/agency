"use client";

// The builder's middle column (A5): one section of the draft at a time. A row reads as the client will see it and
// opens in place to be changed; Enter or Escape closes it and leaves the keyboard on the row. Everything typed goes
// straight to the draft store (./draft.ts), which saves it.
import { useState, type KeyboardEvent, type ReactNode } from "react";
import { Button } from "@/components/platform/button";
import { Field, TextArea, ToggleChip } from "@/components/platform/primitives";
import { toast } from "@/components/platform/toast";
import { caseStudies } from "@/content/showcase";
import { firstName, formatRupees, shortDate } from "@/lib/platform/format";
import { paymentAmounts, phaseTotal, rangeLabel, readingMinutes, shares, span, total, usualValidity, type Content, type Line, type SectionId } from "@/lib/proposals/content";
import { moveIn, moveLine, newId, patchIn, patchLine, putBack, without } from "@/lib/proposals/lists";
import { priceWord } from "./read";

export type SectionProps = {
  content: Content;
  edit: (f: (content: Content) => Content) => void;
  contactName: string;
  todayIso: string;
  go: (section: SectionId) => void;
};

/** "3 phases", "1 phase". */
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const focusOn = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus());

/**
 * Which row is open: one at a time. Closing a row nobody wrote in takes it out again (`blank`, `drop`), and the
 * keyboard goes back to the row, or to the button that added it.
 */
function useOpenRow({ blank, drop }: { blank: (id: string) => boolean; drop: (id: string) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const tidy = () => {
    if (open !== null && blank(open)) drop(open);
  };
  return {
    open,
    show: (id: string) => {
      if (id !== open) tidy();
      setOpen(id);
    },
    close: (add: string) => {
      const gone = open !== null && blank(open);
      tidy();
      setOpen(null);
      if (open) focusOn(gone ? add : `row-${open}`);
    },
    removed: (add: string) => {
      setOpen(null);
      focusOn(add);
    },
  };
}

type Move = (by: 1 | -1) => void;

/** A row at rest: the whole of it opens it. ⌥↑ and ⌥↓ move it. */
function Row({ id, title, note, value, words, onOpen, onMove }: { id: string; title: string; note?: string; value: string; words?: boolean; onOpen: () => void; onMove: Move }) {
  return (
    <button
      type="button"
      id={`row-${id}`}
      className="sl"
      data-pf="ScopeLine"
      aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
      onClick={onOpen}
      onKeyDown={(e) => {
        if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
        e.preventDefault();
        onMove(e.key === "ArrowUp" ? -1 : 1);
        focusOn(`row-${id}`);
      }}
    >
      <span className="slr">
        <span className="slt">
          <span className="slti">{title}</span>
        </span>
        <span className="slp" data-words={words ? "" : undefined}>
          <span className="slpv">{value}</span>
        </span>
      </span>
      {note && <span className="sln">{note}</span>}
    </button>
  );
}

/** A row being changed: its fields, then what can be done with it. */
function EditRow({ label, onClose, onMove, onRemove, children }: { label: string; onClose: () => void; onMove: Move; onRemove: () => void; children: ReactNode }) {
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const inArea = e.target instanceof HTMLTextAreaElement;
    const done = e.key === "Escape" || (e.key === "Enter" && (inArea ? e.metaKey || e.ctrlKey : e.target instanceof HTMLInputElement));
    // Enter that picks a word in an input method isn't Enter
    if (!done || e.nativeEvent.isComposing) return;
    e.preventDefault();
    onClose();
  };
  return (
    <div className="sl" data-pf="ScopeLine" data-state="editing" role="group" aria-label={label} onKeyDown={onKeyDown}>
      {children}
      <div className="pf-edit-tools">
        <Button tone="ghost" onClick={() => onMove(-1)}>
          Move up
        </Button>
        <Button tone="ghost" onClick={() => onMove(1)}>
          Move down
        </Button>
        <Button tone="ghost" onClick={onRemove}>
          Remove
        </Button>
        <span className="pf-grow" />
        <Button onClick={onClose} hint="Esc">
          Done
        </Button>
      </div>
    </div>
  );
}

function Add({ id, onClick, children }: { id: string; onClick: () => void; children: ReactNode }) {
  return (
    <div className="pf-add">
      <Button id={id} tone="ghost" onClick={onClick}>
        {children}
      </Button>
    </div>
  );
}

function Group({ label, sub, amount, children }: { label: string; sub?: string; amount?: string; children: ReactNode }) {
  return (
    <section className="pf-build-group" aria-label={label}>
      <div className="gh" data-pf="GroupHeader">
        <span className="ghl">{label}</span>
        {sub && <span className="ghc">{sub}</span>}
        <span className="ghs" />
        {amount && <span className="ght">{amount}</span>}
      </div>
      <div className="pf-build-rows">{children}</div>
    </section>
  );
}

const grouped = (paise: number | null) => (paise === null ? "" : formatRupees(paise).slice(1));

/** Whole rupees out of what was typed or pasted, as paise: "₹1,20,000.50" is 1,20,000. Null for none. */
function rupees(text: string): number | null {
  const digits = (text.split(".")[0] ?? "").replace(/\D/g, "").slice(0, 9);
  return digits === "" ? null : Number(digits) * 100;
}

/** An amount keeps the digits as they are typed, and groups them once you leave it. */
function useAmount(paise: number | null, onChange: (paise: number | null) => void) {
  const [typed, setTyped] = useState<string | null>(null);
  return {
    value: typed !== null && rupees(typed) === paise ? typed : grouped(paise),
    onChange: (text: string) => {
      setTyped(text.replace(/[^\d,.]/g, ""));
      onChange(rupees(text));
    },
    onBlur: () => setTyped(null),
  };
}

function AmountField({ label, paise, onChange }: { label: string; paise: number | null; onChange: (paise: number | null) => void }) {
  const { value, onChange: type, onBlur } = useAmount(paise, onChange);
  return (
    <div className="pf-amount" onBlur={onBlur}>
      <Field label={label} inputMode="numeric" autoComplete="off" value={value} onChange={type} />
    </div>
  );
}

/** A small whole number; empty is 0. */
function CountField({ label, unit, value, max, onChange }: { label: string; unit?: string; value: number; max: number; onChange: (value: number) => void }) {
  return <Field label={label} unit={unit} inputMode="numeric" autoComplete="off" value={value === 0 ? "" : String(value)} onChange={(text) => onChange(Math.min(max, Number(text.replace(/\D/g, "").slice(0, 3))))} />;
}

function DateField({ label, iso, onChange }: { label: string; iso: string | null; onChange: (iso: string | null) => void }) {
  return <Field label={label} type="date" value={iso ?? ""} onChange={(v) => onChange(v || null)} />;
}

function Head({ title, sub }: { title: string; sub: string }) {
  return (
    <>
      <h2 className="pf-build-title">{title}</h2>
      <p className="pf-build-sub">{sub}</p>
    </>
  );
}

function Introduction({ content, edit }: SectionProps) {
  return (
    <>
      <Head title="Introduction" sub={`The whole proposal is a ${readingMinutes(content)} minute read`} />
      <div className="pf-build-fields">
        <Field label="Title" inputMode="text" maxLength={120} autoComplete="off" value={content.title} onChange={(title) => edit((c) => ({ ...c, title }))} />
        <TextArea label="Introduction" maxLength={1200} value={content.intro} onChange={(intro) => edit((c) => ({ ...c, intro }))} />
      </div>
    </>
  );
}

function LineEditor({ line, edit, onClose, onRemove }: { line: Line; edit: SectionProps["edit"]; onClose: () => void; onRemove: () => void }) {
  const set = (patch: Partial<Line>) => edit((c) => patchLine(c, line.id, patch));
  const { value, onChange, onBlur } = useAmount(line.pricePaise, (pricePaise) => set({ pricePaise }));
  return (
    <EditRow label={line.title || "New line"} onClose={onClose} onMove={(by) => edit((c) => moveLine(c, line.id, by))} onRemove={onRemove}>
      <div className="slr">
        <label className="slt">
          <span className="sr-only">What it is</span>
          <input autoFocus maxLength={120} autoComplete="off" placeholder="What it is" value={line.title} onChange={(e) => set({ title: e.target.value })} />
        </label>
        <label className="slp">
          <span className="sr-only">Price in rupees</span>
          <input inputMode="numeric" autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} />
        </label>
      </div>
      <label className="sln">
        <span className="sr-only">One line about it</span>
        <textarea maxLength={400} rows={2} placeholder="One line about it. A price of 0 reads as Included." value={line.note} onChange={(e) => set({ note: e.target.value })} />
      </label>
    </EditRow>
  );
}

function Scope({ content, edit, go }: SectionProps) {
  const find = (id: string) => content.phases.flatMap((p) => p.lines).find((l) => l.id === id);
  const drop = (id: string) => edit((c) => ({ ...c, phases: c.phases.map((p) => ({ ...p, lines: without(p.lines, id) })) }));
  const rows = useOpenRow({
    blank: (id) => {
      const l = find(id);
      return Boolean(l && !l.title.trim() && !l.note.trim() && l.pricePaise === null);
    },
    drop,
  });
  const lines = content.phases.flatMap((p) => p.lines);
  const priced = lines.filter((l) => l.pricePaise !== null).length;
  const add = (phaseId: string) => {
    const line: Line = { id: newId(), title: "", note: "", pricePaise: null };
    rows.show(line.id);
    edit((c) => ({ ...c, phases: c.phases.map((p) => (p.id === phaseId ? { ...p, lines: [...p.lines, line] } : p)) }));
  };
  const remove = (line: Line, phaseId: string, index: number) => {
    drop(line.id);
    rows.removed(`add-${phaseId}`);
    toast(`Removed ${line.title.trim() || "the line"}`, { undo: () => edit((c) => ({ ...c, phases: c.phases.map((p) => (p.id === phaseId ? { ...p, lines: putBack(p.lines, line, index) } : p)) })) });
  };
  return (
    <>
      <Head title="Scope of work" sub={lines.length === 0 ? "The price is the sum of the lines here" : `${count(priced, "priced line")} in ${count(content.phases.length, "phase")}, ${formatRupees(total(content))}`} />
      <div className="pf-build-groups">
        {content.phases.map((p) => (
          <Group key={p.id} label={p.name.trim() || "Untitled phase"} sub={rangeLabel(p.startIso, p.endIso)} amount={formatRupees(phaseTotal(p))}>
            {p.lines.map((l, i) =>
              rows.open === l.id ? (
                <LineEditor key={l.id} line={l} edit={edit} onClose={() => rows.close(`add-${p.id}`)} onRemove={() => remove(l, p.id, i)} />
              ) : (
                <Row
                  key={l.id}
                  id={l.id}
                  title={l.title.trim() || "Untitled line"}
                  note={l.note.trim()}
                  value={l.pricePaise ? grouped(l.pricePaise) : priceWord(l.pricePaise)}
                  words={!l.pricePaise}
                  onOpen={() => rows.show(l.id)}
                  onMove={(by) => edit((c) => moveLine(c, l.id, by))}
                />
              ),
            )}
            {p.lines.length < 40 && (
              <Add id={`add-${p.id}`} onClick={() => add(p.id)}>
                Add a line
              </Add>
            )}
          </Group>
        ))}
        {content.phases.length === 0 && (
          <Add id="add-phase" onClick={() => go("dates")}>
            Add a phase in Dates first
          </Add>
        )}
      </div>
      <div className="pf-build-fields">
        <TextArea label="Not included, one thing on each line" maxLength={2000} value={content.notIncluded} onChange={(notIncluded) => edit((c) => ({ ...c, notIncluded }))} />
      </div>
    </>
  );
}

function Dates({ content, edit }: SectionProps) {
  const { startIso, endIso } = span(content);
  const rows = useOpenRow({
    blank: (id) => {
      const p = content.phases.find((x) => x.id === id);
      return Boolean(p && !p.name.trim() && !p.note.trim() && !p.startIso && !p.endIso && p.lines.length === 0);
    },
    drop: (id) => edit((c) => ({ ...c, phases: without(c.phases, id) })),
  });
  const add = () => {
    const id = newId();
    rows.show(id);
    edit((c) => ({ ...c, phases: [...c.phases, { id, name: "", startIso: null, endIso: null, note: "", lines: [] }] }));
  };
  return (
    <>
      <Head title="Dates" sub={rangeLabel(startIso, endIso) || "No dates yet"} />
      <div className="pf-build-rows">
        {content.phases.map((p, i) => {
          const set = (patch: Partial<typeof p>) => edit((c) => ({ ...c, phases: patchIn(c.phases, p.id, patch) }));
          const move: Move = (by) => edit((c) => ({ ...c, phases: moveIn(c.phases, p.id, by) }));
          const name = p.name.trim() || "Untitled phase";
          return rows.open === p.id ? (
            <EditRow
              key={p.id}
              label={name}
              onClose={() => rows.close("add-phase")}
              onMove={move}
              onRemove={() => {
                edit((c) => ({ ...c, phases: without(c.phases, p.id) }));
                rows.removed("add-phase");
                toast(`Removed ${name}${p.lines.length ? ` and its ${count(p.lines.length, "line")}` : ""}`, { undo: () => edit((c) => ({ ...c, phases: putBack(c.phases, p, i) })) });
              }}
            >
              <div className="pf-edit-grid" data-cols="dates">
                <Field label="Phase" inputMode="text" autoFocus maxLength={60} autoComplete="off" value={p.name} onChange={(v) => set({ name: v })} />
                <DateField label="Starts" iso={p.startIso} onChange={(v) => set({ startIso: v })} />
                <DateField label="Ends" iso={p.endIso} onChange={(v) => set({ endIso: v })} />
              </div>
              <Field label="One line about it" inputMode="text" maxLength={200} autoComplete="off" value={p.note} onChange={(note) => set({ note })} />
            </EditRow>
          ) : (
            <Row key={p.id} id={p.id} title={name} note={p.note.trim()} value={rangeLabel(p.startIso, p.endIso) || "No dates yet"} words onOpen={() => rows.show(p.id)} onMove={move} />
          );
        })}
        {content.phases.length < 12 && (
          <Add id="add-phase" onClick={add}>
            Add a phase
          </Add>
        )}
      </div>
    </>
  );
}

function Needs({ content, edit, contactName }: SectionProps) {
  const rows = useOpenRow({
    blank: (id) => {
      const n = content.needs.find((x) => x.id === id);
      return Boolean(n && !n.label.trim() && !n.dateIso);
    },
    drop: (id) => edit((c) => ({ ...c, needs: without(c.needs, id) })),
  });
  const add = () => {
    const id = newId();
    rows.show(id);
    edit((c) => ({ ...c, needs: [...c.needs, { id, label: "", dateIso: null }] }));
  };
  return (
    <>
      <Head title="What we need from them" sub={`What ${firstName(contactName)} sends or signs off, and by when`} />
      <div className="pf-build-rows">
        {content.needs.map((n, i) => {
          const set = (patch: Partial<typeof n>) => edit((c) => ({ ...c, needs: patchIn(c.needs, n.id, patch) }));
          const move: Move = (by) => edit((c) => ({ ...c, needs: moveIn(c.needs, n.id, by) }));
          const label = n.label.trim() || "Untitled";
          return rows.open === n.id ? (
            <EditRow
              key={n.id}
              label={label}
              onClose={() => rows.close("add-need")}
              onMove={move}
              onRemove={() => {
                edit((c) => ({ ...c, needs: without(c.needs, n.id) }));
                rows.removed("add-need");
                toast(`Removed ${label}`, { undo: () => edit((c) => ({ ...c, needs: putBack(c.needs, n, i) })) });
              }}
            >
              <div className="pf-edit-grid" data-cols="need">
                <Field label="What" inputMode="text" autoFocus maxLength={120} autoComplete="off" value={n.label} onChange={(v) => set({ label: v })} />
                <DateField label="By" iso={n.dateIso} onChange={(v) => set({ dateIso: v })} />
              </div>
            </EditRow>
          ) : (
            <Row key={n.id} id={n.id} title={label} value={n.dateIso ? shortDate(n.dateIso) : "No date yet"} words onOpen={() => rows.show(n.id)} onMove={move} />
          );
        })}
        {content.needs.length < 30 && (
          <Add id="add-need" onClick={add}>
            Add something we need
          </Add>
        )}
      </div>
      <div className="pf-build-fields">
        <TextArea label="What happens if it's late" maxLength={600} value={content.needsNote} onChange={(needsNote) => edit((c) => ({ ...c, needsNote }))} />
      </div>
    </>
  );
}

function Payments({ content, edit, contactName }: SectionProps) {
  const who = firstName(contactName);
  const { monthly } = content;
  const amounts = paymentAmounts(content);
  const sum = shares(content);
  const rows = useOpenRow({
    blank: (id) => {
      const p = content.payments.find((x) => x.id === id);
      return Boolean(p && !p.when.trim() && !p.aboutIso);
    },
    drop: (id) => edit((c) => ({ ...c, payments: without(c.payments, id) })),
  });
  const add = () => {
    const id = newId();
    rows.show(id);
    // what is left to reach 100 is nearly always the share it needs
    edit((c) => ({ ...c, payments: [...c.payments, { id, when: "", share: Math.max(0, 100 - shares(c)), aboutIso: null }] }));
  };
  const setMonthly = (patch: Partial<NonNullable<typeof monthly>>) => edit((c) => (c.monthly ? { ...c, monthly: { ...c.monthly, ...patch } } : c));
  return (
    <>
      <Head title="Payments" sub={monthly ? `One price, or by the month. ${who} picks one when accepting.` : "One price, paid in parts"} />
      <div className="pf-build-groups">
        <Group label="One price" sub="from the scope" amount={formatRupees(total(content))}>
          {content.payments.map((p, i) => {
            const set = (patch: Partial<typeof p>) => edit((c) => ({ ...c, payments: patchIn(c.payments, p.id, patch) }));
            const move: Move = (by) => edit((c) => ({ ...c, payments: moveIn(c.payments, p.id, by) }));
            const when = p.when.trim() || "Untitled payment";
            const first = i === 0;
            return rows.open === p.id ? (
              <EditRow
                key={p.id}
                label={when}
                onClose={() => rows.close("add-payment")}
                onMove={move}
                onRemove={() => {
                  edit((c) => ({ ...c, payments: without(c.payments, p.id) }));
                  rows.removed("add-payment");
                  toast(`Removed ${when}`, { undo: () => edit((c) => ({ ...c, payments: putBack(c.payments, p, i) })) });
                }}
              >
                <div className="pf-edit-grid" data-cols={first ? "first" : "payment"}>
                  <Field label="When" inputMode="text" autoFocus maxLength={60} autoComplete="off" value={p.when} onChange={(v) => set({ when: v })} />
                  <CountField label="Share" unit="%" max={100} value={p.share} onChange={(share) => set({ share })} />
                  {!first && <DateField label="About" iso={p.aboutIso} onChange={(v) => set({ aboutIso: v })} />}
                </div>
              </EditRow>
            ) : (
              <Row
                key={p.id}
                id={p.id}
                title={when}
                note={`${p.share}%${first ? ", invoiced when they accept" : p.aboutIso ? `, about ${shortDate(p.aboutIso)}` : ""}`}
                value={grouped(amounts[i] ?? 0)}
                onOpen={() => rows.show(p.id)}
                onMove={move}
              />
            );
          })}
          {content.payments.length > 0 && sum !== 100 && <p className="pf-build-warn">The shares add up to {sum}%, not 100%.</p>}
          {content.payments.length < 12 && (
            <Add id="add-payment" onClick={add}>
              Add a payment
            </Add>
          )}
        </Group>
        {monthly ? (
          <Group label="By the month" sub="optional" amount={formatRupees(monthly.pricePaise)}>
            <div className="pf-edit-grid pf-monthly" data-cols="monthly">
              <AmountField label="Price a month" paise={monthly.pricePaise || null} onChange={(paise) => setMonthly({ pricePaise: paise ?? 0 })} />
              <CountField label="Our days a month" max={31} value={monthly.days} onChange={(days) => setMonthly({ days })} />
              <CountField label="For at least" unit="months" max={60} value={monthly.months} onChange={(months) => setMonthly({ months })} />
            </div>
            <Add
              id="monthly"
              onClick={() => {
                edit((c) => ({ ...c, monthly: null }));
                toast("Removed the monthly price", { undo: () => edit((c) => (c.monthly ? c : { ...c, monthly })) });
                focusOn("monthly");
              }}
            >
              Remove the monthly price
            </Add>
          </Group>
        ) : (
          <Add id="monthly" onClick={() => edit((c) => ({ ...c, monthly: { pricePaise: 0, days: 0, months: 0 } }))}>
            Offer a monthly price too
          </Add>
        )}
      </div>
    </>
  );
}

function Terms({ content, edit, contactName, todayIso }: SectionProps) {
  const usual = usualValidity(todayIso);
  return (
    <>
      <Head title="Terms" sub={`${firstName(contactName)} reads these again before signing`} />
      <div className="pf-build-fields">
        <div className="pf-valid">
          <DateField label="Valid until" iso={content.validUntilIso} onChange={(validUntilIso) => edit((c) => ({ ...c, validUntilIso }))} />
          {content.validUntilIso !== usual && (
            <Button tone="ghost" onClick={() => edit((c) => ({ ...c, validUntilIso: usual }))}>
              30 days from today
            </Button>
          )}
        </div>
        <TextArea label="Revisions" maxLength={600} value={content.revisions} onChange={(revisions) => edit((c) => ({ ...c, revisions }))} />
        <TextArea label="After launch" maxLength={600} value={content.afterLaunch} onChange={(afterLaunch) => edit((c) => ({ ...c, afterLaunch }))} />
      </div>
    </>
  );
}

const MAX_PROJECTS = 6;

function Projects({ content, edit }: SectionProps) {
  const picked = content.projects;
  return (
    <>
      <Head title="Recent projects" sub={picked.length === MAX_PROJECTS ? "Six is the most it shows" : "Case studies linked at the end, up to six"} />
      <div className="pf-build-fields">
        <div className="chips">
          {caseStudies.map((p) => {
            const on = picked.includes(p.slug);
            return (
              <ToggleChip key={p.slug} on={on} onToggle={() => edit((c) => (on ? { ...c, projects: c.projects.filter((s) => s !== p.slug) } : c.projects.length < MAX_PROJECTS ? { ...c, projects: [...c.projects, p.slug] } : c))}>
                {p.name}
              </ToggleChip>
            );
          })}
        </div>
      </div>
    </>
  );
}

export const sectionViews: Record<SectionId, (props: SectionProps) => ReactNode> = {
  intro: Introduction,
  scope: Scope,
  dates: Dates,
  needs: Needs,
  payments: Payments,
  terms: Terms,
  projects: Projects,
};
