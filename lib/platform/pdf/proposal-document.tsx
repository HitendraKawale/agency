// A sent proposal as a PDF, in the BLANK style of the Doop page "Proposal, BLANK style" (the D6 "lighter" frames):
// noir A4 pages drawn at 794 by 1123, so every size here is the frame's pixels times 0.75. It is filled from the
// same frozen content the client reads in /c, which lib/proposals/pdf.ts gathers. Long proposals flow onto more
// pages under the same header.
import { Defs, Document, Image, LinearGradient, Link, Page, Path, Rect, Stop, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";
import path from "node:path";
import type { ReactNode } from "react";
import { addDays, daysBetween, formatRupees, shortDate } from "@/lib/platform/format";
import { gstShort } from "@/lib/platform/tax";
import { notIncludedItems, paymentAmounts, paymentLabel, phaseTotal, rangeLabel, span, total, type Content } from "@/lib/proposals/content";
import type { PdfLook } from "@/lib/proposals/content";
import type { ProposalPdf } from "@/lib/proposals/pdf";
import { px } from "./geist";
import { heat, noir, paper, wordmark } from "./noir";

/** A type style of the frames: size, line height and tracking in em. */
const type = (size: number, lineHeight: number, em: number, fontWeight: 400 | 500 | 600 = 400) => ({ fontSize: px(size), lineHeight, letterSpacing: px(size) * em, fontWeight });
const stylesOf = (c: Record<keyof typeof noir, string>) => StyleSheet.create({
  page: { backgroundColor: c.ground, color: c.ink2, fontFamily: "Geist", ...type(17, 1.35, -0.015), paddingTop: px(112), paddingHorizontal: px(40), paddingBottom: px(76) },
  st: { ...type(76, 0.9, -0.045, 600), marginLeft: px(-4) },
  hd: { ...type(22, 1.1, -0.025, 600), color: c.ink },
  ld: { ...type(22, 1.25, -0.02, 500) },
  tx: type(17, 1.35, -0.015),
  md: type(15, 1.35, -0.01),
  sm: { ...type(12, 1.45, -0.01), color: c.ink3 },
  fg: { ...type(40, 1, -0.045, 600), color: c.ink, marginLeft: px(-1) },
  sb: { fontWeight: 600 },
  w: { color: c.ink },
  g: { color: c.ink3 },
  row: { flexDirection: "row" },
  left: { width: px(250), flexShrink: 0, paddingRight: px(20) },
  main: { flex: 1 },
});

const picture = (file: string) => path.join(process.cwd(), "lib/platform/pdf", file);
/** Everything that differs between the two looks: `lit` is the last phase on the calendar, `hot` its last day, `first` the first payment's bars. */
const kits = {
  colour: { c: noir, s: stylesOf(noir), cover: picture("proposal-cover.jpg"), lit: noir.ink, hot: [heat[2], heat[3], heat[5], heat[6], heat[8]], first: heat },
  bw: { c: paper, s: stylesOf(paper), cover: picture("proposal-cover-bw.jpg"), lit: "#5e5e5e", hot: [paper.ink, paper.ink], first: [paper.ink, paper.ink] },
} as const satisfies Record<PdfLook, unknown>;
type Drawn = ProposalPdf & { look: PdfLook };

/** Geist SemiBold's advance widths for a price, in em */
const advance: Record<string, number> = { "0": 0.683, "1": 0.427, "2": 0.642, "3": 0.637, "4": 0.643, "5": 0.656, "6": 0.615, "7": 0.538, "8": 0.644, "9": 0.618, ",": 0.225, "₹": 0.7, ".": 0.225 };
/** The largest size, up to `max`, at which a price fits `width` on one line. */
const fitPrice = (price: string, width: number, max: number, em: number) => Math.min(max, Math.floor(width / [...price].reduce((sum, ch) => sum + (advance[ch] ?? 0.7) + em, 0)));

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const words = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];
const longDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
const fullDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

