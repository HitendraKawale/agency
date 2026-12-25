"use client";

import { savePostAction } from "@/app/(platform)/admin/social/actions";
import { makeAutosave } from "@/components/platform/autosave";
import type { Content } from "@/lib/social/write";

/** Posts being written, which save themselves. */
export const posts = makeAutosave<Content>(savePostAction);
