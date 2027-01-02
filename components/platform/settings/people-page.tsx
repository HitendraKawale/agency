"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { savePeoplePageAction } from "@/app/(platform)/admin/settings/actions";
import { Button } from "@/components/platform/button";
import { Choice } from "@/components/platform/choice";
import { shrink } from "@/components/platform/people/shrink";
import { Field } from "@/components/platform/primitives";
import { toast } from "@/components/platform/toast";
import { Toggle } from "@/components/platform/toggle";
import { groups } from "@/content/people";
import { sameWords, SITE_LIMITS, siteLinks, type SitePage } from "@/lib/crew/site-page";

/** An address without its https://, as people write it; the server puts it back. */
const bare = (page: SitePage): SitePage => ({ ...page, links: Object.fromEntries(Object.entries(page.links).map(([label, href]) => [label, href.replace(/^https:\/\//, "")])) });

/**
 * What /people says about someone: their picture, name, role and links. Everyone has their own in Settings, You; an admin
 * also has everyone's in Settings, Crew, and the switch for who is shown.
 */
export function PeoplePage({ id, page, live, admin, whose }: { id: string; page: SitePage; live: boolean; admin: boolean; /** their first name, when it isn't your own */ whose?: string }) {
  const kept = bare(page);
  const keptKey = JSON.stringify(page);
  const [now, setNow] = useState(kept);
  // what this form was opened on or last saved as: someone else's change since then shows up as `page` moving away from it
  const [seen, setSeen] = useState({ key: keptKey, page });
  const [picked, setPicked] = useState<{ file: File; url: string } | null>(null);
  const [saving, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const changed = !sameWords(now, bare(seen.page)) || now.listed !== seen.page.listed || picked !== null;
  if (seen.key !== keptKey && !changed) {
    setSeen({ key: keptKey, page });
    setNow(kept);
  }
  useEffect(() => () => void (picked && URL.revokeObjectURL(picked.url)), [picked]);

  const startOver = () => {
    setSeen({ key: keptKey, page });
    setNow(kept);
    setPicked(null);
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!changed || saving) return;
    start(async () => {
      const form = new FormData();
      form.set("said", JSON.stringify({ id, name: now.name, role: now.role, group: now.group, links: now.links, was: seen.page, ...(admin && { listed: now.listed }) }));
      if (picked) {
        const small = await shrink(picked.file);
        if (!small) return void toast("That isn't a photo we can read. Use a JPG, PNG or WebP.");
        form.set("photo", small, "photo.jpg");
      }
      const result = await savePeoplePageAction(form).catch(() => ({ ok: false as const, message: "Didn't save. Try again." }));
      if (!result.ok) return void toast(result.message);
      setSeen({ key: JSON.stringify(result.page), page: result.page });
      setNow(bare(result.page));
      setPicked(null);
      toast("Saved");
    });
  };
  const picture = picked?.url ?? page.portrait;

  return (
    <form className="pf-onpage" onSubmit={save}>
      <div className="pf-onpage-photo">
        {/* eslint-disable-next-line @next/next/no-img-element -- already the size and format it is shown in */}
        {picture ? <img src={picture} width={596} height={684} alt={now.name} /> : <span />}
        <input
          ref={input}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) setPicked({ file, url: URL.createObjectURL(file) });
            e.target.value = "";
          }}
        />
        <Button tone="ghost" disabled={!live || saving} onClick={() => input.current?.click()}>
          {picture ? "Change photo" : "Add a photo"}
        </Button>
      </div>
      <div className="pf-onpage-form">
        <Field label="Name" inputMode="text" autoComplete="off" required maxLength={SITE_LIMITS.name} disabled={!live} value={now.name} onChange={(name) => setNow((n) => ({ ...n, name }))} />
        <Field label="Role" inputMode="text" autoComplete="off" required maxLength={SITE_LIMITS.role} disabled={!live} value={now.role} onChange={(role) => setNow((n) => ({ ...n, role }))} />
        {siteLinks.map(({ label, name }) => (
          <Field key={label} label={name} inputMode="text" autoComplete="off" maxLength={SITE_LIMITS.link} disabled={!live} value={now.links[label] ?? ""} onChange={(v) => setNow((n) => ({ ...n, links: { ...n.links, [label]: v } }))} />
        ))}
        <div className="pf-onpage-row">
          <span>Listed under</span>
          <Choice name="Listed under" value={now.group ?? ""} label={now.group ?? "Pick one"} closeOnPick options={groups.map((g) => ({ value: g, label: g }))} onChange={(v) => setNow((n) => ({ ...n, group: groups.find((g) => g === v) ?? null }))} />
        </div>
        {admin && (
          <div className="pf-onpage-row">
            <span>{whose ? `Show ${whose} on the People page` : "Show me on the People page"}</span>
            <Toggle label={whose ? `Show ${whose} on the People page` : "Show me on the People page"} on={now.listed} onChange={(listed) => setNow((n) => ({ ...n, listed }))} />
          </div>
        )}
        <div className="pf-you-save">
          <Button tone="primary" type="submit" disabled={!live || !changed || saving || !now.name.trim() || !now.role.trim()}>
            {saving ? "Saving" : "Save"}
          </Button>
          {changed && !saving && (
            <Button tone="ghost" onClick={startOver}>
              Undo changes
            </Button>
          )}
          {!admin && !page.listed && <p>An admin decides when you&apos;re shown.</p>}
        </div>
      </div>
    </form>
  );
}
