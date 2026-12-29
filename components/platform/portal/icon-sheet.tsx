"use client";

// The project's icon on the client's Project page (Doop R10). Tapping it opens the /c sheet (the proposal's ask sheet,
// pf-ask): upload an image, use the one on their site, or remove it. POSTs to /c/<project>/icon (lib/icons/form.ts). The crew
// looking as the client sees only the icon.
import { Dialog } from "@base-ui/react/dialog";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button, IconButton } from "@/components/platform/button";
import { pfPortal } from "@/components/platform/fonts";
import { ProjectIcon } from "@/components/platform/primitives";

type Props = { projectId: string; src: string | null; domain: string | null; editable: boolean };

export function IconSheet({ projectId, src: initial, domain, editable }: Props) {
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [src, setSrc] = useState(initial);
  const [busy, setBusy] = useState<"upload" | "fetch" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!editable) return <ProjectIcon src={src} size="sm" />;

  const send = async (what: "upload" | "fetch" | "remove", key: string, value: string | Blob) => {
    const form = new FormData();
    form.set(key, value);
    setBusy(what);
    setError(null);
    try {
      const res = await fetch(`/c/${encodeURIComponent(projectId)}/icon`, { method: "POST", body: form });
      const body = (await res.json().catch(() => ({ error: "That didn't save. Try again." }))) as { icon?: string | null; error?: string };
      if (!res.ok || body.error) return setError(body.error ?? "That didn't save. Try again.");
      setSrc(body.icon ?? null);
      setOpen(false);
      router.refresh();
    } catch {
      setError("You're offline. Try again once you're connected.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={(o) => (setOpen(o), setError(null))}>
      <Dialog.Trigger className="pf-c-icon-trigger" aria-label="Change your project's icon">
        <ProjectIcon src={src} size="sm" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <div {...pfPortal}>
          <Dialog.Backdrop className="pf-scrim pf-ask-scrim" />
          <Dialog.Popup className="pf-ask pf-c-icon-sheet">
            <span className="pf-ask-grab" aria-hidden />
            <div className="pf-ask-head">
              <span className="pf-c-icon-big">
                <ProjectIcon src={src} size="lg" />
              </span>
              <IconButton icon="close" label="Close" onClick={() => setOpen(false)} />
            </div>
            <Dialog.Title className="pf-c-icon-title">Your project&apos;s icon</Dialog.Title>
            <Dialog.Description className="pf-c-icon-what">We show it beside your project, here and in our emails.</Dialog.Description>
            <div className="pf-c-icon-ways">
              <Button size="md" tone="primary" disabled={busy !== null} onClick={() => file.current?.click()}>
                {busy === "upload" ? "Uploading" : "Upload an image"}
              </Button>
              {domain && (
                <Button size="md" disabled={busy !== null} onClick={() => void send("fetch", "domain", domain)}>
                  {busy === "fetch" ? "Fetching" : `Use the one on ${domain}`}
                </Button>
              )}
              {src && (
                <Button size="md" tone="ghost" disabled={busy !== null} onClick={() => void send("remove", "remove", "1")}>
                  {busy === "remove" ? "Removing" : "Remove"}
                </Button>
              )}
            </div>
            <p className="pf-ask-then" role={error ? "alert" : undefined} data-error={error ? "" : undefined}>
              {error ?? "Square, 64px or bigger. PNG, JPG, WebP or SVG."}
            </p>
            <input
              ref={file}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/x-icon,.ico"
              hidden
              onChange={(e) => {
                const picked = e.currentTarget.files?.[0];
                e.currentTarget.value = "";
                if (picked) void send("upload", "file", picked);
              }}
            />
          </Dialog.Popup>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