const Wordmark = ({ look, width, opacity = 1 }: { look: PdfLook; width: number; opacity?: number }) => (
  <Svg viewBox="0 0 1030 240" style={{ width: px(width), height: px((width * 240) / 1030) }}>
    <Path d={wordmark} fill={kits[look].c.ink} fillRule="evenodd" opacity={opacity} />
  </Svg>
);

/** One of the inner pages: the wordmark and the project's title above, the client and the page number below. */
function Sheet({ p, foot = true, children }: { p: Drawn; foot?: boolean; children: ReactNode }) {
  const { s } = kits[p.look];
  return (
    // the sign-off's wordmark reaches the page's edge, and react-pdf would add pages for it without end. A page that
    // doesn't wrap is only as tall as what is in it, so its body has the height of the sheet
    <Page size="A4" style={s.page} wrap={foot}>
      <View fixed style={{ position: "absolute", left: px(40), top: px(36) }}>
        <Wordmark look={p.look} width={68.7} />
      </View>
      <Text fixed style={[s.sm, s.sb, { position: "absolute", right: px(40), top: px(35), width: px(560), textAlign: "right", maxLines: 1, textOverflow: "ellipsis" }]}>
        {p.content.title}
      </Text>
      {foot ? children : <View style={{ height: px(1122.5 - 112 - 76) }}>{children}</View>}
      {foot && (
        <View fixed style={[s.row, { position: "absolute", left: px(40), right: px(40), top: px(1071), justifyContent: "space-between" }]}>
          <Text style={s.sm}>{p.clientName}</Text>
          <Text style={s.sm} render={({ pageNumber }) => String(pageNumber)} />
        </View>
      )}
    </Page>
  );
}

function Cover({ p }: { p: Drawn }) {
  const { c, s, cover } = kits[p.look];
  const longest = Math.max(...p.content.title.split(/\s+/).map((w) => w.length));
  const size = longest > 13 ? 28 : longest > 10 ? 34 : 40;
  return (
    <Page size="A4" style={{ ...s.page, padding: 0 }}>
      <View style={{ position: "absolute", left: px(40), top: px(40) }}>
        <Wordmark look={p.look} width={714} />
      </View>
      {/* react-pdf's Image takes no alt text */}
      {/* eslint-disable-next-line jsx-a11y/alt-text */}
      <Image src={cover} style={{ position: "absolute", left: px(290), top: px(226), width: px(464), height: px(857) }} />
      <Text style={[s.hd, { position: "absolute", left: px(40), top: px(226), width: px(230) }]}>{p.clientName}</Text>
      <View style={{ position: "absolute", left: px(40), bottom: px(36), width: px(230) }}>
        <Text style={{ ...type(size, 0.95, -0.045, 600), color: c.ink, marginLeft: px(-2) }}>{p.content.title}</Text>
        <Text style={{ ...type(17, 1.35, -0.01, 500), marginTop: px(16) }}>
          Proposal {p.number}
          {p.version > 1 ? `\nVersion ${p.version}` : ""}
        </Text>
        <View style={{ marginTop: px(32) }}>
          <Text style={[s.sm, s.w]}>For {p.contactName}</Text>
          <Text style={[s.sm, { color: c.ink2 }]}>From {p.from}</Text>
          <Text style={[s.sm, { color: c.ink2 }]}>{fullDay(p.sentIso)}</Text>
        </View>
      </View>
    </Page>
  );
}

function Scope({ p }: { p: Drawn }) {
  const { c, s } = kits[p.look];
  const phases = p.content.phases.filter((x) => x.lines.length > 0);
  return (
    <Sheet p={p}>
      <Text style={s.st}>What you get.</Text>
      <Text style={[s.ld, { marginTop: px(40), marginLeft: px(250) }]}>{p.content.intro.trim()}</Text>
      <View style={{ marginTop: px(24) }}>
        {phases.map((phase) =>
          phase.lines.map((line, i) => (
            <View key={line.id} wrap={false} style={[s.row, { marginTop: px(i === 0 ? 40 : 22) }]}>
              <Text style={[s.hd, s.left, { marginTop: px(-3) }]}>{i === 0 ? phase.name : ""}</Text>
              <View style={s.main}>
                <Text style={[s.tx, s.w]}>{line.title}</Text>
                {line.note.trim() !== "" && <Text style={[s.tx, { color: c.ink2, marginTop: px(3) }]}>{line.note.trim()}</Text>}
              </View>
              <Text style={[s.tx, line.pricePaise ? s.w : s.g, { width: px(120), textAlign: "right" }]}>{line.pricePaise ? formatRupees(line.pricePaise) : "Included"}</Text>
            </View>
          )),
        )}
      </View>
    </Sheet>
  );
}

