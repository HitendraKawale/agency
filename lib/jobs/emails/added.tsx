// "Priya added you to Booking site" (lib/jobs/added.ts sends it), drawn as the Doop frame "D20 Added to a project": the
// project's card, who is on it (the crew with their cards, the client's people with their initials), and the way in.
import { firstName } from "@/lib/platform/format";
import { Action, artOf, Card, Letter, Person, type Signed } from "./parts";

export type AddedProps = {
  base: string;
  /** who was added */
  name: string;
  email: string;
  /** the contact who added them */
  by: string;
  project: string;
  clientName: string;
  fields: [string, string][];
  people: { card: string | null; initials: string; name: string; meta: string }[];
  icon: string | null;
  sign: Signed;
  url: string;
};

export const addedSubject = (by: string, project: string) => `${firstName(by)} added you to ${project}`;

export default function AddedEmail({ base, name, email, by, project, clientName, fields, people, icon, sign, url }: AddedProps) {
  const who = firstName(by);
  return (
    <Letter
      base={base}
      preview={`You can read everything, write to us, approve work and sign, the same as ${who}.`}
      about={clientName}
      statement={`${who} added you\nto ${project}.`}
      lead={`Hi ${firstName(name)}, you're on ${project} now. You can read everything, write to us, approve work and sign, the same as ${who}.`}
      signature={sign}
      foot={`${who} can take you off the project from its page. If you don't know ${who}, ignore this and nothing changes.`}
    >
      <Card base={base} name={project} sub={clientName} fields={fields} icon={icon} art={artOf(base, 0, 1)} />
      <p style={{ margin: "40px 0 0", fontSize: 15, lineHeight: "22px", fontWeight: 600, letterSpacing: "-0.01em" }}>Who&apos;s on it</p>
      <div style={{ marginTop: 8 }}>
        {people.map((p) => (
          <Person key={`${p.name}${p.meta}`} {...p} />
        ))}
      </div>
      <Action label="Open the project" url={url} note={`Sign in with ${email}. There's no password: we email you a code each time.`} />
    </Letter>
  );
}
