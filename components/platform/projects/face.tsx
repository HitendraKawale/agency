import type { Person } from "@/lib/platform/project";

/**
 * The crew's portraits are dark, on black, with room around the head. This small they need the face itself, lifted, and
 * the black let through to the circle behind.
 */
const close = "size-full scale-[2] object-cover object-top mix-blend-lighten brightness-[1.35]";

/** Someone's photo, or their initials without one. The name beside it says who; on its own it needs a `title`. */
export function Face({ person, size = 20, title }: { person: Person; size?: number; title?: string }) {
  return (
    <span title={title} className="isolate inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-[#3a3a3a] font-semibold text-ink-2" style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}>
      {person.photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- a 20px picture from our own folder
        <img src={person.photo} alt={title ?? ""} width={size} height={size} className={close} style={{ transformOrigin: person.face }} />
      ) : (
        person.initials
      )}
    </span>
  );
}
