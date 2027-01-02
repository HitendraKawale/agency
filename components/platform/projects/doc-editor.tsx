"use client";

// The editor in a document (Tiptap), which keeps markdown and nothing else. Markdown turns into what it means as it is typed or
// pasted; selecting words brings their buttons, and / on an empty line lists what can go there. A picture or a file that is
// pasted is uploaded and stays with the document (lib/projects/docs.ts).
import { Extension, type Editor, type JSONContent, type Range } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Placeholder } from "@tiptap/extensions";
import { Markdown } from "@tiptap/markdown";
import { EditorContent, ReactRenderer, useEditor, useEditorState } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import Suggestion from "@tiptap/suggestion";
import { useImperativeHandle, useState, type Ref } from "react";
import { pfPortal } from "@/components/platform/fonts";
import { cn } from "@/lib/utils";
import { usePieces } from "./pieces";
import "./doc.css";

type Handle = { focus: () => void };

export default function DocEditor({ body, editable, onChange, ref }: { /** what it opens with; after that the editor has it */ body: string; editable: boolean; onChange: (body: string) => void; ref?: Ref<Handle> }) {
  const { take, busy } = usePieces();
  const put = async (editor: Editor, files: File[], at?: number) => {
    const pieces = await take(files);
    const nodes = pieces.flatMap((p): JSONContent[] => (!p.src ? [] : p.kind === "image" ? [{ type: "image", attrs: { src: p.src, alt: p.name } }] : [{ type: "paragraph", content: [{ type: "text", text: p.name, marks: [{ type: "link", attrs: { href: p.src } }] }] }]));
    if (nodes.length) editor.chain().focus().insertContentAt(at ?? editor.state.selection.to, nodes).run();
  };
  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    editable,
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: { openOnClick: !editable, defaultProtocol: "https" }, underline: false }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Image.configure({ allowBase64: true }),
      Placeholder.configure({ placeholder: editable ? "Write, or press / for headings, lists and the rest" : "Nothing written yet" }),
      Markdown,
      Slash,
    ],
    content: body,
    contentType: "markdown",
    editorProps: {
      attributes: { class: "pf-doc", "aria-label": "Document", role: "textbox", "aria-multiline": "true" },
      handlePaste: (_, e) => {
        const files = [...(e.clipboardData?.files ?? [])];
        // Word and Excel hand over a picture of the words as well, and it is the words that are wanted
        if (!files.length || e.clipboardData?.getData("text/plain").trim()) return false;
        e.preventDefault();
        if (editor) void put(editor, files);
        return true;
      },
      handleDrop: (view, e) => {
        const files = [...(e.dataTransfer?.files ?? [])];
        if (!files.length) return false;
        e.preventDefault();
        if (editor) void put(editor, files, view.posAtCoords({ left: e.clientX, top: e.clientY })?.pos);
        return true;
      },
    },
    onUpdate: ({ editor: e }) => onChange(e.getMarkdown()),
  });
  useImperativeHandle(ref, () => ({ focus: () => editor?.commands.focus("start") }), [editor]);
  if (!editor) return null;
  return (
    <>
      {editable && <Toolbar editor={editor} />}
      <EditorContent editor={editor} />
      {busy > 0 && <p role="status" className="mt-3 text-[13px] text-faint">{`Uploading ${busy === 1 ? "a file" : `${busy} files`}`}</p>}
    </>
  );
}

/** Over the words that are selected, in Linear's order: what they are, how they look, and where they lead. */
function Toolbar({ editor }: { editor: Editor }) {
  const on = useEditorState({
    editor,
    selector: ({ editor: e }) => ({ h2: e.isActive("heading", { level: 2 }), h3: e.isActive("heading", { level: 3 }), bold: e.isActive("bold"), italic: e.isActive("italic"), strike: e.isActive("strike"), code: e.isActive("code"), link: e.isActive("link"), href: (e.getAttributes("link").href as string | undefined) ?? "" }),
  });
  const [linking, setLinking] = useState<string | null>(null);
  const chain = () => editor.chain().focus();
  const button = (label: string, active: boolean, run: () => void, face: React.ReactNode, keys?: string) => (
    <button type="button" aria-label={label} title={keys ? `${label}, ${keys}` : label} aria-pressed={active} onClick={run} className={cn("grid h-8 min-w-8 place-items-center rounded-md px-1.5 text-[13px] font-medium transition-colors duration-150 hover:bg-raised-hover hover:text-ink hover:duration-0", active ? "bg-raised-hover text-ink" : "text-ink-2")}>
      {face}
    </button>
  );
  const setLink = (typed: string) => {
    setLinking(null);
    const url = typed.trim();
    if (!url) return void chain().extendMarkRange("link").unsetLink().run();
    chain().extendMarkRange("link").setLink({ href: /^(https?:|mailto:|\/)/i.test(url) ? url : `https://${url}` }).run();
  };
  return (
    <BubbleMenu editor={editor} options={{ placement: "top", offset: 8, onHide: () => setLinking(null) }} shouldShow={({ editor: e, state }) => e.isEditable && !state.selection.empty && !e.isActive("image") && !e.isActive("codeBlock")}>
      <div className="flex items-center gap-0.5 rounded-xl bg-[#232323] p-1 shadow-[0_8px_30px_rgb(0_0_0/0.5)]" role="toolbar" aria-label="Formatting">
        {linking !== null ? (
          <form
            className="flex items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              setLink(linking);
            }}
          >
            <input
              autoFocus
              value={linking}
              onChange={(e) => setLinking(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Escape") return;
                e.stopPropagation();
                setLinking(null);
                editor.commands.focus();
              }}
              placeholder="Paste a link"
              aria-label="Where it leads"
              className="h-8 w-60 bg-transparent px-2 text-[13px] text-ink outline-none! placeholder:text-faint"
            />
            <button type="submit" className="h-8 rounded-md px-2.5 text-[13px] font-medium text-ink transition-colors duration-150 hover:bg-raised-hover">{linking.trim() ? "Link it" : "No link"}</button>
          </form>
        ) : (
          <>
            {button("Heading", on.h2, () => void chain().toggleHeading({ level: 2 }).run(), "H")}
            {button("Smaller heading", on.h3, () => void chain().toggleHeading({ level: 3 }).run(), <span className="text-[11px]">H</span>)}
            {button("Bold", on.bold, () => void chain().toggleBold().run(), <b>B</b>, "⌘B")}
            {button("Italic", on.italic, () => void chain().toggleItalic().run(), <i>I</i>, "⌘I")}
            {button("Crossed out", on.strike, () => void chain().toggleStrike().run(), <s>S</s>, "⌘⇧S")}
            {button("Code", on.code, () => void chain().toggleCode().run(), <code className="text-[12px]">{"<>"}</code>, "⌘E")}
            {button("Link", on.link, () => setLinking(on.href), "Link")}
          </>
        )}
      </div>
    </BubbleMenu>
  );
}

