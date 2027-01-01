import type { Metadata } from "next";
import { CopyPill, DownloadIcon, DownloadPill, GitHubIcon, SavePngPill } from "@/components/brand/actions";
import { Colours } from "@/components/brand/colours";
import { FilmPlayer } from "@/components/brand/film-player";
import { IdCards } from "@/components/brand/id-cards";
import { Contact } from "@/components/sections/contact";
import { Footer } from "@/components/sections/footer";
import { Nav } from "@/components/sections/nav";
import { Button } from "@/components/ui/button";
import { inks, libraries, markFile, svgOf, zipOf, type Art, type Film, type Library, type Mark, type Row } from "@/content/brand";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Brand · Blank Interfaces",
  description: "Logos, films, colours and artwork from Blank Interfaces and Blank Translation. Copy or download any of it.",
};

const caption = "mt-2 flex min-h-8 flex-wrap items-center justify-between gap-3 text-sm font-medium tracking-[-0.01em] text-ink-1";

function FilmPiece({ film, eager }: { film: Film; eager?: boolean }) {
  return (
    <div>
      <FilmPlayer film={film} eager={eager} />
      <div className={caption}>
        <span>{film.name}</span>
        <span className="flex flex-wrap gap-1.5">
          {film.image && (
            <>
              <CopyPill text={{ image: film.image }} label={`Copy ${film.name} as an image`}>Copy</CopyPill>
              <SavePngPill src={film.image} name={film.name} />
            </>
          )}
          <DownloadPill href={film.src} label={`Download ${film.name} as MP4`}>MP4</DownloadPill>
        </span>
      </div>
    </div>
  );
}

