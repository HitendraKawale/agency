import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Icon, type IconName } from "./icon";

/** A key hint. Pass `flash` (a counter that changes on each press) to replay the flash when its key is pressed. */
export function Kbd({ k, flash }: { k: string; flash?: number }) {
  return (
    <kbd key={flash} className="kbd" data-pf="Kbd" data-flash={flash ? "" : undefined}>
      {k}
    </kbd>
  );
}

/** Initials only, no photos in the product UI. */
export function Avatar({ initials, size = "sm", title }: { initials: string; size?: "sm" | "lg"; title?: string }) {
  return (
    <span className="av" data-pf="Avatar" data-size={size} title={title}>
      {initials}
    </span>
  );
}

/** A property or filter pill. A tone adds a 6px state dot; the label is the word that names it. */
export function Chip({
  tone = "none",
  label,
  value,
  icon,
}: {
  tone?: "none" | "new" | "sent" | "attention" | "good" | "bad";
  label: string;
  value?: string;
  icon?: IconName;
}) {
  return (
    <span className="chip" data-pf="Chip" data-tone={tone}>
      <span className="cdot" />
      <span className="ci">{icon && <Icon name={icon} />}</span>
      <span className="cl">{label}</span>
      {value && <span className="cv">{value}</span>}
    </span>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <div className="sl" data-pf="SectionLabel">
      {children}
    </div>
  );
}

/** A tab in a list header. */
export function ViewTab({ active, children, ...rest }: { active?: boolean; children: ReactNode } & React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span className="vt" data-pf="ViewTab" data-active={active ? "true" : "false"} {...rest}>
      {children}
    </span>
  );
}

/** The properties column: a muted label, then the value. */
export function PropRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="pr" data-pf="PropRow">
      <span className="prl">{label}</span>
      <span className="prv">{children}</span>
    </div>
  );
}

/**
 * A labelled input with its unit inside, on the right. The field's edge is the one border the platform draws,
 * and it brightens while the field has focus.
 */
export function Field({
  label,
  unit,
  value,
  onChange,
  inputMode = "decimal",
  tone = "crew",
  ...input
}: {
  tone?: "crew" | "client";
  label: string;
  /** shown inside, on the right; none for a field like an email */
  unit?: string;
  value: string;
  onChange: (value: string) => void;
  inputMode?: "decimal" | "numeric" | "text" | "email";
} & Pick<ComponentProps<"input">, "type" | "name" | "autoComplete" | "autoFocus" | "required" | "disabled" | "maxLength">) {
  return (
    <label className="fd" data-pf="Field" data-tone={tone}>
      <span className="fdl">{label}</span>
      <span className="fdb">
        <input className="fdv" inputMode={inputMode} value={value} onChange={(e) => onChange(e.target.value)} {...input} />
        {unit && <span className="fdu">{unit}</span>}
      </span>
    </label>
  );
}

/** The same field with room for a few lines. */
export function TextArea({ label, value, onChange, ...input }: { label: string; value: string; onChange: (value: string) => void } & Pick<ComponentProps<"textarea">, "name" | "required" | "maxLength">) {
  return (
    <label className="fd pf-fd-area" data-pf="Field" data-tone="crew">
      <span className="fdl">{label}</span>
      <span className="fdb">
        <textarea className="fdv" value={value} onChange={(e) => onChange(e.target.value)} {...input} />
      </span>
    </label>
  );
}

/** A list or page with nothing in it: an icon, what is true, the one fact worth knowing, and at most one action. */
export function StateNotice({ lead, title, body, action, meta }: { lead: ReactNode; title: string; body: string; action?: ReactNode; meta?: string }) {
  return (
    <div className="sn" data-pf="StateNotice" data-tone="crew">
      <span className="sng">{lead}</span>
      <h2 className="snt">{title}</h2>
      <p className="snb">{body}</p>
      {action && <div className="sna">{action}</div>}
      {meta && <p className="snm">{meta}</p>}
    </div>
  );
}

/** A project's favicon from R2, or the neutral tile when there is none. */
export function ProjectIcon({ src, size = "sm" }: { src: string | null; size?: "xs" | "sm" | "lg" }) {
  return (
    <span className="pi" data-pf="ProjectIcon" data-size={size} aria-hidden>
      {/* the stored icon is a user-supplied file, so it is shown as is and not through next/image */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src && <img src={src} alt="" width={16} height={16} style={{ width: "100%", height: "100%" }} />}
    </span>
  );
}

/** A line in an activity feed: who did what and when, with an optional quoted message. */
export function ActivityItem({ initials, action, when, quote }: { initials: string; action: string; when: string; quote?: string }) {
  return (
    <li className="ai" data-pf="ActivityItem">
      <span className="aiav">{initials}</span>
      <div className="aib">
        <span className="aia">{action}</span>
        <span className="aiw"> · {when}</span>
        {quote && <p className="aiq">{quote}</p>}
      </div>
    </li>
  );
}

/** A property you can show or hide in Display options. */
export function ToggleChip({ on, onToggle, children }: { on: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <button type="button" className={cn("tc")} data-pf="ToggleChip" data-on={on ? "true" : "false"} aria-pressed={on} onClick={onToggle}>
      {children}
    </button>
  );
}
