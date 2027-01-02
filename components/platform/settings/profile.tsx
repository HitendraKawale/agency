"use client";

import { useEffect, useState, useTransition, type FormEvent } from "react";
import { saveProfileAction } from "@/app/(platform)/admin/settings/actions";
import { Button } from "@/components/platform/button";
import { PassFace, passPng } from "@/components/platform/join/pass";
import { Field } from "@/components/platform/primitives";
import { toast } from "@/components/platform/toast";
import { isAdmin } from "@/lib/crew/access";
import { passStyles, styleLabel, styleOf } from "@/lib/crew/pass";
import type { Member, MySignIn } from "@/lib/server/crew";
import { SettingsHead } from "./head";
import { PeoplePage } from "./people-page";
import { SignInSettings } from "./sign-in-settings";

/** Draw the card as it is kept and send it, for the signature on the emails this crew member sends (lib/crew/card.ts). */
async function keepCardPicture(card: { name: string; title: string; city: string; pass: ReturnType<typeof styleOf> }) {
  const png = await passPng({ name: card.name, title: card.title, city: card.city, style: card.pass }).catch(() => null);
  if (png) await fetch("/admin/settings/card", { method: "POST", headers: { "content-type": "image/png" }, body: png }).catch(() => null);
}

/**
 * Settings, You: your card with what it says, what /people says about you, and how you sign in. The card changes as you type; Save keeps it. The card as
 * kept is also drawn and sent each time the page opens, so the emails you send sign with it, cards made before that included.
 */
export function You({ me, live, mine, github }: { me: Member; live: boolean; mine: MySignIn | null; github: "linked" | "failed" | null }) {
  const kept = { name: me.name, title: me.title ?? "", city: me.city ?? "", pass: styleOf(me.pass, me.name) };
  const [now, setNow] = useState(kept);
  const [saving, start] = useTransition();
  const changed = (["name", "title", "city", "pass"] as const).some((k) => now[k].trim() !== kept[k]);
  const set = (k: "name" | "title" | "city", most: number) => (v: string) => setNow((n) => ({ ...n, [k]: v.slice(0, most) }));
  const keptKey = `${kept.name}\n${kept.title}\n${kept.city}\n${kept.pass}`;
  useEffect(() => {
    if (!live) return;
    const [name = "", title = "", city = "", pass] = keptKey.split("\n");
    void keepCardPicture({ name, title, city, pass: styleOf(pass, name) });
  }, [live, keptKey]);
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!changed || saving) return;
    start(async () => {
      const result = await saveProfileAction(now).catch(() => ({ ok: false as const, message: "Didn't save. Try again." }));
      toast(result.ok ? "Saved" : result.message);
      if (result.ok) void keepCardPicture({ ...now, name: now.name.trim(), title: now.title.trim(), city: now.city.trim() });
    });
  };

  return (
    <section className="pf-page" aria-label="Settings">
      <SettingsHead tab="you" />
      <div className="pf-scroll">
        <div className="pf-set pf-you">
          <div className="pf-you-card">
            <PassFace name={now.name} title={now.title} city={now.city} style={now.pass} />
            <div className="pf-you-pick" role="radiogroup" aria-label="Card">
              {passStyles.map((s) => (
                <label key={s} title={styleLabel[s]}>
                  <input type="radio" name="card" aria-label={styleLabel[s]} checked={now.pass === s} disabled={!live} onChange={() => setNow((n) => ({ ...n, pass: s }))} />
                  <PassFace name={now.name} title={now.title} city={now.city} style={s} />
                </label>
              ))}
            </div>
          </div>
          <div>
            <h2>Your card</h2>
            <form className="pf-you-form" onSubmit={save}>
              <Field label="Name" name="name" inputMode="text" autoComplete="name" required disabled={!live} value={now.name} onChange={set("name", 40)} />
              <Field label="What you do" name="title" inputMode="text" autoComplete="organization-title" disabled={!live} value={now.title} onChange={set("title", 32)} />
              <Field label="City" name="city" inputMode="text" autoComplete="address-level2" disabled={!live} value={now.city} onChange={set("city", 24)} />
              <div className="pf-you-save">
                <Button tone="primary" type="submit" disabled={!changed || saving || !now.name.trim()}>
                  {saving ? "Saving" : "Save"}
                </Button>
                {changed && !saving && (
                  <Button tone="ghost" onClick={() => setNow(kept)}>
                    Undo changes
                  </Button>
                )}
              </div>
            </form>
            <section className="pf-you-in" aria-labelledby="people-page-heading">
              <h2 id="people-page-heading">On the People page</h2>
              <PeoplePage id={me.id} page={me.page} live={live} admin={isAdmin(me)} />
            </section>
            {mine && (
              <section className="pf-you-in" aria-labelledby="sign-in-heading">
                <h2 id="sign-in-heading">Signing in</h2>
                <div className="pf-set-group">
                  <SignInSettings mine={mine} github={github} />
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