function ArtPiece({ art }: { art: Art }) {
  return (
    <div>
      {/* sized WebP already, so the image optimizer has nothing to add */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={art.src} alt={art.alt} loading="lazy" decoding="async" className="w-full rounded-md bg-ground object-cover" style={{ aspectRatio: art.aspect }} />
      <div className={caption}>
        <span>{art.name}</span>
        <span className="flex flex-wrap gap-1.5">
          <CopyPill text={{ image: art.src }} label={`Copy ${art.name} as an image`}>Copy</CopyPill>
          <SavePngPill src={art.src} name={art.name} />
        </span>
      </div>
    </div>
  );
}

function MarkPair({ library, mark }: { library: string; mark: Mark }) {
  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-10 max-lg:gap-x-3 max-sm:grid-cols-1">
      {inks.map((ink) => {
        const name = `${mark.name}, ${ink.label}`;
        return (
          <div key={ink.id}>
            <div className={cn("grid aspect-[5/3] place-items-center rounded-md", ink.id === "white" ? "bg-ground" : "bg-sandpaper")}>
              {/* every mark at the same height, so a wordmark and a monogram read as one set */}
              <svg viewBox={`0 0 ${mark.width} ${mark.height}`} className="h-[24%]" fill={ink.hex} role="img" aria-label={name}>
                <path fillRule="evenodd" d={mark.path} />
              </svg>
            </div>
            <div className={caption}>
              <span>{name}</span>
              <span className="flex flex-wrap gap-1.5">
                <CopyPill text={svgOf(mark, ink.hex)} label={`Copy ${name} as SVG`}>Copy SVG</CopyPill>
                <DownloadPill href={markFile(library, mark, ink.id, "svg")} label={`Download ${name} as SVG`}>SVG</DownloadPill>
                <DownloadPill href={markFile(library, mark, ink.id, "png")} label={`Download ${name} as PNG`}>PNG</DownloadPill>
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// on a phone a pair stacks, and of three the first takes the whole width with the other two under it
const across = ["grid-cols-1", "grid-cols-2 max-sm:grid-cols-1", "grid-cols-3 max-sm:grid-cols-2 max-sm:[&>:first-child]:col-span-2"];

function Rows({ rows }: { rows: readonly Row[] }) {
  return (
    <div className="grid grid-cols-1 gap-20 max-lg:gap-12">
      {rows.map((row, i) => (
        <div key={i} className={cn("grid gap-x-6 gap-y-12 max-lg:gap-x-3", across[row.length - 1])}>
          {row.map((p) => (p.kind === "film" ? <FilmPiece key={p.src} film={p} /> : <ArtPiece key={p.src} art={p} />))}
        </div>
      ))}
    </div>
  );
}

const title = "s-title mt-44 mb-8 max-lg:mt-28 max-lg:mb-6";

function LibrarySection({ library }: { library: Library }) {
  return (
    <section id={library.id} aria-labelledby={`${library.id}-title`} className="scroll-mt-10">
      <div className="mb-7 flex items-end justify-between gap-6">
        <h2 id={`${library.id}-title`} className="text-[76px] leading-[68px] font-semibold tracking-[-0.04em] text-ink-2 max-lg:text-[40px] max-lg:leading-[38px]">
          {library.name}
        </h2>
        <div className="flex shrink-0 gap-2 max-sm:flex-col max-sm:items-stretch">
          {library.github && (
            <Button href={library.github} prefetch={false} aria-label={`${library.name} on GitHub`} label={<span className="flex items-center gap-2"><GitHubIcon />GitHub</span>} />
          )}
          <Button
            href={zipOf(library.id)}
            download
            prefetch={false}
            variant="primary"
            className="group/take shrink-0"
            aria-label={`Download the ${library.name} files as a zip`}
            label={<span className="flex items-center gap-2"><DownloadIcon />Download</span>}
          />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-12">{library.marks.map((m) => <MarkPair key={m.file} library={library.id} mark={m} />)}</div>
      {library.motion && (
        <>
          <h3 className={title}>Motion</h3>
          <Rows rows={library.motion} />
        </>
      )}
      {library.colours && (
        <>
          <h3 className={title}>Colour</h3>
          <Colours />
          <div className={caption}>
            <span>Every colour</span>
            <span className="flex flex-wrap gap-1.5">
              <DownloadPill href={`/brand/${library.id}/colours.css`} label="Download the colours as CSS">CSS</DownloadPill>
              <DownloadPill href={`/brand/${library.id}/colours.json`} label="Download the colours as JSON">JSON</DownloadPill>
            </span>
          </div>
        </>
      )}
      {library.cards && (
        <>
          <h3 className={title}>ID cards</h3>
          <IdCards />
        </>
      )}
      {library.sections.map((s, i) => (
        <div key={s.title ?? i} className={s.title ? undefined : "mt-20 max-lg:mt-12"}>
          {s.title && <h3 className={title}>{s.title}</h3>}
          <Rows rows={s.rows} />
        </div>
      ))}
      {library.credits && (
        <p className="mt-12 text-sm text-ink-3">
          The heat artwork uses 3D models by other artists. <a className="text-ink-1 underline underline-offset-3 hover:text-ink" href={library.credits}>See who made them</a>
        </p>
      )}
    </section>
  );
}

// Laid out after Studio Gruhl's case study for Rerun (full panels, then pairs, with little to read) and
// Vercel's brand page (each mark on both grounds, one section and one download per product).
export default function BrandPage() {
  const lead = libraries[0]?.lead;
  return (
    <div className="page">
      <Nav />
      <header className="mt-24 mb-10 grid-12 items-end font-semibold max-lg:mt-16">
        <h1 className="col-start-1 col-end-7 text-[98px] leading-[88px] tracking-[-3.92px] text-ink-2 max-lg:text-[56px] max-lg:leading-[52px] max-lg:tracking-[-2.24px]">Brand</h1>
        <ul className="col-start-7 col-end-13 text-[24px]/[28px] tracking-[-0.72px] max-sm:text-[16px]/[20px] max-sm:tracking-[-0.32px]">
          {libraries.map((l) => (
            <li key={l.id}><a className="tube text-ink-1" href={`#${l.id}`}>{l.name}</a></li>
          ))}
        </ul>
      </header>
      {lead && <FilmPiece film={lead} eager />}
      <div className="mt-32 grid grid-cols-1 gap-44 max-lg:mt-20 max-lg:gap-28">{libraries.map((l) => <LibrarySection key={l.id} library={l} />)}</div>
      <Contact />
      <Footer />
    </div>
  );
}
