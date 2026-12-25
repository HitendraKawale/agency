"use client";

import { saveBroadcastAction } from "@/app/(platform)/admin/broadcasts/actions";
import { makeAutosave } from "@/components/platform/autosave";
import type { Written } from "@/lib/broadcasts/write";

/** Broadcasts being written, which save themselves. */
export const drafts = makeAutosave<Written>(saveBroadcastAction);
