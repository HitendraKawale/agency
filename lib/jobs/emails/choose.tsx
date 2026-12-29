// The email a returning client gets when a request comes in from an address we know (Doop page "Returning client", R1 and
// R1b): which of their projects it is for, as one tile each, or something new. Each tile opens /request/<token> with that
// answer picked; nothing changes until they press it there.
import { Text } from "react-email";
import { Choice, Letter, Quote, Signature } from "./parts";

export type ChooseProps = {
  base: string;
  first: string;
  email: string;
  client: string;
  wrote: string;
  /** when they sent it, "14:02" in India */
  at: string;
  offers: { title: string; meta: string; icon: string; href: string }[];
  fresh: { icon: string; href: string };
  /** who a reply reaches */
  replyName: string;
};

const count = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

/** The subject, the preview and the big line, by how many projects there are to pick from. */
export function chooseWords(offers: number, onlyName: string | undefined) {
  if (offers === 0) return { subject: "What should we call your new project?", preview: "Give it a name and it becomes a project of its own.", statement: "What should we call this one?" };
  if (offers === 1) return { subject: `Is your request for ${onlyName}?`, preview: "Or is it something new? One tap tells us where it goes.", statement: `Is this for ${onlyName}?` };
  return { subject: "Which project is your request for?", preview: `You already have ${count[offers] ?? offers} projects with us. One tap tells us where this one goes.`, statement: "Which project is this for?" };
}

export default function Choose({ base, first, email, client, wrote, at, offers, fresh, replyName }: ChooseProps) {
  const words = chooseWords(offers.length, offers[0]?.title);
  const lead =
    offers.length === 0
      ? `Thanks for writing, ${first}. Give it a name and it becomes a project of its own.`
      : offers.length === 1
        ? `Thanks for writing, ${first}. Tap one and it goes straight to the right person.`
        : `Thanks for writing, ${first}. Tap the one it belongs to and it goes straight to the person already on it.`;
  return (
    <Letter
      base={base}
      preview={words.preview}
      about={client}
      statement={words.statement}
      lead={lead}
      foot={`This went to ${email} because a request came in from it. If that wasn't you, ignore it and nothing changes.`}
      signature={<Signature card={`${base}/email/card-blank.png`} name="Blank" role="blankinterfaces.com" note={`Reply and it goes to ${replyName}.`} />}
    >
      <Quote meta={`You wrote at ${at}:`} body={wrote} />
      {offers.map((o, i) => (
        <Choice key={o.href} href={o.href} icon={o.icon} title={o.title} meta={o.meta} action={offers.length === 1 ? "Yes, add it" : "Add it here"} gap={i === 0 ? 36 : 8} />
      ))}
      <Choice href={fresh.href} icon={fresh.icon} title="Something new" meta="A project of its own, named by you" action="Name it" gap={offers.length === 0 ? 36 : 24} />
      <Text style={{ margin: "20px 0 0", fontSize: 14, lineHeight: "20px", color: "#6b6b6b" }}>
        {offers.length === 0 ? "If you'd rather not, leave it. We'll name it for you." : "If you'd rather not pick, leave it. We'll treat it as something new."}
      </Text>
    </Letter>
  );
}
