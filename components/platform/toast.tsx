"use client";

// One toast at a time, bottom centre: what went wrong after the screen already changed (an edit the server
// refused rolls back and says why; DIRECTION.md, "a failure rolls them back with a toast"), or something that
// can still be taken back. Base UI's Toast announces it to screen readers. `toast("…")` and `toastUndo("…")`
// work from anywhere in /admin.
import { Toast } from "@base-ui/react/toast";
import { useEffect } from "react";
import { isTyping } from "@/components/platform/admin/go-keys";
import { Button } from "@/components/platform/button";
import { pfPortal } from "@/components/platform/fonts";

type Data = { undo?: () => void };
const manager = Toast.createToastManager<Data>();

/** Show `message` for four seconds. */
export const toast = (message: string) => manager.add({ description: message, timeout: 4000 });

/** Show `message` with Undo (Cmd or Ctrl Z) for `ms`; `undo` runs at most once. */
export const toastUndo = (message: string, undo: () => void, ms = 6000) => manager.add({ description: message, timeout: ms, data: { undo } });

export function Toaster() {
  return (
    <Toast.Provider toastManager={manager} limit={1}>
      <Toast.Portal>
        <Toast.Viewport className={`${pfPortal.className} pf-toasts`} style={pfPortal.style}>
          <ToastList />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  );
}

function ToastList() {
  const { toasts, close } = Toast.useToastManager<Data>();
  const undoable = toasts.find((t) => t.data?.undo && t.transitionStatus !== "ending" && !t.limited);

  useEffect(() => {
    if (!undoable) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "z") return;
      // in a field with words in it, Cmd Z is the field's own undo
      if (isTyping(e.target) && (e.target as HTMLInputElement).value !== "") return;
      e.preventDefault();
      close(undoable.id);
      undoable.data?.undo?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undoable, close]);

  return toasts.map((t) => (
    <Toast.Root key={t.id} toast={t} className="pf-pop pop pf-toast" data-undo={t.data?.undo ? "" : undefined}>
      <Toast.Description />
      {t.data?.undo && (
        <Button
          tone="ghost"
          hint="⌘Z"
          onClick={() => {
            close(t.id);
            t.data?.undo?.();
          }}
        >
          Undo
        </Button>
      )}
    </Toast.Root>
  ));
}
