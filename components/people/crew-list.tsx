"use client";

// basement's Crew (pinned in reference/basement-crew/group.html): the list on the left, the
// portrait grid on the right, linked. Hovering a row lights that person's portrait with basement's
// hatch, and hovering a portrait lights their row. The list is grouped by discipline, A-Z within each
// group, with "A-Z" over the name column as a label. The portraits run in the same order as the list.
// While one person is hovered, everyone else's row and portrait fade to half (basement's 0.2s).
//
// A row is basement's: four equal columns, the name in the first on one line, the role and the links
// across the other three, a rule under every row. Links are words with grey commas between them;
// GitHub and X show their marks instead (simple-icons@13.21.0 paths).
import { Fragment, useState } from "react";
import { groups as GROUPS, type Person } from "@/content/people";
import { site } from "@/content/home";
import { vars } from "@/lib/utils";
import s from "./people.module.css";

type Hover = { on: string | null; set: (name: string | null) => void };

/** portraits per row on desktop and on a phone; people.module.css .faces matches them */
const COLS = 4;
const COLS_PHONE = 3;

const MARKS: Record<string, string> = {
  GitHub:
    "M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12",
  X: "M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z",
};

function Row({ p, hover }: { p: Person; hover: Hover }) {
  return (
    <li data-on={hover.on === p.name || undefined} onPointerEnter={() => hover.set(p.name)} onPointerLeave={() => hover.set(null)}>
      <span className={s.clamp} title={p.name}>{p.name}</span>
      <span className={s.rest}>
        <span className={s.clamp} title={p.role}>{p.role}</span>
        <span className={s.links}>
          {p.links.map((l, i) => (
            <Fragment key={l.href}>
              {i > 0 && <span className={s.comma}>,</span>}
              <a href={l.href} target="_blank" rel="noreferrer" aria-label={l.label}>
                {MARKS[l.label] ? (
                  <svg viewBox="0 0 24 24" aria-hidden className={s.mark}><path d={MARKS[l.label]} fill="currentColor" /></svg>
                ) : (
                  <span className="tube" aria-hidden>{l.label}</span>
                )}
              </a>
            </Fragment>
          ))}
        </span>
      </span>
    </li>
  );
}

export function CrewBoard({ crew, join }: { crew: Person[]; join: string }) {
  const [on, set] = useState<string | null>(null);
  const hover = { on, set };
  // groups in content/people.ts order, empty ones left out; people A-Z within each
  const groups = GROUPS.map((g) => ({
    name: g,
    people: crew.filter((p) => p.group === g).sort((a, b) => a.name.localeCompare(b.name)),
  })).filter((g) => g.people.length > 0);
  const ordered = groups.flatMap((g) => g.people);

  return (
    <>
      <div className={s.list} data-active={on !== null || undefined} data-reveal="fade">
        {groups.map((g, i) => (
          <div key={g.name} className={s.group}>
            <div className={s.listHead}>
              {i === 0 && <span>A-Z</span>}
              <h3>{g.name}</h3>
            </div>
            <ul>{g.people.map((p) => <Row key={p.name} p={p} hover={hover} />)}</ul>
          </div>
        ))}
      </div>
      {/* four across (basement has six; with five of us the user wanted bigger portraits), three on
          a phone; the join tile takes the rest of the last row */}
      <ul className={s.faces} data-active={on !== null || undefined} data-reveal="lift">
        {ordered.map((p) => (
          <li key={p.name} data-on={on === p.name || undefined} onPointerEnter={() => set(p.name)} onPointerLeave={() => set(null)}>
            {p.picture.src ? (
              <img className={s.pic} src={p.picture.src} width={p.picture.width} height={p.picture.height} alt={p.name} loading="lazy" decoding="async" />
            ) : (
              <div className={s.pic} style={{ aspectRatio: `${p.picture.width} / ${p.picture.height}` }} aria-hidden />
            )}
          </li>
        ))}
        <li className={s.joinTile} style={vars({ "--span": COLS - (crew.length % COLS), "--span-phone": COLS_PHONE - (crew.length % COLS_PHONE) })}>
          <a href={`mailto:${site.email}`}><span className="tube">{join} →</span></a>
        </li>
      </ul>
    </>
  );
}
