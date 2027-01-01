// The words on /people. basement's People page (basement.studio/people) for our crew: the
// intro, the team list beside a picture per person, then the CRT wall of our work
// (components/people/wall.tsx). "Join the Crew" in the grid opens an email.
//
// The crew themselves are in the database, where each of them edits their own in Settings (lib/crew/profile.ts). The five
// below stand in for them when the site runs without one.
//
// Portraits are shown in black and white, as basement does. A Picture without `src` renders as
// an empty well at its size, so the layout holds until the photo arrives.

export type Picture = { src?: string; width: number; height: number; alt: string };

/** the disciplines the list groups people under, in the order they're listed */
export const groups = ["Design and Engineering", "Machine Learning and AI", "Marketing", "Research"] as const;

export type Person = {
  /** their crew id */
  id: string;
  name: string;
  role: string;
  /** the discipline the list groups them under, as basement groups by department */
  group: (typeof groups)[number];
  links: { label: string; href: string }[];
  picture: Picture;
};

export type PeopleContent = {
  intro: { title: string; text: [string, string] };
  crew: { title: string; join: string; people: Person[] };
};

export const people = {
  intro: {
    title: "People",
    text: [
      "Blank is its people, and the people who trust it. We take brands onto surfaces they never thought they could reach, with an artist's eye and an engineer's hands, and give them the image they deserve in 2027.",
      "We push technology to its extreme to meet you where you want to see yourself. In a post-agentic era your vision and your business both need rethinking, and that is where we take you.",
    ],
  },
  crew: {
    title: "The Crew",
    join: "Join the Crew",
    // A-Z by first name, as basement sorts theirs
    people: [
      {
        id: "aryan",
        name: "Aryan Kathawale",
        role: "Co-founder, Design and Engineering",
        group: "Design and Engineering",
        links: [
          { label: "Site", href: "https://tldr.aryank.space" },
          { label: "X", href: "https://x.com/blank_spacets" },
          { label: "GitHub", href: "https://github.com/kiritocode1" },
        ],
        picture: { src: "/people/crew/aryan.webp", width: 596, height: 684, alt: "Aryan Kathawale" },
      },
      {
        id: "hitendra",
        name: "Hitendra Kawale",
        role: "Co-founder, ML and AI",
        group: "Machine Learning and AI",
        links: [
          { label: "Site", href: "https://hitendra.dev" },
          { label: "LinkedIn", href: "https://linkedin.com/in/hitendra-kawale" },
          { label: "X", href: "https://x.com/hituhitesh303" },
          { label: "GitHub", href: "https://github.com/HitendraKawale" },
        ],
        picture: { src: "/people/crew/hitendra.webp", width: 596, height: 684, alt: "Hitendra Kawale" },
      },
      {
        id: "janvi",
        name: "Janvi (Jèh)",
        role: "Researcher",
        group: "Research",
        links: [{ label: "X", href: "https://x.com/cosmeratech" }],
        picture: { src: "/people/crew/janvi.webp", width: 596, height: 684, alt: "Janvi (Jèh)" },
      },
      {
        id: "mayank",
        name: "Mayank Kudu",
        role: "Frontend Engineer",
        group: "Design and Engineering",
        links: [
          { label: "Site", href: "https://maynkudu.com" },
          { label: "X", href: "https://x.com/maynkudu" },
        ],
        picture: { src: "/people/crew/mayank.webp", width: 596, height: 684, alt: "Mayank Kudu" },
      },
      {
        id: "siddhi",
        name: "Siddhi Donode",
        role: "Chief Marketing Officer",
        group: "Marketing",
        links: [{ label: "Site", href: "https://casti71.com" }],
        picture: { src: "/people/crew/siddhi.webp", width: 596, height: 684, alt: "Siddhi Donode" },
      },
    ],
  },
} satisfies PeopleContent;
