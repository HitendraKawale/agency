"use client";

import { useMay } from "@/components/platform/access";
import { memo } from "react";
import { Avatar, Chip, ProjectIcon } from "@/components/platform/primitives";
import { MorphGlyph } from "@/components/platform/status-glyph";
import { agoLabel, dueLabel, formatRupees } from "@/lib/platform/format";
import { rowGlyph, rowLine, stepWord, type Crew, type Display, type PipelineRow } from "@/lib/platform/pipeline";

type Props = {
  row: PipelineRow;
  owner: Crew | undefined;
  properties: Display["properties"];
  /** the step is named in each row only when the groups are not already steps */
  showStep: boolean;
  state: "rest" | "selected" | "live";
  focused: boolean;
  todayIso: string;
  onPick: (id: string, e: React.MouseEvent) => void;
  onOpen: (id: string) => void;
};

/** One project in the Pipeline: a Doop ListRow whose slots are filled from the row and the Display options. */
export const PipelineListRow = memo(function PipelineListRow({ row, owner, properties: p, showStep, state, focused, todayIso, onPick, onOpen }: Props) {
  const priced = useMay("money");
  // a source only matters while the project is still a request; after that it lives in the peek
  const sourceChip = p.source && row.step === "request";
  const referrerChip = p.referrer && row.source.referrer && !sourceChip;
  return (
    <div
      className="lr"
      data-pf="ListRow"
      data-row-id={row.id}
      data-state={state}
      data-focused={focused ? "true" : "false"}
      role="option"
      aria-selected={state === "selected"}
      onClick={(e) => onPick(row.id, e)}
      onDoubleClick={() => onOpen(row.id)}
    >
      <span className="lrs" />
      <span className="lrl">
        <MorphGlyph state={rowGlyph(row)} />
      </span>
      {p.favicon && (
        <span className="lri">
          <ProjectIcon src={row.favicon} />
        </span>
      )}
      <span className="lrt">{row.name}</span>
      <span className="lrsub">{showStep ? `${stepWord(row)} · ${rowLine(row)}` : rowLine(row)}</span>
      <span className="lrsp" />
      <span className="lrr">
        {sourceChip && <Chip label={row.source.label} value={row.source.referrer} />}
        {referrerChip && <Chip label="Referred by" value={row.source.referrer} />}
        {row.flag && <Chip tone={row.flag.tone} label={row.flag.label} />}
        {p.value && priced && (row.valuePaise === null ? <span className="amt amt-none">—</span> : <span className="amt">{formatRupees(row.valuePaise)}</span>)}
        {p.owner && owner && <Avatar initials={owner.initials} title={owner.name} />}
      </span>
      {p.activity && <span className="lrm">{agoLabel(row.activityIso, todayIso)}</span>}
      {p.deadline && <span className="lrm">{dueLabel(row.dueIso, todayIso)}</span>}
    </div>
  );
});
