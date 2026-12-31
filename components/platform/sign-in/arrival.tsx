"use client";

// "You're in": the crew member's own badge drops in beside the words, and Enter takes them on. Every way of signing in ends
// here. GitHub lands on /sign-in/welcome (`Arrived`); a passkey and a code get here without leaving the page (`useArrival`). A client
// or referrer goes straight on, or, the first time, to /sign-in/first (first-visit.tsx), which ends with their own card here.
import { CornerDownLeft } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { startTransition, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Key, Words } from "@/components/ui/lines";
import { passBack } from "@/lib/crew/pass";
import type { Me } from "@/lib/people/person";
import type { CrewCard } from "@/lib/server/card";
import type { BadgeFace } from "../join/badge";
import { Room, Way, type Line } from "./room";

const load = () => import("./arrival-badge");
const ArrivalBadge = dynamic(load, { ssr: false });
/** Fetch the badge ahead, while there is time: it is the heaviest thing here. */
export const warmBadge = () => void load();

const PULL = 340; // ms the card is on its way up before the app is asked for

type Arrival = {
  /** signed in, from the moment it is known: nothing on the page may be pressed again */
  arriving: boolean;
  /** the card is up, or there is none and the app is on its way */
  here: boolean;
  note: string | null;
  going: boolean;
  arrive: () => Promise<void>;
  line: Line;
  aside: ReactNode;
};

export function useArrival(next: string, first: CrewCard | null = null): Arrival {
  const router = useRouter();
  const [card, setCard] = useState(first);
  const [arriving, setArriving] = useState(first !== null);
  const [offline, setOffline] = useState(false);
  const [here, setHere] = useState(first !== null);
  const [going, setGoing] = useState(false);
  const gone = useRef(false);

  // A client navigation, so the page can give way to the app (leave.ts). A tab nobody is looking at simply loads, and so does one where
  // the app takes too long.
  const enter = useCallback(
    (wait: number, to = next) => {
      if (gone.current) return;
      if (!navigator.onLine) return setOffline(true); // going now would lose the page to the browser's own error
      gone.current = true;
      setGoing(true);
      if (document.hidden) return window.location.replace(to);
      setTimeout(() => startTransition(() => router.replace(to)), matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : wait);
    },
    [next, router],
  );
  useEffect(() => {
    if (!going) return;
    const slow = setTimeout(() => window.location.replace(next), 10_000);
    return () => clearTimeout(slow);
  }, [going, next]);

  useEffect(() => {
    const online = () => setOffline(false);
    addEventListener("online", online);
    return () => removeEventListener("online", online);
  }, []);

  const arrive = useCallback(async () => {
    setArriving(true);
    const mine = await fetch("/sign-in/card", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ card: CrewCard | null; me: Me | null }>) : null))
      .catch(() => null);
    setHere(true);
    if (mine?.card) setCard(mine.card);
    // a client or referrer's first time: their name, photo and card, then the handshake (first-visit.tsx)
    else if (mine?.me && !mine.me.welcomedIso) enter(0, `/sign-in/first?next=${encodeURIComponent(next)}`);
    else enter(0);
  }, [enter, next]);

  // while the card is up: the app is fetched ahead, and Enter works wherever the focus is
  const up = here && card !== null;
  useEffect(() => {
    if (!up) return;
    router.prefetch(next);
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.repeat || e.isComposing || e.target instanceof HTMLButtonElement) return;
      e.preventDefault();
      enter(PULL);
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [up, next, router, enter]);

  const face = useMemo<BadgeFace | null>(() => card && { ...card, issued: card.joinedIso, back: passBack(card.invitedBy, card.joinedIso) }, [card]);
  const name = card?.name.trim().split(/\s+/)[0];
  return {
    arriving,
    here,
    note: offline ? "You're offline. Try again once you're connected." : null,
    going,
    arrive,
    line: {
      key: "in",
      says: true,
      line: <span role="status">{here && <Words text={name ? `You're in, ${name}.` : "You're in."} />}</span>,
      row: up && (
        <>
          <Way onClick={() => enter(PULL)}>Come in</Way>
          <span className="flex items-center gap-2.5 max-[760px]:hidden">
            or press <Key icon={CornerDownLeft} label="Return" />
          </span>
        </>
      ),
    },
    aside: up && face && <ArrivalBadge face={face} label={`Your crew badge: ${card.name}`} going={going} />,
  };
}

/** /sign-in/welcome */
export function Arrived({ card, next }: { card: CrewCard; next: string }) {
  const { going, note, line, aside } = useArrival(next, card);
  return <Room at={0} note={note} going={going} aside={aside} lines={[line]} />;
}
