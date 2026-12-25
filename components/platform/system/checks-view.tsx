"use client";

import "./system.css";
import { useMemo, useState, type PointerEvent } from "react";
import { Icon } from "@/components/platform/icon";
import { StateNotice } from "@/components/platform/primitives";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { useRefresh } from "@/components/platform/use-refresh";
import { checkInfo, dayLine, GAP_MS, lasted, msLabel, toneOf, uptime, type Day, type Incident } from "@/lib/checks/checks";
import type { ChecksData, CheckNow, Timing } from "@/lib/checks/load";
import { fullMoment, momentLabel } from "@/lib/jobs/kinds";

/**
 * A17 Checks: what the minute tick measured. Each part now, its last 90 days, how quickly the timed ones answered over the
 * last day, and the incidents. When the last run is old, the page says that instead of passing on an old answer.
 */
export function ChecksView({ checks, incidents, timings, lastIso, nowIso }: ChecksData) {
  useRefresh(true);
  if (!lastIso)
    return (
      <Page>
        <div className="pf-notice">
          <StateNotice lead={<Icon name="checks" />} title="Nothing measured yet" body="The minute tick measures the database, the jobs and the emails every five minutes. The first results show up here on their own." />
        </div>
      </Page>
    );

  const stale = Date.parse(nowIso) - Date.parse(lastIso) > GAP_MS;
  const passing = checks.filter((c) => c.ok).length;
  const sum = (f: (c: CheckNow) => number) => checks.reduce((n, c) => n + f(c), 0);
  const timed = timings.filter((t) => checkInfo[t.check].timed && t.points.length > 1);
  return (
    <Page>
      <div className="pf-scroll pf-checks">
        <dl className="pf-figs">
          <div>
            <dt>Passing now</dt>
            <dd>{stale ? "Not known" : `${passing} of ${checks.length}`}</dd>
          </div>
          <div>
            <dt>Uptime, 90 days</dt>
            <dd>{uptime(sum((c) => c.runs), sum((c) => c.failed))}</dd>
          </div>
          <div>
            <dt>{incidents.length === 1 ? "Incident, 90 days" : "Incidents, 90 days"}</dt>
            <dd>{incidents.length}</dd>
          </div>
          <div>
            <dt>Last run</dt>
            <dd>{momentLabel(lastIso, nowIso)}</dd>
          </div>
        </dl>
        {stale && (
          <p className="pf-check-stale" role="status">
            <StatusGlyph state="waiting" />
            {`Nothing has been recorded for ${lasted(lastIso, nowIso)}. Either the minute tick has stopped or the database refuses writes.`}
          </p>
        )}

        <div className="pf-check-cols" aria-hidden>
          <span>Now</span>
          <span>Last 90 days</span>
          <span>Uptime</span>
          <span>Answers in</span>
        </div>
        <ul className="pf-check-list">
          {checks.map((c) => (
            <CheckRow key={c.check} now={c} stale={stale} />
          ))}
        </ul>

        {timed.length > 0 && (
          <section className="pf-check-sec">
            <h2>Response time, last day</h2>
            <div className="pf-timings">
              {timed.map((t) => (
                <Timings key={t.check} timing={t} nowIso={nowIso} />
              ))}
            </div>
          </section>
        )}

        <section className="pf-check-sec">
          <h2>Incidents</h2>
          {incidents.length === 0 ? (
            <p className="dim">None in the last 90 days.</p>
          ) : (
            <ul className="pf-incidents">
              {incidents.map((i) => (
                <IncidentRow key={`${i.check}-${i.fromIso}`} incident={i} nowIso={nowIso} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </Page>
  );
}

const Page = ({ children }: { children: React.ReactNode }) => (
  <section className="pf-page" aria-label="Checks">
    <header className="pf-head">
      <h1>Checks</h1>
    </header>
    {children}
  </section>
);

function CheckRow({ now: c, stale }: { now: CheckNow; stale: boolean }) {
  const { name, what, timed } = checkInfo[c.check];
  return (
    <li className="pf-check-row">
      <StatusGlyph state={stale ? "draft" : c.ok ? "done" : "failed"} />
      <div className="who">
        <strong>{name}</strong>
        <span>{stale ? "Not known" : c.ok ? what : c.detail}</span>
      </div>
      <Days days={c.days} label={`${name}, last 90 days: ${uptime(c.runs, c.failed)}`} />
      <span className="up">{uptime(c.runs, c.failed)}</span>
      <span className="ms">{timed ? msLabel(c.p95) : ""}</span>
    </li>
  );
}

/** Where the pointer is along a chart, 0 to 1. */
const along = (e: PointerEvent<HTMLElement>) => {
  const box = e.currentTarget.getBoundingClientRect();
  return Math.min(0.9999, Math.max(0, (e.clientX - box.left) / box.width));
};

/** A bar a day. The day under the pointer says what happened on it. */
function Days({ days, label }: { days: readonly Day[]; label: string }) {
  const [at, setAt] = useState<number | null>(null);
  const day = at === null ? undefined : days[at];
  const read = (e: PointerEvent<HTMLElement>) => setAt(Math.floor(along(e) * days.length));
  return (
    <div className="pf-days" role="img" aria-label={label} onPointerMove={read} onPointerDown={read} onPointerLeave={() => setAt(null)}>
      {days.map((d, i) => (
        <i key={d.iso} data-tone={toneOf(d)} data-at={i === at ? "" : undefined} />
      ))}
      {day && at !== null && (
        <span className="pf-read" style={{ left: `clamp(80px, ${((at + 0.5) / days.length) * 100}%, calc(100% - 80px))` }}>
          {dayLine(day)}
        </span>
      )}
    </div>
  );
}

const W = 1000;
const H = 100;

/** Milliseconds over a day, in grey, with the slowest answer marked. A hole in the line is a stretch nothing was measured. */
function Timings({ timing: { check, points }, nowIso }: { timing: Timing; nowIso: string }) {
  const [at, setAt] = useState<number | null>(null);
  const { marks, slowest, line } = useMemo(() => {
    const end = Date.parse(nowIso);
    const max = Math.max(...points.map((p) => p.ms), 1) * 1.15;
    const marks = points.map((p) => ({ ...p, t: Date.parse(p.atIso), x: 1 - (end - Date.parse(p.atIso)) / 86_400_000, y: 1 - p.ms / max }));
    const line = marks.map((m, i) => `${i === 0 || m.t - (marks[i - 1]?.t ?? 0) > GAP_MS ? "M" : "L"}${(m.x * W).toFixed(1)} ${(m.y * H).toFixed(1)}`).join("");
    return { marks, line, slowest: marks.reduce((a, b) => (b.ms > a.ms ? b : a)) };
  }, [points, nowIso]);
  const nearest = (x: number) => marks.reduce((best, m, i) => (Math.abs(m.x - x) < Math.abs((marks[best]?.x ?? 9) - x) ? i : best), 0);
  const read = (e: PointerEvent<HTMLElement>) => setAt(nearest(along(e)));
  const shown = (at === null ? undefined : marks[at]) ?? slowest;
  const { name } = checkInfo[check];
  return (
    <figure className="pf-timing">
      <figcaption>
        <strong>{name}</strong>
        <span>{`${at === null ? "Slowest" : fullMoment(shown.atIso)}, ${msLabel(shown.ms)}${at === null ? ` at ${momentLabel(shown.atIso, shown.atIso)}` : ""}`}</span>
      </figcaption>
      <div className="plot" role="img" aria-label={`${name} over the last day. The slowest answer took ${msLabel(slowest.ms)}, out of ${points.length}.`} onPointerMove={read} onPointerDown={read} onPointerLeave={() => setAt(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
          <path d={line} vectorEffect="non-scaling-stroke" />
        </svg>
        <i className="dot" data-heat={shown === slowest ? "" : undefined} style={{ left: `${shown.x * 100}%`, top: `${shown.y * 100}%` }} />
      </div>
      <div className="axis" aria-hidden>
        <span>A day ago</span>
        <span>Now</span>
      </div>
    </figure>
  );
}

function IncidentRow({ incident: i, nowIso }: { incident: Incident; nowIso: string }) {
  const open = i.toIso === null;
  return (
    <li>
      <StatusGlyph state={open ? "failed" : "done"} />
      <div>
        <strong>{i.check ? `${checkInfo[i.check].name} was failing` : "Nothing was recorded"}</strong>
        <p>{i.check ? (i.detail ?? `Failed ${i.runs} times in a row`) : "Either the minute tick stopped or the database refused writes."}</p>
      </div>
      <span className="when">{fullMoment(i.fromIso)}</span>
      <span className="long">{open ? `Still going, ${lasted(i.fromIso, nowIso)}` : lasted(i.fromIso, i.toIso ?? nowIso)}</span>
    </li>
  );
}
