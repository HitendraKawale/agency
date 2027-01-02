"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useEffect, useRef, useState } from "react";
import { useMay } from "@/components/platform/access";
import { IconButton } from "@/components/platform/button";
import { pfPortal } from "@/components/platform/fonts";
import { Kbd, SectionLabel } from "@/components/platform/primitives";
import type { Ability } from "@/lib/crew/access";
import { isTyping } from "./go-keys";
import { allNav } from "./nav";

const columns: { title: string; keys: [string, ...string[]][] }[][] = [
  [
    {
      title: "Anywhere",
      keys: [
        ["Command menu", "⌘", "K"],
        ["Every key", "?"],
        ["Fold the sidebar", "["],
        ["Undo the last change", "⌘", "Z"],
        ["Close or go back", "Esc"],
      ],
    },
    { title: "Go to", keys: allNav.map((n) => [n.label, "G", n.key.toUpperCase()]) },
  ],
  [
    {
      title: "In the Pipeline",
      keys: [
        ["Move down, up", "J", "K"],
        ["New request", "C"],
        ["Peek", "Space"],
        ["Open", "↵"],
        ["Select", "X"],
        ["Take it", "I"],
        ["Set owner", "A"],
        ["Switch whose move it is", "B"],
        ["Favorite", "F"],
        ["List or board", "V"],
        ["Display options", "⇧", "V"],
      ],
    },
    {
      title: "In the Inbox",
      keys: [
        ["Open, close", "Space"],
        ["Take it", "I"],
        ["Reply", "R"],
        ["Crew note", "N"],
        ["Mark it fixed", "X"],
        ["Price this", "P"],
        ["Fix, no charge", "F"],
        ["Send", "⌘", "↵"],
      ],
    },
    {
      title: "In a project",
      keys: [
        ["Write to the client", "W"],
        ["Post an update", "U"],
        ["Add work", "N"],
        ["Write a document", "D"],
        ["Keep a link", "L"],
        ["Change status", "S"],
        ["Open a section", "1", "7"],
      ],
    },
    {
      title: "On invoices",
      keys: [
        ["New invoice", "C"],
        ["Open", "↵"],
        ["Record a payment", "P"],
        ["Edit a draft", "E"],
      ],
    },
    {
      title: "On referrers",
      keys: [["Add a referrer", "C"]],
    },
    {
      title: "On jobs",
      keys: [
        ["Peek", "Space"],
        ["Pick several", "X"],
        ["Send again", "R"],
        ["Dismiss", "D"],
      ],
    },
    {
      title: "In Applications",
      keys: [
        ["Open, close an application", "Space"],
        ["Write to them", "R"],
        ["Note for the crew", "N"],
        ["Set step", "S"],
        ["Take the application", "I"],
        ["Give the application to", "A"],
      ],
    },
    {
      title: "In Decisions",
      keys: [
        ["New decision", "C"],
        ["Edit an open one", "E"],
        ["Decide", "D"],
        ["Comment", "M"],
      ],
    },
    {
      title: "In Broadcasts",
      keys: [
        ["New broadcast", "C"],
        ["Preview, back to writing", "P"],
        ["Send yourself a test", "T"],
      ],
    },
    {
      title: "In Social",
      keys: [
        ["New post", "C"],
        ["Another column", "←", "→"],
        ["Approve a post", "A"],
        ["Copy the words", "W"],
        ["Copy the link", "L"],
        ["Open the channel", "O"],
        ["Mark as posted", "P"],
      ],
    },
    {
      title: "On a client",
      keys: [
        ["Post update", "U"],
        ["Write the handover", "H"],
        ["Details", "]"],
        ["Approve the agent's turn", "A"],
        ["Favorite", "F"],
      ],
    },
  ],
];

/** Keys that do nothing for someone who may not do what they do. */
const takes: Partial<Record<string, Ability | "people">> = { Broadcasts: "clients", "New broadcast": "clients", "Preview, back to writing": "clients", "Send yourself a test": "clients", "Approve a post": "people", Analytics: "money", "Pick several": "people", "Send again": "people", Dismiss: "people", "Price this": "money", "Mark it fixed": "clients", "Fix, no charge": "clients", "New request": "projects", "Take it": "projects", "Set owner": "projects", "Switch whose move it is": "projects", Reply: "clients", Send: "clients", Invoices: "money", "New invoice": "money", "Record a payment": "money", "Edit a draft": "money", "Post update": "clients", "Write the handover": "clients", Referrals: "money", "Add a referrer": "money", "Write to them": "clients", "Set step": "clients", "Take the application": "clients", "Give the application to": "clients" };

/** Every key, by where it works (?). Mounted once, in the /admin layout. */
export function Shortcuts() {
  const [open, setOpen] = useState(false);
  const mine: Record<Ability | "people", boolean> = { people: useMay("people"), projects: useMay("projects"), clients: useMay("clients"), money: useMay("money") };
  const popup = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "?" || e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      if (document.querySelector("[data-pf-modal]:not(.pf-keysheet)")) return;
      e.preventDefault();
      setOpen((o) => !o);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <div {...pfPortal}>
          <Dialog.Backdrop className="pf-scrim" />
          <Dialog.Popup className="pf-overlay pop pf-keysheet" data-pf-modal ref={popup} initialFocus={popup}>
            <div className="pf-keysheet-head">
              <Dialog.Title>Keyboard shortcuts</Dialog.Title>
              <Dialog.Close render={<IconButton icon="close" label="Close" keys={["Esc"]} />} />
            </div>
            <div className="pf-keysheet-cols">
              {columns.map((groups, i) => (
                <div key={i}>
                  {groups.map((g) => (
                    <section key={g.title}>
                      <SectionLabel>{g.title}</SectionLabel>
                      <dl>
                        {g.keys.filter(([what]) => mine[takes[what] ?? "projects"] || !takes[what]).map(([what, ...keys]) => (
                          <div key={what}>
                            <dt>{what}</dt>
                            <dd>
                              {keys.map((k) => (
                                <Kbd key={k} k={k} />
                              ))}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  ))}
                </div>
              ))}
            </div>
          </Dialog.Popup>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
