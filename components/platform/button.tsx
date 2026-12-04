import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { Icon, type IconName } from "./icon";
import { Tip } from "./tooltip";

type Tone = "primary" | "quiet" | "ghost";

/**
 * Compact and never full width: 28px in /admin, 32px in /c with a 44px hit area (platform.css). One primary
 * button per page. `hint` is the key that does the same thing, shown inside the button.
 */
export function Button({
  tone = "quiet",
  size = "sm",
  hint,
  flash,
  children,
  ...rest
}: { tone?: Tone; size?: "sm" | "md"; hint?: string; flash?: number; children: ReactNode } & ComponentProps<"button">) {
  return (
    <button type="button" className="btn" data-pf="Button" data-tone={tone} data-size={size} {...rest}>
      <span>{children}</span>
      {hint && (
        <kbd key={flash} className="bk" data-flash={flash ? "" : undefined}>
          {hint}
        </kbd>
      )}
    </button>
  );
}

/** A button that goes somewhere; same look as Button. */
export function ButtonLink({ tone = "quiet", size = "sm", hint, children, ...rest }: { tone?: Tone; size?: "sm" | "md"; hint?: string; children: ReactNode } & ComponentProps<typeof Link>) {
  return (
    <Link className="btn" data-pf="Button" data-tone={tone} data-size={size} {...rest}>
      <span>{children}</span>
      {hint && <kbd className="bk">{hint}</kbd>}
    </Link>
  );
}

/** A 28px square icon button with its tooltip. The label is the accessible name and the tooltip text. */
export function IconButton({
  icon,
  label,
  keys,
  pressed,
  ...rest
}: { icon: IconName; label: string; keys?: string[]; pressed?: boolean } & Omit<ComponentProps<"button">, "children">) {
  return (
    <Tip label={label} keys={keys}>
      <button type="button" className="ib" data-pf="IconButton" aria-label={label} aria-pressed={pressed} {...rest}>
        <Icon name={icon} />
      </button>
    </Tip>
  );
}
