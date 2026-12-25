"use client";

import { useOptimistic, useRef, useTransition } from "react";
import { setAutomationAction } from "@/app/(platform)/admin/settings/automations";
import { toast } from "@/components/platform/toast";
import { Toggle } from "@/components/platform/toggle";
import { automationLabel, type AutomationState } from "@/lib/automation-list";
import { istDate, shortDate } from "@/lib/platform/format";
import { notSaved } from "@/lib/server/saved";
import "./automations.css";

/** What writes to clients by itself, one switch each. All of it is off until someone here turns it on, and nothing that was due before then goes. */
export function AutomationSettings({ automations, me, todayIso }: { automations: AutomationState[]; me: string; todayIso: string }) {
  const [shown, flip] = useOptimistic(automations, (all, { id, on }: Pick<AutomationState, "id" | "on">) => all.map((a) => (a.id === id ? { ...a, on, by: me, atIso: null } : a)));
  const [, start] = useTransition();
  const running = useRef(false);
  const set = ({ id }: AutomationState, on: boolean) => {
    if (running.current) return;
    running.current = true;
    start(async () => {
      flip({ id, on });
      const result = await setAutomationAction({ id, on }).catch(() => notSaved());
      running.current = false;
      toast(result.ok ? `${automationLabel[id].name} ${on ? "on" : "off"}` : result.message);
    });
  };
  return (
    <section className="pf-auto" aria-label="Emails that go by themselves">
      <h2>Emails that go by themselves</h2>
      <div className="pf-set-group">
        {shown.map((a) => (
          <div key={a.id} className="pf-way">
            <div>
              <strong>{automationLabel[a.id].name}</strong>
              <p>{automationLabel[a.id].does}</p>
              {a.on && a.by && (
                <p className="pf-auto-by">
                  {a.by} turned it on {a.atIso && istDate(new Date(a.atIso)) !== todayIso ? shortDate(istDate(new Date(a.atIso))) : "today"}
                </p>
              )}
            </div>
            <Toggle label={automationLabel[a.id].name} on={a.on} onChange={(on) => set(a, on)} />
          </div>
        ))}
      </div>
    </section>
  );
}
