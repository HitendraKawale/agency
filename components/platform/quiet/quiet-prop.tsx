// How long a client has had the next move, in the peek and on the Client page. Nothing while it is ours.
import { PropRow } from "@/components/platform/primitives";
import type { PipelineRow } from "@/lib/platform/pipeline";

export function QuietProp({ row }: { row: PipelineRow }) {
  const { wait, held } = row;
  if (!wait && !held) return null;
  const note = held ? "clock stopped" : wait?.nudged ? "nudged today" : null;
  return (
    <PropRow label="Waiting">
      {wait ? wait.days === 0 ? "Since today" : `${wait.days} ${wait.days === 1 ? "day" : "days"}` : <span className="dim">Clock stopped</span>}
      {wait && note && <span className="dim">{note}</span>}
    </PropRow>
  );
}
