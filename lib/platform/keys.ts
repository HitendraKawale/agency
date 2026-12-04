"use client";

/** A key press must not also activate a button or link the user has tabbed to (Space and Enter). */
export const onInteractive = () => {
  const a = document.activeElement;
  return a instanceof HTMLElement && /^(BUTTON|A|SUMMARY)$/.test(a.tagName);
};
