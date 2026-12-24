"use client";

// One toast at a time, bottom centre: why an edit rolled back, or what an edit did with a way to undo it (Doop
// "a toast with Undo after a property change"). Cmd Z does the same as its button while it is up.
// Base UI's Toast announces it to screen readers. `toast("…")` works from anywhere in /admin.
import { Toast } from "@base-ui/react/toast";
import { useEffect } from "react";
import { isTyping } from "@/components/platform/admin/go-keys";
import { pfPortal } from "@/components/platform/fonts";

const manager = Toast.createToastManager();
let last: string | null = null;
let undoable: { id: string; run: () => void } | null = null;

/**
 * Show `message` for four seconds, or six with something to undo (`ms` when the undo has its own deadline, as a
 * reply's does). `about` is what it happened to. `undo` runs at most once.
 */
export function toast(message: string, { about, undo, ms = undo ? 6000 : 4000 }: { about?: string; undo?: () => void; ms?: number } = {}) {
  const run = undo && (() => {
    if (undoable?.id !== id) return;
    undoable = null;
    manager.close(id);
    undo();
  });
  // the new one takes the old one's place
  if (last) manager.close(last);
  const id: string = manager.add({
    title: about ? message : undefined,
    description: about ?? message,
    timeout: ms,
    actionProps: run ? { onClick: run } : undefined,
    onClose: () => {
      if (undoable?.id === id) undoable = null;
    },
  });
  last = id;
  undoable = run ? { id, run } : null;
}

export function Toaster() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "z" || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || !undoable) return;
      // in a field with words in it, Cmd Z is the field's own undo; the composer a reply just left is empty
      if (isTyping(e.target) && (e.target as HTMLInputElement).value !== "") return;
      e.preventDefault();
      undoable.run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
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
  const { toasts } = Toast.useToastManager();
  return toasts.map((t) => (
    <Toast.Root key={t.id} toast={t} className="pf-pop pop pf-toast">
      {t.title && <Toast.Title render={<span />} />}
      <Toast.Description render={<span />} className={t.title ? "dim" : undefined} />
      {t.actionProps && (
        <Toast.Action className="btn" data-pf="Button" data-tone="ghost" data-size="sm">
          <span>Undo</span>
          <kbd className="bk">⌘Z</kbd>
        </Toast.Action>
      )}
    </Toast.Root>
  ));
}