const CAL = 390;
/** One row a week, Monday to Friday. The last phase is lit, and its last day is hot. */
function Calendar({ look, content, height }: { look: PdfLook; content: Content; height: number }) {
  const { c, s, lit: litFill, hot: hotStops } = kits[look];
  const { startIso, endIso } = span(content);
  if (!startIso || !endIso) return null;
  const monday = addDays(startIso, -((new Date(`${startIso}T00:00:00Z`).getUTCDay() + 6) % 7));
  const weeks = Math.floor(daysBetween(monday, endIso) / 7) + 1;
  const gap = weeks > 16 ? 3 : 6;
  const h = Math.min(96, (height - gap * (weeks - 1)) / weeks);
  const w = (CAL - gap * 4) / 5;
  const size = h >= 34 ? 15 : h >= 20 ? 12 : 9;
  const dated = content.phases.flatMap((x) => (x.startIso && x.endIso ? [{ ...x, startIso: x.startIso, endIso: x.endIso }] : []));
  const last = dated.at(-1);
  // the last working day: a phase that ends on a weekend ends on its Friday here
  const day = (new Date(`${endIso}T00:00:00Z`).getUTCDay() + 6) % 7;
  const hot = addDays(endIso, day > 4 ? 4 - day : 0);
  const top = (iso: string) => Math.floor(daysBetween(monday, iso) / 7) * (h + gap);

  // each phase's words sit beside the middle of its weeks, pushed down when the one above needs the room. When they
  // don't all fit the page beside it, they are a list under the calendar instead
  let free = 0;
  const labels = dated.map((phase) => {
    // about 36 characters fit a line, fewer once it wraps at words
    const note = phase.note.trim().length;
    const block = 24 * Math.ceil(phase.name.length / 24) + 23 + 23 * (note <= 36 ? Math.sign(note) : Math.ceil(note / 32));
    const y = Math.max(free, (top(phase.startIso) + top(phase.endIso) + h) / 2 - block / 2);
    free = y + block + 14;
    return { phase, y };
  });
  const beside = free - 14 <= height;

  return (
    <>
      <View wrap={false} style={{ height: px(weeks * (h + gap) - gap) }}>
        <Svg viewBox={`0 0 ${CAL} ${weeks * (h + gap)}`} style={{ position: "absolute", left: 0, top: 0, width: px(CAL), height: px(weeks * (h + gap)) }}>
          <Defs>
            <LinearGradient id="day" gradientUnits="userSpaceOnUse" x1={0} y1={top(hot)} x2={0} y2={top(hot) + h}>
              {hotStops.map((color, i) => (
                <Stop key={i} offset={i / (hotStops.length - 1)} stopColor={color} />
              ))}
            </LinearGradient>
          </Defs>
          {Array.from({ length: weeks * 5 }, (_, i) => {
            const iso = addDays(monday, Math.floor(i / 5) * 7 + (i % 5));
            const inLast = last && dated.length > 1 && iso >= last.startIso && iso <= last.endIso;
            const working = dated.some((x) => iso >= x.startIso && iso <= x.endIso);
            return <Rect key={iso} x={(i % 5) * (w + gap)} y={Math.floor(i / 5) * (h + gap)} width={w} height={h} rx={Math.min(6, h / 5)} fill={iso === hot ? "url(#day)" : inLast ? litFill : working ? c.raised : c.surface} />;
          })}
        </Svg>
        {Array.from({ length: weeks * 5 }, (_, i) => {
          const iso = addDays(monday, Math.floor(i / 5) * 7 + (i % 5));
          const lit = iso === hot || (last && dated.length > 1 && iso >= last.startIso && iso <= last.endIso);
          const working = dated.some((x) => iso >= x.startIso && iso <= x.endIso);
          const label = i % 5 === 0 || iso.endsWith("-01") ? shortDate(iso) : String(Number(iso.slice(8)));
          return (
            <Text key={iso} style={{ ...type(size, 1.2, -0.01, 600), position: "absolute", left: px((i % 5) * (w + gap) + (h >= 34 ? 11 : 7)), top: px(Math.floor(i / 5) * (h + gap) + (h >= 60 ? 10 : (h - size * 1.2) / 2)), color: lit ? c.paperInk : working ? c.ink2 : c.ink4 }}>
              {label}
            </Text>
          );
        })}
        {beside &&
          labels.map(({ phase, y }) => (
            <View key={phase.id} style={{ position: "absolute", left: px(418), top: px(y), width: px(296) }}>
              <Text style={s.hd}>{phase.name}</Text>
              <Text style={[s.tx, { marginTop: px(4) }]}>{rangeLabel(phase.startIso, phase.endIso)}</Text>
              {phase.note.trim() !== "" && <Text style={[s.tx, s.g]}>{phase.note.trim()}</Text>}
            </View>
          ))}
      </View>
      {!beside && (
        <View style={{ marginTop: px(24) }}>
          {dated.map((phase) => (
            <View key={phase.id} wrap={false} style={[s.row, { marginTop: px(22) }]}>
              <Text style={[s.hd, s.left, { marginTop: px(-2) }]}>{phase.name}</Text>
              <View style={s.main}>
                <Text style={[s.tx, s.w]}>{rangeLabel(phase.startIso, phase.endIso)}</Text>
                {phase.note.trim() !== "" && <Text style={[s.tx, { marginTop: px(3) }]}>{phase.note.trim()}</Text>}
              </View>
            </View>
          ))}
        </View>
      )}
    </>
  );
}

