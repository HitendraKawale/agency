"use client";

/** An on/off switch. The knob slides; the track and knob tone fade (motion.css). */
export function Toggle({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className="tg" data-pf="Toggle" data-on={on ? "true" : "false"} onClick={() => onChange(!on)}>
      <span className="tgk" />
    </button>
  );
}
