"use client";

import { Menu } from "@base-ui/react/menu";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useRef, useState, useTransition } from "react";
import { deleteBroadcastAction, testBroadcastAction } from "@/app/(platform)/admin/broadcasts/actions";
import { useMay } from "@/components/platform/access";
import { savedWord, type Held } from "@/components/platform/autosave";
import { Button, IconButton } from "@/components/platform/button";
import { Choice } from "@/components/platform/choice";
import { pfPortal } from "@/components/platform/fonts";
import { Icon } from "@/components/platform/icon";
import { Field, PropRow } from "@/components/platform/primitives";
import { toast } from "@/components/platform/toast";
import { useKey } from "@/components/platform/use-key";
import { SwitchTabs } from "@/components/platform/view-tabs";
import { audienceLabel, audiences, peopleCount, peopleIn, type Audience } from "@/lib/broadcasts/audience";
import { MAX_BODY, MAX_SUBJECT, missing, NAME, NO_ADDRESS, subjectFor } from "@/lib/broadcasts/body";
import type { OneBroadcast } from "@/lib/broadcasts/load";
import type { Written } from "@/lib/broadcasts/write";
import type { Command } from "@/lib/platform/commands";
import { useRegisterPageCommands } from "@/lib/platform/page-commands";
import { notSaved } from "@/lib/server/saved";
import { drafts } from "./drafts";
import { Letter } from "./letter";
import { PeopleList } from "./people-list";
import { SendForm } from "./send-form";
import "./broadcast.css";

const isAudience = (v: string): v is Audience => audiences.some((a) => a === v);
/** names shown before "more" */
const FEW = 6;
const nobody: Record<Audience, string> = {
  clients: "Nobody yet. A client joins this list once a project is shared with them.",
  referrers: "Nobody yet. A referrer joins this list once their email is filled in.",
  everyone: "Nobody yet. Clients join once a project is shared with them, referrers once their email is filled in.",
};

/**
 * A broadcast being written (A10): subject and body on the left, who gets it on the right. It saves itself. P turns to the
 * email as it will look, T sends it to yourself, and an admin sends it to everyone.
 */
