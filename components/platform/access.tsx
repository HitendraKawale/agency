"use client";

import { createContext, useContext, type ReactNode } from "react";
import { may, type Ability, type Access } from "@/lib/crew/access";

const Mine = createContext<Access>({ role: "member", can: [] });

/** What the signed-in crew member may do, for the pages under /admin to leave out the rest. The server checks it again. */
export function AccessProvider({ role, can, children }: Access & { children: ReactNode }) {
  return <Mine.Provider value={{ role, can }}>{children}</Mine.Provider>;
}

export const useMay = (what: Ability | "people") => may(useContext(Mine), what);
