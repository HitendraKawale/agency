import type { Person } from "@/lib/broadcasts/audience";

/** Who gets it: a name, their company and the address it goes to. */
export function PeopleList({ people }: { people: Pick<Person, "email" | "name" | "of">[] }) {
  return (
    <ul className="pf-cast-people">
      {people.map((p) => (
        <li key={p.email}>
          <span>
            <strong>{p.name}</strong> {p.of}
          </span>
          <span>{p.email}</span>
        </li>
      ))}
    </ul>
  );
}
