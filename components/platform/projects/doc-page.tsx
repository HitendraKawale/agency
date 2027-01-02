"use client";

// A document about the project, as Linear has them: the page is the editor. There is nothing to press to edit or to save, and
// it says whose words these are. The editor itself loads only here (doc-editor.tsx).
import { Menu } from "@base-ui/react/menu";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMay } from "@/components/platform/access";
import { savedWord, type Held } from "@/components/platform/autosave";
import { pfPortal } from "@/components/platform/fonts";
import { Icon } from "@/components/platform/icon";
import { toast } from "@/components/platform/toast";
import { agoWords } from "@/lib/platform/format";
import { MAX_DOC_TITLE, UNTITLED } from "@/lib/projects/doc-text";
import { docs, useDocs, type Writing } from "./docs";
import { Face } from "./face";
import { Body, None } from "./panel";
import { useProject } from "./project-provider";

const DocEditor = dynamic(() => import("./doc-editor"), { ssr: false, loading: () => <p className="py-2 text-[15px] text-faint" role="status">Opening</p> });

export type ServedDoc = { title: string; body: string; rev: number; who: string; iso: string; /** nothing was taken out of it for whoever is looking */ whole: boolean };

export function DocPage({ id, served }: { id: number; served: ServedDoc | null }) {
  const { resources, row, me, href } = useProject();
  const sample = served ? undefined : resources.find((r) => r.doc?.id === id);
  const doc = served ?? (sample && { title: sample.label, body: sample.doc?.body ?? "", rev: sample.doc?.rev ?? 0, who: sample.who, iso: sample.whenIso, whole: true });
  if (!doc) return <Body><None>That document isn&apos;t here any more. <Link href={`${href("files")}?show=resources`} className="text-ink underline underline-offset-4">See the others</Link></None></Body>;
  return <Written id={id} doc={doc} sample={served ? null : { projectId: row.id, who: me }} />;
}

function Written({ id, doc, sample }: { id: number; doc: ServedDoc; sample: Writing["sample"] }) {
  const { href, person, me, todayIso } = useProject();
  const may = useMay("projects") && doc.whole;
  const router = useRouter();
  const { remove } = useDocs();
  const [project, who] = [sample?.projectId, sample?.who];
  const first = useMemo((): Held<Writing> => ({ content: { title: doc.title, body: doc.body, sample: project && who ? { projectId: project, who } : null }, rev: doc.rev, state: null }), [doc.title, doc.body, doc.rev, project, who]);
  const { held, edit } = docs.useAutosaved(id, first, useCallback(() => router.refresh(), [router]));
  const { title } = held.content;
  // nothing of ours is unsaved and there is a newer one: the editor starts over from that
  const [opened, setOpened] = useState(first.rev);
  if (held.state === null && opened !== first.rev) setOpened(first.rev);
  const field = useRef<HTMLTextAreaElement>(null);
  const words = useRef<{ focus: () => void }>(null);
  // a new one is ready for its title
  useEffect(() => {
    if (may && !first.content.title && !first.content.body) field.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it opens
  }, []);
  const back = `${href("files")}?show=resources`;
  const mine = held.state !== null;
  return (
    <Body>
      <article className="mx-auto max-w-[720px] pb-24 pt-2">
        <div className="mb-8 flex min-h-8 items-center gap-3 text-[13px] text-faint">
          <Link href={back} className="transition-colors duration-150 hover:text-ink">Resources</Link>
          <span className="ml-auto flex items-center gap-2" aria-live="polite">
            {held.state && held.state !== "saved" ? (
              <span className={held.state === "failed" ? "text-state-attention" : undefined}>{savedWord[held.state]}</span>
            ) : (
              <>
                <Face person={person(mine ? me : doc.who)} />
                {`${person(mine ? me : doc.who).name}, ${agoWords(mine ? todayIso : doc.iso, todayIso)}`}
              </>
            )}
          </span>
          <Menu.Root>
            <Menu.Trigger aria-label="More for this document" className="grid size-8 place-items-center rounded-md transition-colors duration-150 hover:bg-raised hover:text-ink data-[popup-open]:bg-raised data-[popup-open]:text-ink max-md:size-11">
              <Icon name="more" />
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner side="bottom" align="end" sideOffset={4} collisionPadding={8} {...pfPortal}>
                <Menu.Popup className="pf-pop pop pop-menu w-[200px]">
                  <Menu.Item className="menu-item" onClick={() => void navigator.clipboard.writeText(`# ${title || UNTITLED}\n\n${held.content.body}`).then(() => toast("Copied as markdown"), () => toast("Your browser didn't let us copy it."))}><span className="grow">Copy as markdown</span></Menu.Item>
                  <Menu.Item className="menu-item" onClick={() => void navigator.clipboard.writeText(location.href).then(() => toast("Link copied"), () => toast("Your browser didn't let us copy it."))}><span className="grow">Copy its link</span></Menu.Item>
                  {may && <Menu.Item className="menu-item" onClick={() => void remove(id, title).then(() => router.push(back))}><span className="grow">Take it off</span></Menu.Item>}
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </div>
        <textarea
          ref={field}
          rows={1}
          value={title}
          readOnly={!may}
          onChange={(e) => edit({ title: e.target.value.replace(/\n/g, " ").slice(0, MAX_DOC_TITLE) })}
          onKeyDown={(e) => {
            if (e.key !== "Enter" && e.key !== "ArrowDown") return;
            e.preventDefault();
            words.current?.focus();
          }}
          placeholder={UNTITLED}
          aria-label="Title"
          className="mb-4 block w-full resize-none overflow-hidden bg-transparent text-[30px] font-semibold leading-[1.15] tracking-[-0.04em] text-ink outline-none! [field-sizing:content] placeholder:text-ink-4 max-md:text-[26px]"
        />
        {!doc.whole && <p className="mb-4 text-[13px] text-faint">Prices aren&apos;t open to you, so they are left out here and you can only read it.</p>}
        <DocEditor key={opened} ref={words} body={held.content.body} editable={may} onChange={(body) => edit({ body })} />
      </article>
    </Body>
  );
}
