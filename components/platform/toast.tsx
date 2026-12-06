"use client";

// One toast at a time, bottom centre, for what went wrong after the screen already changed: an edit the
// server refused rolls back and says why here (DIRECTION.md, "a failure rolls them back with a toast").
// Base UI's Toast announces it to screen readers. `toast("…")` works from anywhere in /admin.
import { Toast } from "@base-ui/react/toast";
import { pfPortal } from "@/components/platform/fonts";

const manager = Toast.createToastManager();

/** Show `message` for four seconds. */
export const toast = (message: string) => manager.add({ description: message, timeout: 4000 });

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
  const { toasts } = Toast.useToastManager();
  return toasts.map((t) => (
    <Toast.Root key={t.id} toast={t} className="pf-pop pop pf-toast">
      <Toast.Description />
    </Toast.Root>
  ));
}
