"use client";

// The project's icon in the Client page's breadcrumb (Doop R9). For crew who may change projects it opens a popover: fetch the
// icon from a site (filled in from the client's email), upload an image, or remove it. POSTs to /admin/icons/<project>
// (lib/icons/form.ts). Without `projects`, or on the fixtures, it is only the icon.
import { Popover } from "@base-ui/react/popover";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useMay } from "@/components/platform/access";
import { Button } from "@/components/platform/button";
import { pfPortal } from "@/components/platform/fonts";
import { Field, ProjectIcon } from "@/components/platform/primitives";

type Props = { projectId: string; name: string; src: string | null; source: string | null; domain: string | null; live: boolean };

/** "From lumenclinics.in", "Uploaded by Aryan", or nothing yet. */
const said = (source: string | null) => (!source ? "No icon yet" : source.startsWith("uploaded by ") ? `Uploaded by ${source.slice(12)}` : `From ${source}`);

export function IconPicker({ projectId, name, src: initial, source: initialSource, domain, live }: Props) {
  const may = useMay("projects");
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [src, setSrc] = useState(initial);
  const [source, setSource] = useState(initialSource);
  const [site, setSite] = useState(domain ?? "");
  const [busy, setBusy] = useState<"fetch" | "upload" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!may || !live) return <ProjectIcon src={src} size="xs" />;

  const send = async (what: "fetch" | "upload" | "remove", form: FormData) => {
    setBusy(what);
    setError(null);
    try {
      const res = await fetch(`/admin/icons/${encodeURIComponent(projectId)}`, { method: "POST", body: form });
      const body = (await res.json().catch(() => ({ error: "That didn't save. Try again." }))) as { icon?: string | null; source?: string | null; error?: string };
      if (!res.ok || body.error) return setError(body.error ?? "That didn't save. Try again.");
      setSrc(body.icon ?? null);
      setSource(body.source ?? null);
      router.refresh();
    } catch {
      setError("You're offline. Try again once you're connected.");
    } finally {
      setBusy(null);
    }
  };
  const one = (key: string, value: string | Blob) => {
    const form = new FormData();
    form.set(key, value);
    return form;
  };

  return (
    <Popover.Root open={open} onOpenChange={(o) => (setOpen(o), setError(null))}>
      <Popover.Trigger className="pf-icon-trigger" aria-label={`Change ${name}'s icon`}>
        <ProjectIcon src={src} size="xs" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={8} collisionPadding={8} {...pfPortal}>
          <Popover.Popup className="pf-pop pop pf-icon-pop" aria-label={`${name}'s icon`}>
            <div className="pf-icon-now">
              <ProjectIcon src={src} size="lg" />
              <div>
                <p className="pf-icon-name">{name}</p>
                <p className="pf-icon-from">{said(source)}</p>
              </div>
            </div>
            <form
              className="pf-icon-fetch"
              onSubmit={(e) => {
                e.preventDefault();
                if (site.trim()) void send("fetch", one("domain", site));
              }}
            >
              <Field label="Fetch from" value={site} onChange={setSite} inputMode="text" autoComplete="off" disabled={busy !== null} />
              <Button type="submit" size="md" disabled={busy !== null || !site.trim()}>
                {busy === "fetch" ? "Fetching" : "Fetch"}
              </Button>
            </form>
            <div className="pf-icon-row">
              <Button onClick={() => file.current?.click()} disabled={busy !== null}>
                {busy === "upload" ? "Uploading" : "Upload image"}
              </Button>
              {src && (
                <Button tone="ghost" onClick={() => void send("remove", one("remove", "1"))} disabled={busy !== null}>
                  {busy === "remove" ? "Removing" : "Remove"}
                </Button>
              )}
              <input
                ref={file}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/x-icon,.ico"
                hidden
                onChange={(e) => {
                  const picked = e.currentTarget.files?.[0];
                  e.currentTarget.value = "";
                  if (picked) void send("upload", one("file", picked));
                }}
              />
            </div>
            {error ? (
              <p role="alert" className="pf-icon-note pf-icon-error">
                {error}
              </p>
            ) : (
              <p className="pf-icon-note">Square, 64px or bigger. PNG, JPG, WebP or SVG.</p>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
