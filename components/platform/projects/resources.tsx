"use client";

// What the work needs to hand: documents we write, the design file, the repository, a PDF someone sent over. Only the crew has
// it. Paste anywhere on the project and it lands here (keep.tsx); from here it opens, and a link or a file goes to the client
// when it is for them too.
import { Menu } from "@base-ui/react/menu";
import Link from "next/link";
import { useState } from "react";
import { useMay } from "@/components/platform/access";
import { Button } from "@/components/platform/button";
import { pfPortal } from "@/components/platform/fonts";
import { FormDialog } from "@/components/platform/form-dialog";
import { Icon } from "@/components/platform/icon";
import { Field } from "@/components/platform/primitives";
import { docsOf, useViewer } from "@/components/platform/viewer";
import { hostOf } from "@/lib/handover/handover";
import { firstName, shortDate } from "@/lib/platform/format";
import type { Resource } from "@/lib/platform/project";
import { MAX_LABEL, onlyLink } from "@/lib/projects/link-name";
import { cn } from "@/lib/utils";
import { UNTITLED } from "@/lib/projects/doc-text";
import { useDocs } from "./docs";
import { Glyph, glyphs } from "./glyph";
import { useKeep } from "./keep";
import { useProject } from "./project-provider";

/** `most` shows the newest few and the way to the rest. */
export function Resources({ most }: { most?: number }) {
  const { resources, href } = useProject();
  const may = useMay("projects");
  const shown = resources.slice(0, most);
  return (
    <>
      {shown.length > 0 && (
        <ul className="-mx-2 mb-2">
          {shown.map((r) => <Row key={r.id} resource={r} />)}
        </ul>
      )}
      {shown.length < resources.length && (
        <Link href={`${href("files")}?show=resources`} className="mb-2 text-[13px] text-faint transition-colors duration-150 hover:text-ink">{`And ${resources.length - shown.length} more`}</Link>
      )}
      {may ? <><Add /><NewDoc /></> : resources.length === 0 && <p className="text-[13px] text-faint">Nothing kept yet.</p>}
    </>
  );
}

/** A page of our own about the project (doc-page.tsx). */
function NewDoc() {
  const { create } = useDocs();
  return (
    <button type="button" onClick={() => void create()} className="mt-2 flex h-9 w-full items-center gap-2.5 rounded-lg px-3 text-left text-[13px] font-medium text-ink-2 transition-colors duration-150 hover:bg-raised hover:text-ink hover:duration-0 max-md:h-11">
      <Icon name="plus" />
      Write a document
    </button>
  );
}

function Add() {
  const { link, files, busy } = useKeep();
  const [text, setText] = useState("");
  const [why, setWhy] = useState(false);
  const add = (typed: string) => {
    const url = onlyLink(typed) ?? onlyLink(`https://${typed.trim()}`);
    if (!url || !new URL(url).hostname.includes(".")) return setWhy(true);
    setText("");
    link(url);
  };
  return (
    <form
      className="mt-auto"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) add(text);
      }}
    >
      <span className="flex h-9 items-center gap-1 rounded-lg bg-raised pl-3 pr-1 transition-colors duration-150 focus-within:bg-raised-hover max-md:h-11">
        <input
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setWhy(false);
          }}
          onPaste={(e) => {
            const url = onlyLink(e.clipboardData.getData("text/plain"));
            if (!e.clipboardData.files.length && !(url && !text)) return;
            e.preventDefault();
            if (e.clipboardData.files.length) void files(e.clipboardData.files);
            else if (url) link(url);
          }}
          placeholder={busy ? "Keeping it" : "Paste a link or a file"}
          aria-label="Paste a link or a file"
          aria-invalid={why}
          inputMode="url"
          className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none! placeholder:text-faint max-md:text-[16px]"
        />
        {text.trim() ? (
          <Button type="submit">Keep it</Button>
        ) : (
          <label className="grid size-7 cursor-pointer place-items-center rounded-md text-faint transition-colors duration-150 focus-within:text-ink hover:bg-raised-hover hover:text-ink" title="Choose a file">
            <Glyph d={glyphs.clip} />
            <input
              type="file"
              multiple
              aria-label="Choose a file"
              className="sr-only"
              onChange={(e) => {
                const picked = [...(e.target.files ?? [])];
                e.target.value = "";
                void files(picked);
              }}
            />
          </label>
        )}
      </span>
      {why && <p role="alert" className="mt-2 text-[13px] text-state-attention">That isn&apos;t a link. It starts with https://</p>}
    </form>
  );
}

