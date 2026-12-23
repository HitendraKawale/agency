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
 */
export function FormDialog<A extends object>({
  title,
  open,
  onOpenChange,
  submit,
  onSubmit,
  onSaved,
  error,
  onError,
  children,
}: {
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** the primary button's label */
  submit: string;
  onSubmit: () => Promise<Saved<A>>;
  onSaved?: (result: { ok: true } & A) => void;
  error: string | null;
  onError: (message: string | null) => void;
  children: ReactNode;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [saving, startSaving] = useTransition();
  const save = () => {
    if (saving) return;
    onError(null);
    startSaving(async () => {
      const result = await onSubmit().catch(() => ({ ok: false as const, message: "Didn't save. Try again." }));
      if (!result.ok) return onError(result.message);
      onOpenChange(false);
      onSaved?.(result);
    });
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="pf-sheet-backdrop pf-form-backdrop" />
        <div {...pfPortal}>
          <Dialog.Popup className="pf-pop pop pf-form" data-pf-modal initialFocus={() => form.current?.querySelector<HTMLElement>("input, textarea") ?? true}>
            <form
              ref={form}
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
              <div className="pf-form-grid">{children}</div>
              <div className="pf-form-foot">
                <p role="alert">{error}</p>
                <Button tone="ghost" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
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
