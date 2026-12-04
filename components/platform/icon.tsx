import { createElement } from "react";
import { iconShapes, type IconName } from "./icon-shapes";

export type { IconName };

/** The Doop Icon: a 16px stroke icon that takes its colour from the text around it. Always decorative; label the button, not the icon. */
export function Icon({ name }: { name: IconName }) {
  return (
    <span className="ic" data-pf="Icon" data-name={name} aria-hidden>
      <svg data-n={name} viewBox="0 0 24 24">
        {iconShapes[name].map(([tag, attrs], i) => createElement(tag, { key: i, ...attrs }))}
      </svg>
    </span>
  );
}
