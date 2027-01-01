// /people, basement's People page in our look (basement.studio/people, measured live at 1440 on
// 2026-11-22, .plannotator/people/basement/layout.txt). Columns at 1440 map onto our 12: the left
// third (titles, the crew list), the middle third (pictures) and the right third (text). Their
// values and joining sections are left out; the CRT wall leads straight into Contact.
import { people } from "@/content/people";
import { sitePeople } from "@/lib/server/site-people";
import { CrewBoard } from "./crew-list";
import s from "./people.module.css";

export { PeopleWall } from "./wall";

export function PeopleIntro() {
  const { title, text } = people.intro;
  return (
    <header className={`grid-12 ${s.intro}`}>
      <h1 data-intro="fade" data-delay="0.5">{title}</h1>
      {text.map((t, i) => (
        <p key={t} data-intro="fade" data-delay={(0.7 + i * 0.1).toFixed(1)}>{t}</p>
      ))}
    </header>
  );
}

export async function PeopleCrew() {
  const { title, join } = people.crew;
  const crew = await sitePeople();
  return (
    <section className={`section grid-12 ${s.crew}`} aria-labelledby="crew-title">
      <div className={s.crewHead} data-reveal="fade">
        <h2 className="big-type" id="crew-title">{title}</h2>
        <span className="big-type" aria-label={`${crew.length} people`}>{crew.length}</span>
      </div>
      <CrewBoard crew={crew} join={join} />
    </section>
  );
}