/* ---- / ---- */

type Block = { label: string; also: string; mark: string; run: (c: ReturnType<Editor["chain"]>) => ReturnType<Editor["chain"]> };
const blocks: Block[] = [
  { label: "Heading", also: "h2 title section", mark: "##", run: (c) => c.setHeading({ level: 2 }) },
  { label: "Smaller heading", also: "h3 title", mark: "###", run: (c) => c.setHeading({ level: 3 }) },
  { label: "List", also: "bullets points", mark: "-", run: (c) => c.toggleBulletList() },
  { label: "Numbered list", also: "steps ordered", mark: "1.", run: (c) => c.toggleOrderedList() },
  { label: "Checklist", also: "todo tasks boxes", mark: "[ ]", run: (c) => c.toggleTaskList() },
  { label: "Quote", also: "said blockquote", mark: ">", run: (c) => c.toggleBlockquote() },
  { label: "Code", also: "block snippet", mark: "```", run: (c) => c.toggleCodeBlock() },
];

type MenuProps = { items: Block[]; command: (b: Block) => void; ref?: Ref<{ key: (e: KeyboardEvent) => boolean }> };

function BlockMenu({ items, command, ref }: MenuProps) {
  const [at, setAt] = useState(0);
  const now = Math.min(at, items.length - 1);
  useImperativeHandle(ref, () => ({
    key: (e) => {
      const by = { ArrowUp: -1, ArrowDown: 1 }[e.key];
      if (by) setAt((now + by + items.length) % items.length);
      else if ((e.key === "Enter" || e.key === "Tab") && items[now]) command(items[now]);
      else return false;
      return true;
    },
  }), [items, now, command]);
  if (!items.length) return null;
  return (
    <div {...pfPortal}>
      <div className="w-56 rounded-xl bg-[#232323] p-1 font-sans shadow-[0_8px_30px_rgb(0_0_0/0.5)]" role="listbox" aria-label="What to add">
        {items.map((b, i) => (
          <button key={b.label} type="button" role="option" aria-selected={i === now} onPointerEnter={() => setAt(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => command(b)} className={cn("flex h-9 w-full items-center justify-between rounded-lg px-2.5 text-left text-[13px] font-medium", i === now ? "bg-raised-hover text-ink" : "text-ink-1")}>
            {b.label}
            <span className="font-mono text-[12px] font-normal text-faint">{b.mark}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

const Slash = Extension.create({
  name: "slash",
  addProseMirrorPlugins() {
    return [
      Suggestion<Block, Block>({
        editor: this.editor,
        char: "/",
        startOfLine: true,
        items: ({ query }) => {
          const q = query.toLowerCase();
          return blocks.filter((b) => `${b.label} ${b.also}`.toLowerCase().includes(q));
        },
        command: ({ editor, range, props }: { editor: Editor; range: Range; props: Block }) => void props.run(editor.chain().focus().deleteRange(range)).run(),
        render: () => {
          let menu: ReactRenderer<{ key: (e: KeyboardEvent) => boolean }, MenuProps> | null = null;
          let unmount: (() => void) | null = null;
          const end = () => {
            unmount?.();
            menu?.destroy();
            menu = unmount = null;
          };
          return {
            onStart: (props) => {
              menu = new ReactRenderer(BlockMenu, { props: { items: props.items, command: props.command }, editor: props.editor });
              unmount = props.mount(menu.element);
            },
            onUpdate: (props) => menu?.updateProps({ items: props.items, command: props.command }),
            onKeyDown: ({ event }) => {
              if (event.key !== "Escape") return menu?.ref?.key(event) ?? false;
              end();
              return true;
            },
            onExit: end,
          };
        },
      }),
    ];
  },
});
