"use client";

import { Toggle } from "@/components/platform/toggle";
import { abilities, abilityLabel, type Ability } from "@/lib/crew/access";

/** The switches an admin sets for a member. */
export function Can({ can, onChange }: { can: readonly Ability[]; onChange: (can: Ability[]) => void }) {
  return (
    <div className="pf-can">
      {abilities.map((a) => (
        <div key={a}>
          <span>
            <strong>{abilityLabel[a].name}</strong>
            <p>{abilityLabel[a].does}</p>
          </span>
          <Toggle label={abilityLabel[a].name} on={can.includes(a)} onChange={(on) => onChange(abilities.filter((x) => (x === a ? on : can.includes(x))))} />
        </div>
      ))}
    </div>
  );
}