export function BroadcastEditor({ broadcast: b, me, nowIso }: { broadcast: OneBroadcast; me: string; nowIso: string }) {
  const { id } = b;
  const router = useRouter();
  const admin = useMay("people");
  const served = useMemo<Held<Written>>(() => ({ content: { subject: b.subject, body: b.body, audience: b.audience }, rev: b.rev, state: null }), [b.subject, b.body, b.audience, b.rev]);
  const { held, edit } = drafts.useAutosaved(id, served, useCallback(() => router.refresh(), [router]));
  const { subject, body, audience } = held.content;
  const { people, left } = peopleIn(audience, b.lists);
  const why = missing({ subject, body });

  const [view, setView] = useState<"write" | "preview">("write");
  const [shownRev, setShownRev] = useState(b.rev);
  const [all, setAll] = useState(false);
  const [sending, setSending] = useState({ open: false, key: 0 });
  const [busy, start] = useTransition();
  const area = useRef<HTMLTextAreaElement>(null);

  // the preview is drawn from what is saved, so it saves first
  const show = (next: "write" | "preview") => {
    if (next === "write") return setView(next);
    start(async () => {
      const saved = await drafts.flush(id);
      if (!saved.ok) return toast(saved.message);
      setShownRev(drafts.revOf(id, b.rev));
      setView("preview");
    });
  };
  const test = () =>
    start(async () => {
      if (why) return toast(why);
      const saved = await drafts.flush(id);
      const result = saved.ok ? await testBroadcastAction({ id, rev: drafts.revOf(id, b.rev) }).catch(() => notSaved("Didn't send. Try again.")) : saved;
      if (!result.ok) return toast(result.message);
      toast(result.already ? `You already have this one at ${result.to}` : `Sending a test to ${result.to}`);
    });
  const ask = () => {
    if (why) return toast(why);
    if (!b.address) return toast(NO_ADDRESS);
    if (people.length === 0) return toast("There is nobody to send it to yet.");
    setSending((s) => ({ open: true, key: s.key + 1 }));
  };
  const remove = () =>
    start(async () => {
      await drafts.flush(id);
      const result = await deleteBroadcastAction({ id }).catch(() => notSaved("Didn't delete it. Try again."));
      if (!result.ok) return toast(result.message);
      drafts.drop(id);
      router.replace("/admin/broadcasts");
      toast("Draft deleted", { about: subject || undefined });
    });
  /** Put `text` where the cursor is, with `pick` of it selected. */
  const insert = (make: (selected: string) => { text: string; pick: [number, number] }) => {
    const el = area.current;
    if (!el) return;
    const { selectionStart: from, selectionEnd: to } = el;
    const { text, pick } = make(body.slice(from, to));
    if (body.length + text.length > MAX_BODY) return;
    edit({ body: body.slice(0, from) + text + body.slice(to) });
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(from + pick[0], from + pick[1]);
    });
  };

  const press = (f: () => void) => (e: KeyboardEvent) => {
    e.preventDefault();
    f();
  };
  useKey("p", press(() => show(view === "write" ? "preview" : "write")), [view, id, b.rev]);
  useKey("t", press(test), [why, id, b.rev]);

  const commands = useMemo(() => {
    const group = "This broadcast";
    const page = (what: string, label: string, name: "broadcast" | "mail" | "file" | "close", keys?: string[]): Command => ({ id: `page-${what}`, group, label, lead: { kind: "icon", name }, keys, run: { kind: "page", id: what } });
    const list = [page("preview", view === "write" ? "Preview" : "Back to writing", "file", ["P"]), page("test", "Send me a test", "mail", ["T"]), ...(admin ? [page("send", "Send broadcast", "broadcast")] : []), page("delete", "Delete draft", "close")];
    return { group, commands: list, hides: [] };
  }, [admin, view]);
  useRegisterPageCommands(commands, (what) => {
    if (what === "preview") show(view === "write" ? "preview" : "write");
    else if (what === "test") test();
    else if (what === "send") ask();
    else if (what === "delete") remove();
  });

  return (
    <div className="pf-client pf-cast">
      <section className="pf-page" aria-label="Broadcast">
        <header className="pf-head">
          <Link href="/admin/broadcasts" className="pf-crumb">
            Broadcasts
          </Link>
          <span className="pf-crumb-sep">
            <Icon name="chevron" />
          </span>
          <h1 className="pf-client-name">
            <span>{subject || "New broadcast"}</span>
          </h1>
          <span className="pf-grow" />
          {held.state && (
            <span className="pf-save" role={held.state === "failed" ? "alert" : "status"}>
              {savedWord[held.state]}
              {held.state === "failed" && (
                <Button tone="ghost" onClick={() => void drafts.flush(id)}>
                  Try again
                </Button>
              )}
            </span>
          )}
          <Menu.Root>
            <Menu.Trigger render={<IconButton icon="more" label="More" />} />
            <Menu.Portal>
              <Menu.Positioner side="bottom" align="end" sideOffset={6} {...pfPortal}>
                <Menu.Popup className="pf-pop pop pop-menu">
                  <Menu.Item className="menu-item" onClick={remove}>
                    <span className="grow">Delete draft</span>
                  </Menu.Item>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
          <Button hint="T" onClick={test} disabled={busy} aria-keyshortcuts="T">
            Send me a test
          </Button>
          {admin && (
            <Button tone="primary" onClick={ask} disabled={busy}>
              Send
            </Button>
          )}
        </header>
        <div className="pf-client-body pf-cast-body">
          <SwitchTabs label="Write or preview" className="pf-tabs" active={view} onChange={show} tabs={[{ id: "write", label: "Write" }, { id: "preview", label: "Preview" }]} />
          {view === "preview" ? (
            <Letter id={id} rev={shownRev} from={me} subject={subjectFor(subject, people[0]?.name ?? me)} />
          ) : (
            <>
              <Field label="Subject" inputMode="text" autoComplete="off" autoFocus={!b.subject} maxLength={MAX_SUBJECT} value={subject} onChange={(v) => edit({ subject: v })} />
              <textarea ref={area} className="pf-write" aria-label="What it says" placeholder={`Hi ${NAME},`} maxLength={MAX_BODY} value={body} onChange={(e) => edit({ body: e.target.value })} />
              <div className="pf-cast-tools">
                <Button tone="ghost" onClick={() => insert(() => ({ text: NAME, pick: [NAME.length, NAME.length] }))}>
                  First name
                </Button>
                <Button
                  tone="ghost"
                  onClick={() =>
                    insert((selected) => {
                      const words = selected || "words";
                      const text = `[${words}](https://)`;
                      // over the https://, so an address that is pasted takes its place
                      return { text, pick: selected ? [text.length - 1 - "https://".length, text.length - 1] : [1, 1 + words.length] };
                    })
                  }
                >
                  Link
                </Button>
              </div>
            </>
          )}
        </div>
      </section>

      <aside className="pf-peek-col pf-client-side" aria-label="Who gets it">
        <div className="pf-peek-props">
          <PropRow label="Audience">
            <Choice name="Audience" align="start" closeOnPick value={audience} label={audienceLabel[audience]} options={audiences.map((a) => ({ value: a, label: audienceLabel[a] }))} onChange={(v) => isAudience(v) && edit({ audience: v })} />
          </PropRow>
          <PropRow label="Goes to">{peopleCount(people.length)}</PropRow>
          {left.length > 0 && <PropRow label="Left out">{left.length} unsubscribed</PropRow>}
          <PropRow label="From">{admin ? `${me} at Blank` : <span className="dim">The admin who sends it</span>}</PropRow>
        </div>
        <section className="pf-side-section">
          <h3 className="pf-h">
            Who gets it <span>{people.length}</span>
          </h3>
          {people.length === 0 ? <p className="pf-side-text">{nobody[audience]}</p> : <PeopleList people={all ? people : people.slice(0, FEW)} />}
          {people.length > FEW && (
            <span className="pf-cast-more">
              <Button tone="ghost" aria-expanded={all} onClick={() => setAll((o) => !o)}>
                {all ? "Show fewer" : `${people.length - FEW} more`}
              </Button>
            </span>
          )}
        </section>
      </aside>
      {admin && <SendForm key={sending.key} id={id} rev={b.rev} subject={subject} people={people} nowIso={nowIso} open={sending.open} onOpenChange={(open) => setSending((s) => ({ ...s, open }))} />}
    </div>
  );
}
