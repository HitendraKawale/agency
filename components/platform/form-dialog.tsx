"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useRef, useTransition, type ReactNode } from "react";
import { Button, IconButton } from "@/components/platform/button";
import { pfPortal } from "@/components/platform/fonts";
import type { Saved } from "@/lib/server/saved";

/**
 * A short form over the page, drawn as the Doop frame "A8 Record payment": a title, a two-column grid of
 * fields, Cancel and one primary button. Cmd or Ctrl Enter submits from any field; Escape closes. `onSubmit`
 * saves and answers with a result: the form closes when it is ok, and stays with the reason when it isn't.
 * `also` is a second way to save the same fields, beside the primary button. `foot` is what the form comes to, at the bottom left, until there is an error to say there.
 */
export function FormDialog<A extends object>({
  title,
  subtitle,
  open,
  onOpenChange,
  submit,
  onSubmit,
  also,
  onSaved,
  error,
  onError,
  foot,
  children,
}: {
  title: string;
  /** what the form is about, under its title */
  subtitle?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** the primary button's label */
  submit: string;
  onSubmit: () => Promise<Saved<A>>;
  also?: { label: string; onSubmit: () => Promise<Saved<A>> };
  onSaved?: (result: { ok: true } & A) => void;
  error: string | null;
  onError: (message: string | null) => void;
  foot?: ReactNode;
  children: ReactNode;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [saving, startSaving] = useTransition();
  const save = (write = onSubmit) => {
    if (saving) return;
    onError(null);
    startSaving(async () => {
      const result = await write().catch(() => ({ ok: false as const, message: "Didn't save. Try again." }));
      if (!result.ok) return onError(result.message);
      onOpenChange(false);
      onSaved?.(result);
    });
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <div {...pfPortal}>
          <Dialog.Backdrop className="pf-scrim pf-form-scrim" />
          <Dialog.Popup className="pf-overlay pop pf-form" data-pf-modal initialFocus={() => form.current?.querySelector<HTMLElement>("input, textarea") ?? true}>
            <form
              ref={form}
              onChange={() => error && onError(null)}
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey)) return;
                e.preventDefault();
                form.current?.requestSubmit();
              }}
            >
              <div className="pf-form-head">
                <Dialog.Title>{title}</Dialog.Title>
                <IconButton icon="close" label="Close" keys={["Esc"]} onClick={() => onOpenChange(false)} />
              </div>
              {subtitle && <Dialog.Description className="pf-form-sub">{subtitle}</Dialog.Description>}
              <div className="pf-form-grid">{children}</div>
              <div className="pf-form-foot">
                <p role="alert">{error ?? <span className="dim">{foot}</span>}</p>
                <Button tone="ghost" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
                {also && (
                  <Button disabled={saving} onClick={() => save(also.onSubmit)}>
                    {also.label}
                  </Button>
                )}
                <Button type="submit" tone="primary" hint="⌘↵" disabled={saving}>
                  {submit}
                </Button>
              </div>
            </form>
          </Dialog.Popup>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
