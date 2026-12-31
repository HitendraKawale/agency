"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ProjectIcon } from "@/components/platform/primitives";
import type { Linkable, Picked } from "@/lib/referrals/share";

export type Pick = Picked & { name: string; about: string; icon: string | null; /** what it has paid so far, less costs */ paidPaise: number };
type Option = { key: string; pick: Pick; taken: string | null };

/**
 * Link a project, or everything from a client, by typing: the matches show as rows under the field and one press takes one.
 * What someone is already credited for says whose it is and can't be pressed.
 */
export function LinkPicker({ linkable, chosen, onPick, disabled }: { linkable: Linkable[]; /** ids that are linked here already */ chosen: ReadonlySet<string>; onPick: (pick: Pick) => void; disabled?: boolean }) {
  const [find, setFind] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  const list = useId();

  const options = useMemo<Option[]>(() => {
    const words = find.trim().toLowerCase();
    const has = (s: string) => s.toLowerCase().includes(words);
    const found = linkable.filter((p) => !chosen.has(p.id) && !chosen.has(p.clientId) && (has(p.name) || has(p.clientName)));
    const clients = [...new Set(found.map((p) => p.clientId))].flatMap((id): Option[] => {
      const theirs = linkable.filter((p) => p.clientId === id);
      const free = theirs.filter((p) => !p.sentBy && !chosen.has(p.id));
      const [first] = theirs;
      if (!first || !free.length || theirs.some((p) => chosen.has(p.id))) return [];
      return [{ key: `client:${id}`, taken: null, pick: { kind: "client", id, name: `Everything from ${first.clientName}`, about: "and later work", icon: free[0]?.icon ?? null, paidPaise: free.reduce((n, p) => n + p.paidPaise, 0) } }];
    });
    const projects = found.map((p): Option => ({ key: p.id, taken: p.sentBy?.name ?? null, pick: { kind: "project", id: p.id, name: p.name, about: p.name === p.clientName ? "" : p.clientName, icon: p.icon, paidPaise: p.paidPaise } }));
    // what can be pressed comes first
    return [...clients, ...projects].sort((a, b) => Number(a.taken !== null) - Number(b.taken !== null)).slice(0, 8);
  }, [linkable, chosen, find]);
  const live = options.filter((o) => !o.taken);
  const current = live[Math.min(at, live.length - 1)];
  const take = (o: Option | undefined) => {
    if (!o || o.taken) return;
    onPick(o.pick);
    setFind("");
    setAt(0);
    setOpen(false);
    field.current?.focus();
  };

  // The list pushes what is under it down, so closing it on a press would move a button from under the pointer before it is
  // let go, and the click would land on nothing. It waits for the press to end.
  const pressing = useRef(false);
  useEffect(() => {
    const down = () => (pressing.current = true);
    const up = () => (pressing.current = false);
    addEventListener("pointerdown", down, true);
    for (const e of ["pointerup", "pointercancel"]) addEventListener(e, up, true);
    return () => {
      removeEventListener("pointerdown", down, true);
      for (const e of ["pointerup", "pointercancel"]) removeEventListener(e, up, true);
    };
  }, []);
  const leave = () => {
    if (!pressing.current) return setOpen(false);
    // after the click that follows the press
    addEventListener("pointerup", () => setTimeout(() => setOpen(false)), { once: true });
  };

  return (
    <div className="pf-linker" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && leave()}>
      <input
        ref={field}
        role="combobox"
        aria-label="Link a project or client"
        aria-expanded={open}
        aria-controls={list}
        aria-activedescendant={open && current ? `${list}-${current.key}` : undefined}
        placeholder="Link a project or client"
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        value={find}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          setFind(e.target.value);
          setAt(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
            setAt((n) => (live.length ? (n + (e.key === "ArrowDown" ? 1 : -1) + live.length) % live.length : 0));
          } else if (e.key === "Enter" && !e.metaKey && !e.ctrlKey) {
            // never the form around it
            e.preventDefault();
            if (open) take(current);
          } else if (e.key === "Escape" && open) {
            e.stopPropagation();
            e.preventDefault();
            setOpen(false);
          }
        }}
      />
      {open && (
        <div id={list} role="listbox" aria-label="Projects and clients" className="pf-linker-list">
          {options.map((o) => (
            <button
              key={o.key}
              id={`${list}-${o.key}`}
              type="button"
              role="option"
              tabIndex={-1}
              aria-selected={o === current}
              aria-disabled={o.taken !== null}
              onPointerDown={(e) => e.preventDefault()}
              onPointerMove={() => !o.taken && setAt(live.indexOf(o))}
              onClick={() => take(o)}
            >
              <ProjectIcon src={o.pick.icon} />
              <span>{o.pick.name}</span>
              <small>{o.taken ? `Sent by ${o.taken}` : o.pick.about}</small>
            </button>
          ))}
          {options.length === 0 && <p>{linkable.length ? "Nothing by that name" : "There are no projects yet"}</p>}
        </div>
      )}
    </div>
  );
}
