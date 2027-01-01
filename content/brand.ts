// The Brand page and the nav logo's menu: every library we have a brand for, and what each offers.
// A new library is one more entry in `libraries`. After changing a mark, a film or a colour run
// `pnpm brand:files`, which writes public/brand/<library> (SVG, PNG, colours, zip) from this file.
// People can take all of it: marks as SVG and PNG, films as MP4, and art copied or saved as a PNG.
import { BI } from "@/lib/mark/bi-icon";
import { wordmark } from "@/lib/mark/wordmark";

type Shape = { width: number; height: number; path: string };
export type Mark = Shape & { kind: "mark"; file: string; name: string };
/** `src` is the full-quality file people download; `web` is a lighter copy to play, when it needs one */
export type Film = { kind: "film"; name: string; src: string; web?: string; poster: string; aspect: string; /** the piece at rest, to copy or save as a PNG */ image?: string };
export type Art = { kind: "art"; name: string; src: string; alt: string; aspect: string };
type Piece = Film | Art;
/** a row of one to three pieces across */
export type Row = readonly [Piece] | readonly [Piece, Piece] | readonly [Piece, Piece, Piece];
export type Library = {
  id: string;
  name: string;
  /** the film under the page title */
  lead?: Film;
  marks: readonly Mark[];
  motion?: readonly Row[];
  colours?: true;
  /** the crew's ID cards, live */
  cards?: true;
  /** who made the 3D models in its artwork, which their licence asks us to say */
  credits?: string;
  sections: readonly { title?: string; rows: readonly Row[] }[];
};

const mark = (file: string, name: string, shape: Shape): Mark => ({ kind: "mark", file, name, ...shape });
const film = (file: string, name: string, aspect: string, more: Pick<Film, "web"> = {}): Film => ({
  kind: "film", name, aspect, src: `/brand/film/${file}.mp4`, poster: `/brand/film/${file}.webp`, ...more,
});
const art = (file: string, name: string, aspect: string, alt: string): Art => ({ kind: "art", name, src: `/brand/art/${file}.webp`, aspect, alt });
/** A piece of art that moves: recorded from its live frame on Doop, a six second loop, with the still beside it. */
const live = (file: string, name: string, aspect: string): Film => ({ ...film(file, name, aspect), image: `/brand/art/${file}.webp` });

// Blank Translation: BI beside two speech blocks (Doop, page "Blank Translation")
const speech =
  "M0 0H152L192 40V109H62L0 171ZM64 0V9A10 10 0 0 0 84 9V0ZM262 240H110L70 200V131H200L262 69ZM198 240V231A10 10 0 0 0 178 231V240Z";
const speechAt324 =
  "M324 0H476L516 40V109H386L324 171ZM388 0V9A10 10 0 0 0 408 9V0ZM586 240H434L394 200V131H524L586 69ZM522 240V231A10 10 0 0 0 502 231V240Z";