function Dates({ p }: { p: Drawn }) {
  const { s } = kits[p.look];
  const { startIso, endIso } = span(p.content);
  if (!startIso || !endIso) return null;
  const weeks = Math.max(1, Math.round((daysBetween(startIso, endIso) + 1) / 7));
  return (
    <Sheet p={p}>
      <Text style={s.st}>{`Done by\n${longDay(endIso)}.`}</Text>
      <Text style={[s.ld, { marginTop: px(36), marginLeft: px(250) }]}>
        {words[weeks] ?? weeks} {weeks === 1 ? "week" : "weeks"}, from {longDay(startIso)}.
      </Text>
      <View style={{ marginTop: px(40) }}>
        <Calendar look={p.look} content={p.content} height={680} />
      </View>
    </Sheet>
  );
}

function Needs({ p }: { p: Drawn }) {
  const { c, s } = kits[p.look];
  const { needs, needsNote, revisions, afterLaunch } = p.content;
  const left = notIncludedItems(p.content);
  const terms = [
    { label: "If something is late", text: needs.length > 0 ? needsNote.trim() : "" },
    { label: "Not included", text: left.length > 0 ? `${left.map((x) => (/[.!?]$/.test(x) ? x : `${x}.`)).join(" ")} If you want any of these from us, we price it first.` : "" },
    { label: "Revisions", text: revisions.trim() },
    { label: "After launch", text: afterLaunch.trim() },
    { label: "This offer", text: p.signed || p.closed ? "" : `Holds until ${longDay(p.untilIso)}, plus any days you wait on us for an answer.` },
  ].filter((t) => t.text);
  return (
    <Sheet p={p}>
      <Text style={s.st}>{needs.length > 0 ? "What we need\nfrom you." : "The terms."}</Text>
      <View style={{ marginTop: px(needs.length > 0 ? 60 : 24) }}>
        {needs.map((n, i) => (
          <View key={n.id} wrap={false} style={[s.row, { marginTop: px(i === 0 ? 0 : 30), alignItems: "baseline" }]}>
            <Text style={[s.hd, s.left]}>{n.dateIso && n.dateIso !== needs[i - 1]?.dateIso ? longDay(n.dateIso) : ""}</Text>
            <Text style={[s.tx, s.w, s.main]}>{n.label}</Text>
          </View>
        ))}
      </View>
      <View style={{ marginTop: px(needs.length > 0 ? 72 : 0) }}>
        {terms.map((t) => (
          <View key={t.label} wrap={false} style={[s.row, { marginTop: px(26) }]}>
            <Text style={[s.tx, s.sb, s.w, s.left]}>{t.label}</Text>
            <Text style={[s.tx, s.main]}>{t.text}</Text>
          </View>
        ))}
        {p.projects.length > 0 && (
          <View wrap={false} style={[s.row, { marginTop: px(26) }]}>
            <Text style={[s.tx, s.sb, s.w, s.left]}>Recent projects</Text>
            <Text style={[s.tx, s.main]}>
              {p.projects.map((x, i) => (
                <Text key={x.url}>
                  {i > 0 ? ", " : ""}
                  <Link src={x.url} style={{ color: c.ink, textDecoration: "none" }}>
                    {x.name}
                  </Link>
                </Text>
              ))}
            </Text>
          </View>
        )}
      </View>
    </Sheet>
  );
}