const fileWord = { image: "Picture", pdf: "PDF", voice: "Voice note", file: "File" } as const;

function Row({ resource: r }: { resource: Resource }) {
  const { act, person, to, writes } = useProject();
  const { send } = useKeep();
  const written = useDocs();
  const may = useMay("projects");
  const show = useViewer();
  const [naming, setNaming] = useState(false);
  const docs = r.piece ? docsOf([{ ...r.piece, name: r.label }]) : [];
  const inside = (
    <>
      <span className="text-faint transition-colors duration-150 group-hover/open:text-ink">
        {r.doc ? <Icon name="file" /> : <Glyph d={r.url ? glyphs.globe : glyphs.sheet} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-ink-1">{r.label || UNTITLED}</span>
        <span className="block truncate text-faint">{[r.doc ? "Document" : r.url ? hostOf(r.url) : r.piece && fileWord[r.piece.kind], r.sent ? `${to} has it` : `${firstName(person(r.who).name)}, ${shortDate(r.whenIso)}`].filter(Boolean).join(", ")}</span>
      </span>
    </>
  );
  const cls = "group/open flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-1.5 text-left text-[13px]";
  return (
    <li className="group/res flex items-center rounded-lg transition-colors duration-150 hover:bg-raised hover:duration-0">
      {r.doc ? (
        <Link href={written.href(r.doc.id)} className={cls}>{inside}</Link>
      ) : r.url ? (
        <a href={r.url} target="_blank" rel="noreferrer" className={cls}>{inside}</a>
      ) : (
        <button type="button" disabled={!docs.length} onClick={() => show(docs)} className={cn(cls, !docs.length && "opacity-60")}>{inside}</button>
      )}
      {(may || (writes && !r.doc)) && (
        <Menu.Root>
          <Menu.Trigger aria-label={`More for ${r.label || UNTITLED}`} className="mr-1 grid size-8 shrink-0 place-items-center rounded-md text-faint transition-[opacity,color] duration-150 hover:bg-raised-hover hover:text-ink data-[popup-open]:bg-raised-hover data-[popup-open]:text-ink data-[popup-open]:opacity-100 md:opacity-0 md:focus-visible:opacity-100 md:group-hover/res:opacity-100">
            <Icon name="more" />
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner side="bottom" align="end" sideOffset={4} collisionPadding={8} {...pfPortal}>
              <Menu.Popup className="pf-pop pop pop-menu w-[200px]">
                {writes && !r.sent && !r.doc && <Menu.Item className="menu-item" onClick={() => send(r)}><span className="grow">{`Send to ${to}`}</span></Menu.Item>}
                {may && !r.doc && <Menu.Item className="menu-item" onClick={() => setNaming(true)}><span className="grow">Rename</span></Menu.Item>}
                {may && <Menu.Item className="menu-item" onClick={() => (r.doc ? void written.remove(r.doc.id, r.label) : void act({ kind: "unkeep", resource: r.id }, `${r.label} is off Resources`))}><span className="grow">Take it off</span></Menu.Item>}
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      )}
      {naming && <Rename resource={r} onClose={() => setNaming(false)} />}
    </li>
  );
}

function Rename({ resource: r, onClose }: { resource: Resource; onClose: () => void }) {
  const { act } = useProject();
  const [label, setLabel] = useState(r.label);
  const [error, setError] = useState<string | null>(null);
  return (
    <FormDialog title="Rename it" open onOpenChange={(o) => !o && onClose()} submit="Rename" error={error} onError={setError} onSubmit={() => (label.trim() ? act({ kind: "keep", resource: r.id, label: label.trim() }, `It's ${label.trim()} now`, true) : Promise.resolve({ ok: false, message: "Give it a name." }))}>
      <div className="col-span-full">
        <Field label="Name" value={label} onChange={setLabel} inputMode="text" maxLength={MAX_LABEL} />
      </div>
    </FormDialog>
  );
}
