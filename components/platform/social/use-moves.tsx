"use client";

import { Menu } from "@base-ui/react/menu";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deletePostAction, movePostAction } from "@/app/(platform)/admin/social/actions";
import { useMay } from "@/components/platform/access";
import { IconButton } from "@/components/platform/button";
import { pfPortal } from "@/components/platform/fonts";
import { FormDialog } from "@/components/platform/form-dialog";
import { DateField } from "@/components/platform/amount-field";
import { Field } from "@/components/platform/primitives";
import { toast } from "@/components/platform/toast";
import { notSaved } from "@/lib/server/saved";
import { channelInfo, missing, postAddress, type Channel } from "@/lib/social/channels";
import type { PostRecord } from "@/lib/social/load";
import { posts } from "./drafts";

type Movable = Pick<PostRecord, "id" | "channel" | "body" | "link" | "state" | "rev" | "postedUrl">;

/** Copy, and say so. */
export const copy = (text: string, what: string) =>
  void navigator.clipboard.writeText(text).then(
    () => toast(`Copied ${what}`),
    () => toast(`Couldn't copy ${what}. Select it by hand.`),
  );

/** What can be done to a post, for the board's cards, a post's own page, their keys and Cmd K. `marking` is the post being marked as up; draw `PostedForm` for it. */
export function useMoves() {
  const router = useRouter();
  const admin = useMay("people");
  const [busy, start] = useTransition();
  const [marking, setMarking] = useState<{ post: Movable; open: boolean; key: number } | null>(null);

  const go = (post: Movable, to: "approved" | "drafted", said: string, undo?: "approved" | "drafted") =>
    start(async () => {
      const saved = await posts.flush(post.id);
      if (!saved.ok) return toast(saved.message);
      const result = await movePostAction({ id: post.id, rev: posts.revOf(post.id, post.rev), move: { to } }).catch(() => notSaved());
      if (!result.ok) return toast(result.message);
      // the local copy stays until the page has read the new one, which is a rev ahead of it
      const { rev } = result;
      toast(said, { undo: undo && (() => go({ ...post, rev }, undo, undo === "drafted" ? "It's a draft again" : "Approved")) });
    });

  return {
    admin,
    busy,
    marking,
    approve: (post: Movable) => {
      if (post.state !== "drafted" || !admin) return;
      const why = missing(post);
      if (why) return toast(why);
      go(post, "approved", "Approved", "drafted");
    },
    toDraft: (post: Movable) => go(post, "drafted", "It's a draft again, and needs approving once more"),
    notPosted: (post: Movable) => go(post, "approved", "Back in Approved"),
    markPosted: (post: Movable) => {
      if (post.state === "approved") setMarking((m) => ({ post, open: true, key: (m?.key ?? 0) + 1 }));
    },
    closeMarking: () => setMarking((m) => m && { ...m, open: false }),
    remove: (post: Movable, then?: () => void) =>
      start(async () => {
        await posts.flush(post.id);
        const result = await deletePostAction({ id: post.id }).catch(() => notSaved("Didn't delete it. Try again."));
        if (!result.ok) return toast(result.message);
        posts.drop(post.id);
        toast("Post deleted");
        if (then) then();
        else router.refresh();
      }),
  };
}
export type Moves = ReturnType<typeof useMoves>;

/** The same things as a menu. `onRemoved` is where the page goes once its post is deleted. */
export function PostMenu({ post, moves, onRemoved }: { post: Movable; moves: Moves; onRemoved?: () => void }) {
  const { name, open } = channelInfo[post.channel];
  const item = (label: string, onClick: () => void) => (
    <Menu.Item className="menu-item" onClick={onClick}>
      <span className="grow">{label}</span>
    </Menu.Item>
  );
  const link = (label: string, href: string) => (
    <Menu.LinkItem className="menu-item" href={href} target="_blank" rel="noreferrer">
      <span className="grow">{label}</span>
    </Menu.LinkItem>
  );
  return (
    <Menu.Root>
      <Menu.Trigger render={<IconButton icon="more" label="More" />} />
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" sideOffset={6} {...pfPortal}>
          <Menu.Popup className="pf-pop pop pop-menu">
            {post.state === "drafted" && moves.admin && item("Approve", () => moves.approve(post))}
            {post.state === "approved" && (
              <>
                {item("Mark as posted", () => moves.markPosted(post))}
                {link(`Open ${name}`, open)}
                {item("Back to draft", () => moves.toDraft(post))}
              </>
            )}
            {post.state === "posted" && (
              <>
                {post.postedUrl && link(`See it on ${name}`, post.postedUrl)}
                {item("It isn't posted", () => moves.notPosted(post))}
              </>
            )}
            {post.state === "drafted" && item("Delete", () => moves.remove(post, onRemoved))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

/** Mark as posted: where it is and the day it went up. We put it up ourselves, so this only writes it down. */
export function PostedForm({ marking, onClose, todayIso }: { marking: Moves["marking"]; onClose: () => void; todayIso: string }) {
  return marking && <Form key={marking.key} post={marking.post} open={marking.open} onClose={onClose} todayIso={todayIso} />;
}

const example: Record<Channel, string> = { linkedin: "linkedin.com/posts/…", x: "x.com/…/status/…", instagram: "instagram.com/p/…" };

function Form({ post, open, onClose, todayIso }: { post: Movable; open: boolean; onClose: () => void; todayIso: string }) {
  const { name } = channelInfo[post.channel];
  const [address, setAddress] = useState("");
  const [on, setOn] = useState<string | null>(todayIso);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!postAddress(post.channel, address)) return notSaved(`Paste the post's own address, like ${example[post.channel]}`);
    if (!on || on > todayIso) return notSaved("Pick the day it went up, today at the latest.");
    const flushed = await posts.flush(post.id);
    return flushed.ok ? movePostAction({ id: post.id, rev: posts.revOf(post.id, post.rev), move: { to: "posted", address, on } }) : flushed;
  };
  return (
    <FormDialog
      title="Mark as posted"
      open={open}
      onOpenChange={(o) => !o && onClose()}
      submit="Mark as posted"
      onSubmit={save}
      onSaved={() => toast("Posted")}
      error={error}
      onError={setError}
    >
      <div className="pf-form-wide">
        <Field label={`Its address on ${name}`} inputMode="text" autoComplete="off" value={address} onChange={setAddress} />
      </div>
      <DateField label="Went up on" iso={on} onChange={setOn} />
    </FormDialog>
  );
}
