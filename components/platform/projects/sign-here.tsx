"use client";

/* Signing on the contract itself. After Bencho's "Signature pad" (bencho.dev/licence, MIT): white paper, a line to sign on,
   and a Clear that takes the ink back the way it was given. What is drawn is the same path a stored signature is
   (components/platform/proposal/signature.tsx), so the PDF can print it. */
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/platform/button";
import { SignaturePad } from "@/components/platform/proposal/signature";
import { typedSignature } from "@/lib/proposals/typed-signature";
import { cn } from "@/lib/utils";

const REWIND = 520;
const field = "h-10 w-full rounded-lg bg-raised px-3 text-[14px] text-ink outline-none transition-colors duration-150 placeholder:text-faint focus:bg-raised-hover max-md:text-[16px]";

export function SignHere({ name: knownName, company: knownCompany, onSign }: { name: string; company: string; onSign: (s: { name: string; company: string; path: string }) => void }) {
  const [path, setPath] = useState("");
  const [name, setName] = useState(knownName);
  const [company, setCompany] = useState(knownCompany);
  const [going, setGoing] = useState(false);
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const clear = () => {
    const points = path.split(/(?= L)|(?= M)/);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setPath("");
    setGoing(true);
    const from = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - from) / REWIND);
      const eased = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      setPath(points.slice(0, Math.round(points.length * (1 - eased))).join(""));
      if (k < 1) frame.current = requestAnimationFrame(step);
      else setGoing(false);
    };
    frame.current = requestAnimationFrame(step);
  };
  const ready = path.length > 40 && !going && name.trim() && company.trim();
  return (
    <form
      className="grid gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) onSign({ name: name.trim(), company: company.trim(), path });
      }}
    >
      <label>
        <span className="sr-only">Your full legal name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your full legal name" autoComplete="name" maxLength={120} className={field} />
      </label>
      <label>
        <span className="sr-only">Company</span>
        <input value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Company" autoComplete="organization" maxLength={120} className={field} />
      </label>
      <div className={cn("relative overflow-hidden rounded-xl bg-white text-noir [&_.pf-sign-pad]:m-0! [&_.pf-sign-pad]:h-auto! [&_.pf-sign-pad]:w-full! [&_.pf-sign-pad]:border-0! [&_.pf-sign-pad]:bg-transparent! [&_path]:stroke-noir!", going && "pointer-events-none")}>
        <span className="pointer-events-none absolute inset-x-6 bottom-[26%] h-px bg-noir/15" aria-hidden />
        <span className={cn("pointer-events-none absolute inset-x-0 bottom-[10%] text-center text-[12px] text-noir/45 transition-opacity duration-200", path && "opacity-0")} aria-hidden>
          Sign here
        </span>
        <SignaturePad path={path} onDraw={setPath} />
        {path && !going && (
          <button type="button" onClick={clear} className="absolute right-2 top-2 h-7 rounded-md bg-noir/[0.07] px-2.5 text-[12px] font-medium transition-colors duration-150 hover:bg-noir/[0.12]">
            Clear
          </button>
        )}
      </div>
      <span className="mt-1 flex items-center justify-between gap-2">
        <Button size="md" tone="primary" type="submit" disabled={!ready}>Agree and sign</Button>
        {!path && <Button size="md" tone="ghost" disabled={!name.trim()} onClick={() => setPath(typedSignature(name.trim()))}>Type it instead</Button>}
      </span>
    </form>
  );
}
