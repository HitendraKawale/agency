import { useRef, type ComponentProps } from "react";
import { answerType } from "@/components/ui/lines";
import { cn } from "@/lib/utils";

export const DIGITS = 6;
export const digitsOf = (typed: string) => typed.replace(/\D/g, "").slice(0, DIGITS);

type Props = { form: string; onType: (value: string) => void; onSend: () => void; wrong: boolean } & Omit<ComponentProps<"input">, "form" | "onChange">;

/** A code typed at the size of the question. The phone or Mail can fill it in. */
export function CodeField({ form, onType, onSend, wrong, ...input }: Props) {
  return (
    <form
      id={form}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        onSend();
      }}
      className={cn("mt-5 flex h-[1.05em] items-center", answerType)}
    >
      <input
        name="code"
        aria-describedby="si-note"
        aria-invalid={wrong || undefined}
        inputMode="numeric"
        pattern="[0-9 ]*"
        autoComplete="one-time-code"
        placeholder={"0".repeat(DIGITS)}
        onChange={(e) => onType(e.target.value)}
        className="block h-full w-full bg-transparent p-0 tabular-nums outline-none! placeholder:text-ink-4 autofill:shadow-[inset_0_0_0_1000px_var(--color-noir)]! autofill:[-webkit-text-fill-color:#fff]"
        {...input}
      />
    </form>
  );
}

/** Shakes the field's form, as /contact does at a wrong answer, and waits for the end of it. */
export function useShake() {
  const field = useRef<HTMLInputElement>(null);
  const shake = async () => {
    const form = field.current?.form;
    if (!form || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    form.classList.remove("animate-shake");
    void form.offsetWidth; // restart the animation
    form.classList.add("animate-shake");
    await Promise.all(form.getAnimations().map((a) => a.finished)).catch(() => null);
  };
  return { field, shake };
}
