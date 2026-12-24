"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { pfPortal } from "@/components/platform/fonts";
import { Icon } from "@/components/platform/icon";
import { Kbd, ProjectIcon, SectionLabel } from "@/components/platform/primitives";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { signOut } from "@/lib/auth/client";
import { searchCommands, type Command, type CommandLead, type StaticCommand } from "@/lib/platform/commands";
import { Cursor } from "@/components/platform/cursor";
import { usePageCommands } from "@/lib/platform/page-commands";

/** Open the command menu from anywhere: the sidebar's search button sends this. */
export const openCommandMenu = () => window.dispatchEvent(new Event("pf:command-menu"));

function Lead({ lead }: { lead: CommandLead }) {
  if (lead.kind === "icon") return <Icon name={lead.name} />;
  if (lead.kind === "glyph") return <StatusGlyph state={lead.state} />;
  return <ProjectIcon src={lead.src} size="xs" />;
}

/**
 * The command menu (Cmd K or Ctrl K, the Doop frame "A4 Command menu"): the page's own group first, then go to a
 * page, open a client, open an invoice. Typing narrows it; the arrow keys move the selection, Enter runs it and
 * Escape closes. Mounted once, in the /admin layout.
 */
export function CommandMenu({ globals }: { globals: StaticCommand[] }) {
  const router = useRouter();
  const page = usePageCommands();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const listId = useId();
  // where focus goes back to when the menu closes without running anything; a command that ran decides for itself
  const returnTo = useRef<HTMLElement | null>(null);
  const ran = useRef(false);
  const show = () => {
    // the page itself can't take focus back; asked to, the browser would ring the first link instead
    returnTo.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    ran.current = false;
    setOpen(true);
  };

  const change = useCallback((next: boolean) => {
    setOpen(next);
    if (!next) {
      setQuery("");
      setSelected(0);
    }
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (document.querySelector(".pf-cmd")) change(false);
        else if (!document.querySelector("[data-pf-modal]")) show();
      }
    };
    const onOpen = () => show();
    window.addEventListener("keydown", onKey);
    window.addEventListener("pf:command-menu", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pf:command-menu", onOpen);
    };
  }, [change]);

  const groups = useMemo(() => {
    const hidden = new Set(page?.hides);
    const all: Command[] = [...(page?.commands ?? []), ...globals.filter((c) => !hidden.has(c.id))];
    return searchCommands(all, query);
  }, [page, globals, query]);
  const flat = groups.flatMap((g) => g.items);
  const active = flat[Math.min(selected, flat.length - 1)];


  // keep the selected row in view as the arrow keys move it
  useEffect(() => {
    if (active) list.current?.querySelector(`[data-id="${CSS.escape(active.id)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const run = (c: Command) => {
    ran.current = true;
    change(false);
    if (c.run.kind === "go") router.push(c.run.href);
    else if (c.run.kind === "open") window.open(c.run.href, "_blank", "noopener");
    else if (c.run.kind === "sign-out") void signOut();
    else window.dispatchEvent(new CustomEvent("pf:page-command", { detail: c.run.id }));
  };

  return (
    <Dialog.Root open={open} onOpenChange={change}>
      <Dialog.Portal>
        <div {...pfPortal}>
          <Dialog.Backdrop className="pf-scrim" />
          <Dialog.Popup className="pf-overlay pop pf-cmd" aria-label="Command menu" data-pf-modal finalFocus={() => (ran.current ? false : (returnTo.current ?? false))}>
            <input
              className="pf-cmd-input"
              placeholder="Type a command or search"
              aria-label="Type a command or search"
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-activedescendant={active ? `${listId}-${active.id}` : undefined}
              autoComplete="off"
              spellCheck={false}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSelected(0);
              }}
              onKeyDown={(e) => {
                const step = e.key === "ArrowDown" || (e.ctrlKey && e.key === "n") ? 1 : e.key === "ArrowUp" || (e.ctrlKey && e.key === "p") ? -1 : 0;
                if (step && flat.length) {
                  e.preventDefault();
                  setSelected((i) => (Math.min(i, flat.length - 1) + step + flat.length) % flat.length);
                } else if (e.key === "Enter" && active) {
                  e.preventDefault();
                  run(active);
                }
              }}
            />
            <div className="pf-cmd-list" ref={list} id={listId} role="listbox" aria-label="Commands">
              <Cursor at={active ? `[data-id="${active.id}"]` : null} shape={`${open} ${query}`} />
              {flat.length === 0 ? (
                <p className="pf-cmd-none">Nothing matches &ldquo;{query}&rdquo;.</p>
              ) : (
                groups.map((g) => (
                  <div key={g.group} className="pf-cmd-group" role="group" aria-label={g.group}>
                    <div className="pf-cmd-label">
                      <SectionLabel>{g.group}</SectionLabel>
                    </div>
                    {g.items.map((c) => (
                      <div
                        key={c.id}
                        id={`${listId}-${c.id}`}
                        data-id={c.id}
                        className="cmi"
                        data-pf="CommandItem"
                        data-state={c === active ? "selected" : "rest"}
                        role="option"
                        aria-selected={c === active}
                        onPointerMove={() => c !== active && setSelected(flat.indexOf(c))}
                        onClick={() => run(c)}
                      >
                        <span className="cmil">
                          <Lead lead={c.lead} />
                        </span>
                        <span className="cmit">{c.label}</span>
                        <span className="cmis">{c.sub}</span>
                        <span className="cmik">
                          {c.keys?.map((k) => (
                            <Kbd key={k} k={k} />
                          ))}
                        </span>
                      </div>
                    ))}
                  </div>
                ))
              )}
            </div>
          </Dialog.Popup>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