export const libraries: readonly Library[] = [
  {
    id: "blank-interfaces",
    name: "Blank Interfaces",
    lead: film("logo", "BI extends into Blank", "16 / 9"),
    marks: [mark("wordmark", "Wordmark", wordmark), mark("bi", "BI mark", BI)],
    motion: [
      [film("bi-heat", "BI in heat", "16 / 9", { web: "/brand/film/bi-heat-web.mp4" }), film("wordmark-heat", "Heat through the wordmark", "16 / 9")],
      [film("car", "Formula 1 car in heat", "16 / 9")],
      [film("typed-line", "Typed line", "16 / 9"), film("spreads", "Editorial spreads", "16 / 9")],
    ],
    colours: true,
    cards: true,
    credits: "/brand/CREDITS.txt",
    sections: [
      {
        title: "Posters",
        rows: [
          [
            live("poster-gods-image", "God's image, black", "1131 / 1600"),
            art("poster-launch", "Launch", "1131 / 1600", "Poster: Agency in the era of infinite software, a rocket in heat"),
          ],
          [
            art("poster-plato", "Plato", "1131 / 1600", "Poster: the BI mark beside a bust of Plato in heat"),
            art("poster-dune", "Dune field", "1131 / 1600", "Poster: the Blank wordmark over a dune field in heat"),
            art("poster-roadster", "Roadster", "1131 / 1600", "Poster: a roadster in heat above the Blank wordmark"),
          ],
          [
            art("poster-lineage", "Lineage", "1131 / 1600", "Poster: three rockets at their true heights, in heat"),
            live("poster-gods-image-sand", "God's image, sandpaper", "1131 / 1600"),
            art("poster-cybertruck", "Cybertruck", "1131 / 1600", "Poster: a truck in heat under the BI mark"),
          ],
          [
            art("poster-sand", "Dune, sandpaper", "1131 / 1600", "Poster: a dune in heat on sandpaper"),
            art("poster-process", "Process", "1131 / 1600", "Poster: the three steps of our process, drawn as a diagram"),
            art("poster-statement", "Statement, black", "1131 / 1600", "Poster: what we do, in white type on black"),
          ],
          [
            art("direction-sand", "Statement, sandpaper", "8 / 9", "What we do, in black type on sandpaper above the BI mark"),
            art("direction-noir", "Infinite software", "8 / 9", "Agency in the era of infinite software, in white type on black above the BI mark"),
          ],
        ],
      },
      {
        title: "Concept art",
        rows: [
          [live("hands", "Hands", "16 / 9")],
          [live("david", "David", "1"), art("plato", "Plato", "1", "A bust of Plato in heat"), live("socrates", "Socrates", "1")],
          [art("redeemer", "Christ the Redeemer", "1", "Christ the Redeemer in heat"), live("christ", "Weathered bust", "1")],
          [art("keycap", "Keycap", "8 / 9", "The BI mark stamped into a black keycap"), art("casing", "Casing", "8 / 9", "The Blank wordmark raised on a black casing")],
          [art("device", "Device", "16 / 9", "The BI mark raised on a matte black device")],
          [film("tree", "The homepage as agents read it", "8 / 9"), art("tag", "Tag", "8 / 9", "A steel tag with the BI mark embossed on it")],
        ],
      },
      {
        title: "Out in the world",
        rows: [
          [film("metro", "Metro screen", "16 / 9")],
          [art("billboard", "Billboard", "3 / 2", "A street billboard with heat passing through the wordmark"), art("wall", "Wall", "3 / 2", "Two posters pasted on a concrete wall")],
          [live("stage", "Stage", "16 / 9")],
          [
            art("beanie", "Beanie, heat", "3 / 2", "A beanie with the BI mark on a heat label"),
            art("beanie-noir", "Beanie, black", "3 / 2", "A beanie with the BI mark in heat on a black label"),
            art("beanie-sand", "Beanie, sandpaper", "3 / 2", "A beanie with the BI mark in heat on a sandpaper label"),
          ],
          [art("tee-plato", "Plato tee, turning", "3 / 2", "A black tee with Plato in heat on the back, mid turn"), art("tee-david-motion", "David tee, turning", "3 / 2", "A black tee with David in heat on the back, mid turn")],
          [
            art("tee-david", "David tee", "3 / 2", "A black tee with David in heat on the back"),
            art("tee-socrates", "Socrates tee", "3 / 2", "A black tee with Socrates in heat on the back"),
            art("tee-redeemer", "Redeemer tee", "3 / 2", "A black tee with Christ the Redeemer in heat on the back"),
          ],
          [art("frames", "Three frames", "16 / 9", "Three framed posters in sunlight")],
          [art("display", "Display frame", "4 / 3", "A poster in a metal frame"), art("phone", "Podcast, on the rock", "4 / 3", "The Infinite Software podcast on a phone, standing on a rock")],
          [
            film("stories", "Social stories", "9 / 16"),
            art("phone-close", "Podcast, close", "9 / 16", "The Infinite Software podcast on a phone, close"),
            art("tote", "Tote", "9 / 16", "A tote bag with the BI mark"),
          ],
          [art("business-cards", "Business cards", "3 / 2", "Business cards on sandpaper and black"), art("sweatshirt", "Sweatshirt", "3 / 2", "A black sweatshirt with Plato in heat on the chest")],
        ],
      },
    ],
  },
  {
    id: "blank-translation",
    name: "Blank Translation",
    marks: [
      mark("logo", "Logo", { width: 586, height: 240, path: `${BI.path.replaceAll("M242 0H282L304 22V218L282 240H242Z", "M240 0H280L302 22V218L280 240H240Z")} ${speechAt324}` }),
      mark("icon", "Icon", { width: 262, height: 240, path: speech }),
    ],
    sections: [
      {
        rows: [
          [art("translation-preview", "Link preview", "2 / 1", "Blank Translation: translate your React app with your own model")],
          [
            art("translation-banner", "Banner, black", "16 / 5", "The Blank Translation banner on black, with heat through the wordmark"),
            art("translation-banner-sand", "Banner, sandpaper", "16 / 5", "The Blank Translation banner on sandpaper, with heat through the wordmark"),
          ],
        ],
      },
    ],
  },
];

export const inks = [
  { id: "white", label: "white", hex: "#ffffff" },
  { id: "black", label: "black", hex: "#000000" },
] as const;

/** Depth is the Turbo colour map, 17 even stops from far to near. Heat is the ramp our artwork uses. */
export const colours = {
  depth: [
    "#30123b", "#4040a1", "#466be3", "#4193fe", "#28bbeb", "#17dcc2", "#32f197", "#6dfd62", "#a4fc3b",
    "#caed33", "#ecd139", "#fcae34", "#fb8022", "#ec520e", "#d23005", "#ac1601", "#7a0402",
  ],
  heat: [
    { name: "Blue", hex: "#186add" },
    { name: "Sky", hex: "#9bbfd3" },
    { name: "Mint", hex: "#86d9a6" },
    { name: "Yellow", hex: "#f6da75" },
    { name: "Red", hex: "#d72f21" },
  ],
  neutral: [
    { name: "White", hex: "#ffffff" },
    { name: "Sandpaper", hex: "#f1efeb" },
    { name: "Noir", hex: "#0e0e0e" },
    { name: "Black", hex: "#000000" },
  ],
} as const;

export const svgOf = (m: Shape, fill: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${m.width} ${m.height}" fill="${fill}"><path fill-rule="evenodd" d="${m.path}"/></svg>`;

export const markFile = (library: string, m: Mark, ink: string, ext: "svg" | "png") => `/brand/${library}/${m.file}-${ink}.${ext}`;
export const zipOf = (library: string) => `/brand/${library}.zip`;