/** The bars of the price page: a hundred stripes shared out as the payments are, the first in heat. */
function PaymentBand({ look, shares }: { look: PdfLook; shares: number[] }) {
  const { c, first: stripes } = kits[look];
  const step = 8.36;
  const count = Math.floor(794 / step) + 1;
  const first = ((shares[0] ?? 0) / 100) * 794;
  return (
    <Svg viewBox="0 0 794 176" style={{ width: px(794), height: px(176) }}>
      {Array.from({ length: count }, (_, i) => {
        const x = i * step;
        const at = Math.min(1, x / Math.max(1, first)) * (stripes.length - 1);
        return <Rect key={i} x={x} y={0} width={4} height={176} fill={x < first - 2 ? mix(stripes[Math.floor(at)] ?? c.ink, stripes[Math.ceil(at)] ?? c.ink, at % 1) : c.ink4} />;
      })}
    </Svg>
  );
}
function mix(a: string, b: string, t: number): string {
  const part = (hex: string, i: number) => Number.parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(part(a, i) + (part(b, i) - part(a, i)) * t).toString(16).padStart(2, "0")).join("")}`;
}

function Price({ p }: { p: Drawn }) {
  const { c, s } = kits[p.look];
  const { content, signed } = p;
  const monthlyOnly = signed?.plan === "monthly" ? content.monthly : null;
  const price = formatRupees(monthlyOnly ? monthlyOnly.pricePaise : total(content));
  const size = fitPrice(price, 716, 196, -0.06);
  const amounts = paymentAmounts(content);
  const starts = content.payments.map((_, i) => content.payments.slice(0, i).reduce((sum, x) => sum + x.share, 0) * 7.94);
  // the figures stand under their own bars while each has the room, and are a list when one doesn't
  const under = content.payments.length <= 3 && content.payments.every((x) => x.share >= 26);
  const phases = content.phases.filter((x) => phaseTotal(x) > 0);
  const when = (i: number) => (i === 0 ? "when you accept" : content.payments[i]?.aboutIso ? `about ${longDay(content.payments[i].aboutIso)}` : "");
  return (
    <Sheet p={p}>
      <Text style={{ ...type(size, 1, -0.06, 600), color: c.ink, marginLeft: px(size * -0.06), marginTop: px(-28) }}>{price}</Text>
      <Text style={[s.ld, { marginTop: px(32), marginLeft: px(278) }]}>
        {monthlyOnly ? `A month, for ${count(monthlyOnly.days, "day")} of our time.\nFor at least ${count(monthlyOnly.months, "month")}. ${gstShort}` : `One price for everything in this proposal.\n${gstShort}`}
      </Text>
      {!monthlyOnly && (
        <View style={{ marginTop: px(48), marginHorizontal: px(-40) }}>
          <PaymentBand look={p.look} shares={content.payments.map((x) => x.share)} />
        </View>
      )}
      {!monthlyOnly &&
        (under ? (
          <View style={{ marginTop: px(26), height: px(96) }}>
            {content.payments.map((x, i) => (
              <View key={x.id} style={{ position: "absolute", left: px(i === 0 ? 0 : (starts[i] ?? 0) - 40), top: 0 }}>
                <Text style={{ ...s.fg, ...type(content.payments.length > 2 ? 34 : 40, 1, -0.045, 600) }}>{formatRupees(amounts[i] ?? 0)}</Text>
                <Text style={[s.tx, { marginTop: px(12) }]}>{paymentLabel(x)}</Text>
                <Text style={[s.tx, s.g]}>{when(i)}</Text>
              </View>
            ))}
          </View>
        ) : (
          <View style={{ marginTop: px(26) }}>
            {content.payments.map((x, i) => (
              <View key={x.id} wrap={false} style={[s.row, { marginBottom: px(12) }]}>
                <Text style={[s.tx, { width: px(278) }]}>{paymentLabel(x)}</Text>
                <Text style={[s.tx, s.g, s.main]}>{when(i)}</Text>
                <Text style={[s.tx, s.w]}>{formatRupees(amounts[i] ?? 0)}</Text>
              </View>
            ))}
          </View>
        ))}
      {!monthlyOnly && (
        <View wrap={false} style={[s.row, { marginTop: px(48) }]}>
          <Text style={[s.tx, s.sb, s.g, { width: px(278) }]}>Where it goes</Text>
          <View style={s.main}>
            {phases.map((x, i) => (
              <View key={x.id} style={[s.row, { marginTop: px(i === 0 ? 0 : 14), justifyContent: "space-between" }]}>
                <Text style={[s.tx, s.main, { paddingRight: px(20) }]}>{x.name}</Text>
                <Text style={[s.tx, s.w]}>{formatRupees(phaseTotal(x))}</Text>
              </View>
            ))}
          </View>
        </View>
      )}
      {!signed && content.monthly && (
        <View wrap={false} style={[s.row, { marginTop: px(44) }]}>
          <Text style={[s.tx, s.sb, s.g, { width: px(278), marginTop: px(13) }]}>Or by the month</Text>
          <View style={s.main}>
            <Text style={s.fg}>{formatRupees(content.monthly.pricePaise)}</Text>
            <Text style={[s.tx, { marginTop: px(12) }]}>
              {count(content.monthly.days, "day")} of our time a month, for at least {count(content.monthly.months, "month")}. You pick one when you sign.
            </Text>
          </View>
        </View>
      )}
      <View wrap={false} style={[s.row, { marginTop: px(36) }]}>
        <Text style={[s.tx, s.sb, s.g, { width: px(278) }]}>How to pay</Text>
        <Text style={[s.tx, s.main]}>UPI or NEFT. If you deduct TDS, pay the rest and send us your TDS certificate.</Text>
      </View>
    </Sheet>
  );
}

function SignOff({ p }: { p: Drawn }) {
  const { c, s } = kits[p.look];
  const { content, signed } = p;
  const { startIso } = span(content);
  const first = paymentAmounts(content)[0] ?? 0;
  const address = p.url.replace(/^https?:\/\/(www\.)?/, "");
  const starts = startIso && (!signed || signed.dayIso <= startIso) ? `We start\non ${longDay(startIso)}.` : null;
  return (
    <Sheet p={p} foot={false}>
      <Text style={s.st}>{signed ? (starts ? `Signed. ${starts}` : "Signed.") : (p.closed ?? (starts ? `Sign online. ${starts}` : "Sign online."))}</Text>
      {signed ? (
        <View style={[s.row, { marginTop: px(70), justifyContent: "space-between" }]}>
          <View style={{ width: px(340) }}>
            <Svg viewBox="0 0 358 148" style={{ width: px(340), height: px(140.6) }}>
              <Path d={signed.signature} stroke={c.ink} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </Svg>
            <View style={{ height: px(1.5), backgroundColor: c.ink3, marginTop: px(12), marginBottom: px(14) }} />
            <Text style={s.hd}>{signed.signerName}</Text>
            <Text style={[s.tx, s.g, { marginTop: px(4) }]}>{signed.company}</Text>
          </View>
          <View style={{ width: px(340) }}>
            <Text style={{ ...s.fg, ...type(56, 1, -0.045, 600) }}>{formatRupees(signed.pricePaise)}</Text>
            <Text style={[s.tx, { marginTop: px(14) }]}>{signed.plan === "monthly" ? "Every month" : `One price, ${formatRupees(first)} of it first`}</Text>
            <View style={{ marginTop: px(43) }}>
              <Text style={s.tx}>Signed on {fullDay(signed.dayIso)}</Text>
              {signed.poNumber && <Text style={s.tx}>PO number {signed.poNumber}</Text>}
              <Text style={[s.tx, s.g]}>
                {p.number}, version {p.version}
              </Text>
            </View>
          </View>
        </View>
      ) : (
        <>
          <View style={[s.row, { marginTop: px(70), justifyContent: "space-between" }]}>
            <View style={{ width: px(340) }}>
              <Text style={{ ...s.fg, ...type(56, 1, -0.045, 600) }}>{formatRupees(total(content))}</Text>
              <Text style={[s.tx, { marginTop: px(14) }]}>One price{p.closed ? "" : `. ${formatRupees(first)} when you sign`}.</Text>
            </View>
            <View style={{ width: px(340) }}>
              {content.monthly && (
                <>
                  <Text style={{ ...s.fg, ...type(56, 1, -0.045, 600) }}>{formatRupees(content.monthly.pricePaise)}</Text>
                  <Text style={[s.tx, { marginTop: px(14) }]}>Or every month, for at least {count(content.monthly.months, "month")}.</Text>
                </>
              )}
            </View>
          </View>
          <Link src={p.url} style={{ ...s.hd, ...type(Math.min(22, 714 / (address.length * 0.52)), 1.1, -0.025, 600), marginTop: px(110), textDecoration: "none" }}>
            {address}
          </Link>
          <Text style={[s.tx, { marginTop: px(12), width: px(560) }]}>
            {p.closed ? (
              `Sent on ${fullDay(p.sentIso)}. ${p.contactName} can sign in here to see where the proposal is now.`
            ) : (
              <>
                {p.contactName} signs in with the email address this was sent to, reads it through and signs on the screen. It holds until <Text style={s.w}>{longDay(p.untilIso)}</Text>.
              </>
            )}
          </Text>
        </>
      )}
      <View style={[s.row, { position: "absolute", left: 0, right: 0, top: px(908 - 112), justifyContent: "space-between" }]}>
        <Text style={[s.md, s.g]}>{p.clientName}</Text>
        <Text style={[s.md, s.g]} render={({ pageNumber }) => String(pageNumber)} />
      </View>
      <View style={{ position: "absolute", left: 0, top: px(957 - 112) }}>
        <Wordmark look={p.look} width={714} opacity={0.77} />
      </View>
    </Sheet>
  );
}

/** The whole proposal, in the noir style or black on white for a printer: the cover, what they get, the dates, what we need and the terms, the price, and signing it. */
export function ProposalDocument(facts: ProposalPdf, look: PdfLook = "colour") {
  const p: Drawn = { ...facts, look };
  return (
    <Document title={`${p.number}, ${p.content.title}`} author="Blank" subject={`Proposal for ${p.clientName}`} language="en-IN">
      <Cover p={p} />
      <Scope p={p} />
      <Dates p={p} />
      <Needs p={p} />
      <Price p={p} />
      <SignOff p={p} />
    </Document>
  );
}
