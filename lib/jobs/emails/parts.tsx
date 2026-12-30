// What every email is made of (the Mail* family on Doop, page "Emails, dark (ID cards)"): black paper with the white
// wordmark, one large statement, a short lead, then a body built from the parts below, and the sender's own crew card as the
// signature. Dark is what we send. A mail app that says the reader's device is light (Apple Mail, iOS Mail, Outlook on a Mac)
// gets the light version from the one <style> block, `light`; Gmail ignores that and keeps the dark one. Every colour is
// inline for the apps that strip <style>, and the light rules override those by class with !important. The card at the top
// of an email about client work (`Card`) stays black in both, like a badge on a desk.
import { Fragment, type CSSProperties, type ReactNode } from "react";
import { Body, Button, Head, Heading, Html, Img, Link, Preview } from "react-email";

export const font = '"Geist", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Helvetica, Arial, sans-serif';

/** The dark colours, which are the inline ones. The light ones live only in `light`. */
export const ink = "#ffffff";
export const muted = "#8f8f8f";
const paper = "#000000";
const tile = "#141414";
const card = "#161616";
const cardMuted = "#8a8a8a";

const light = `
:root { color-scheme: dark light; supported-color-schemes: dark light; }
@media (prefers-color-scheme: light) {
  .m-paper { background: #ffffff !important; background-color: #ffffff !important; }
  .m-ink { color: #000000 !important; }
  .m-muted { color: #6b6b6b !important; }
  .m-tile { background: #f3f3f3 !important; background-color: #f3f3f3 !important; }
  .m-btn { background: #000000 !important; background-color: #000000 !important; color: #ffffff !important; }
  .m-card { background: #0e0e0e !important; background-color: #0e0e0e !important; }
  .m-on-dark { display: none !important; }
  .m-on-light { display: block !important; max-height: none !important; overflow: visible !important; }
}
@media (max-width: 480px) {
  .m-page { padding: 32px 20px 40px !important; }
  .m-statement { font-size: 34px !important; line-height: 37px !important; margin-top: 48px !important; }
  .m-art { display: none !important; }
  .m-card-name { font-size: 28px !important; line-height: 31px !important; }
}`;

/** Hidden until the light rules show it; desktop Outlook, which reads neither, is told to skip it. */
const hiddenUntilLight = { display: "none", border: 0, maxHeight: 0, overflow: "hidden", msoHide: "all" } as CSSProperties;

/** Two pictures of one thing, the first for dark paper and the second for light; only one shows. */
function Pair({ dark, light: onLight, width, height, alt }: { dark: string; light: string; width: number; height: number; alt: string }) {
  return (
    <>
      <Img className="m-on-dark" src={dark} width={width} height={height} alt={alt} style={{ display: "block", border: 0 }} />
      <Img className="m-on-light" src={onLight} width={width} height={height} alt={alt} style={hiddenUntilLight} />
    </>
  );
}

/** Line breaks as <br>: Outlook ignores white-space, and the plain-text version is made from this HTML. */
export const Lines = ({ children }: { children: string }) =>
  children.split("\n").map((line, i) => (
    <Fragment key={i}>
      {i > 0 && <br />}
      {line}
    </Fragment>
  ));

const para = { margin: 0, fontSize: 16, lineHeight: "24px" } as const;

/** Paragraphs as they were typed: a blank line starts a new one, a single break stays a break. */
export function Typed({ body, first = 16 }: { body: string; first?: number }) {
  return body
    .split(/\n{2,}/)
    .filter((p) => p.trim())
    .map((p, i) => (
      <p key={i} style={{ ...para, marginTop: i === 0 ? first : 12 }}>
        <Lines>{p}</Lines>
      </p>
    ));
}

/** One sentence in the body, at body size. */
export const Say = ({ children, gap = 16 }: { children: ReactNode; gap?: number }) => <p style={{ ...para, marginTop: gap }}>{children}</p>;

/** Small grey print under something: what a button does, a tax line, who an email went to. */
export const Small = ({ children, gap = 8 }: { children: ReactNode; gap?: number }) => (
  <p className="m-muted" style={{ margin: `${gap}px 0 0`, fontSize: 14, lineHeight: "20px", color: muted }}>
    {children}
  </p>
);

export type Signed = { card: string; name: string; role: string; note: string };

/**
 * The page of every email: the wordmark with what it is about on the right, the statement that is its point, a short lead,
 * the body, the signature and a small foot. A reply has no statement: it opens with its own words. `base` is the site, for pictures. With no `signature` there is none (a crew
 * member's own sign-in shows their card in the body instead).
 */
export function Letter({ base, preview, about, statement, lead, foot, signature, children }: { base: string; preview: string; about: string; statement?: string; lead?: string; foot?: ReactNode; signature: Signed | null; children?: ReactNode }) {
  return (
    <Html lang="en">
      <Head>
        <meta name="color-scheme" content="dark light" />
        <meta name="supported-color-schemes" content="dark light" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font -- an email's head, not a Next page */}
        <link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&display=swap" rel="stylesheet" />
        <style>{light}</style>
      </Head>
      <Preview>{preview}</Preview>
      <Body className="m-paper m-ink" style={{ margin: 0, backgroundColor: paper, color: ink, fontFamily: font, WebkitFontSmoothing: "antialiased" }}>
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} className="m-paper" style={{ width: "100%", borderCollapse: "collapse", backgroundColor: paper }}>
          <tbody>
            <tr>
              <td align="center" style={{ padding: 0 }}>
                <table role="presentation" cellPadding={0} cellSpacing={0} style={{ width: "100%", maxWidth: 600, borderCollapse: "collapse" }}>
                  <tbody>
                    <tr>
                      <td className="m-page m-ink" align="left" style={{ padding: "44px 40px 48px", color: ink, fontFamily: font, textAlign: "left" }}>
                        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ width: "100%", borderCollapse: "collapse" }}>
                          <tbody>
                            <tr>
                              <td style={{ verticalAlign: "middle", padding: 0 }}>
                                <Pair dark={`${base}/email/wordmark-white.png`} light={`${base}/email/wordmark.png`} width={72} height={17} alt="Blank" />
                              </td>
                              <td className="m-muted" align="right" style={{ verticalAlign: "middle", padding: 0, textAlign: "right", fontSize: 13, lineHeight: "18px", color: muted }}>
                                {about}
                              </td>
                            </tr>
                          </tbody>
                        </table>
                        {statement ? (
                          <Heading as="h1" className="m-statement" style={{ margin: "72px 0 0", fontSize: 44, lineHeight: "46px", fontWeight: 600, letterSpacing: "-0.045em" }}>
                            <Lines>{statement}</Lines>
                          </Heading>
                        ) : (
                          <div style={{ height: 40 }} />
                        )}
                        {lead && (
                          <p style={{ margin: "20px 0 0", fontSize: 17, lineHeight: "25px", letterSpacing: "-0.01em" }}>
                            <Lines>{lead}</Lines>
                          </p>
                        )}
                        {children}
                        {signature && (
                          <div style={{ marginTop: 56 }}>
                            <Signature {...signature} />
                          </div>
                        )}
                        {foot && (
                          <p className="m-muted" style={{ margin: "40px 0 0", fontSize: 12, lineHeight: "18px", color: muted }}>
                            {foot}
                          </p>
                        )}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </td>
            </tr>
          </tbody>
        </table>
      </Body>
    </Html>
  );
}

/** The address of a card's art: the first `done` of it grey, the next `lit` in colour, the rest nearly black (app/email/art). */
export const artOf = (base: string, done: number, lit: number) => {
  const d = Math.max(0, Math.min(100, Math.round(done * 100)));
  return `${base}/email/art/${d}-${Math.max(0, Math.min(100 - d, Math.round(lit * 100)))}.png`;
};

/**
 * The card at the top of an email about client work, built like the crew badge: an ID card's proportions (520 by 328), both
 * logos (the wordmark, the project's icon), what it is about printed large like a name, one line under it, and up to three
 * fields the way an ID prints Valid until. `art` is the right-hand panel (`artOf`), hidden on a phone.
 */
export function Card({ base, name, sub, fields, icon, art }: { base: string; name: string; sub: string; fields: readonly (readonly [string, string])[]; icon: string | null; art: string }) {
  const cell = { verticalAlign: "top", padding: "0 12px 0 0" } as const;
  return (
    <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} className="m-card" bgcolor={card} style={{ width: "100%", maxWidth: 520, marginTop: 36, borderCollapse: "separate", borderSpacing: 0, backgroundColor: card, borderRadius: 20, overflow: "hidden", color: "#ffffff", fontFamily: font }}>
      <tbody>
        <tr>
          <td height={328} style={{ height: 328, verticalAlign: "top", padding: 0 }}>
            <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ width: "100%", height: 328, borderCollapse: "collapse" }}>
              <tbody>
                <tr>
                  <td style={{ verticalAlign: "top", padding: "26px 0 0 28px", height: 40 }}>
                    <Img src={`${base}/email/wordmark-white.png`} width={58} height={14} alt="Blank" style={{ display: "block", border: 0, marginTop: 4 }} />
                  </td>
                  <td align="right" style={{ verticalAlign: "top", padding: "26px 24px 0 0", textAlign: "right" }}>
                    {icon && <Img src={icon} width={28} height={28} alt="" style={{ display: "inline-block", border: 0, borderRadius: 7 }} />}
                  </td>
                </tr>
                <tr>
                  <td colSpan={2} style={{ verticalAlign: "bottom", padding: "0 24px 24px 28px" }}>
                    <p className="m-card-name" style={{ margin: 0, fontSize: 34, lineHeight: "36px", fontWeight: 600, letterSpacing: "-0.045em", color: "#ffffff" }}>
                      <Lines>{name}</Lines>
                    </p>
                    <p style={{ margin: "6px 0 0", fontSize: 13, lineHeight: "18px", color: cardMuted }}>{sub}</p>
                    {fields.length > 0 && (
                      <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ width: "100%", marginTop: 22, borderCollapse: "collapse" }}>
                        <tbody>
                          <tr>
                            {fields.slice(0, 3).map(([label, value]) => (
                              <td key={label} style={cell}>
                                <p style={{ margin: 0, fontSize: 11, lineHeight: "14px", color: cardMuted }}>{label}</p>
                                <p style={{ margin: "3px 0 0", fontSize: 13, lineHeight: "18px", fontWeight: 500, color: "#ffffff", whiteSpace: "nowrap" }}>{value}</p>
                              </td>
                            ))}
                          </tr>
                        </tbody>
                      </table>
                    )}
                  </td>
                </tr>
              </tbody>
            </table>
          </td>
          <td className="m-art" width={184} style={{ width: 184, padding: 0, verticalAlign: "top" }}>
            <Img src={art} width={184} height={328} alt="" style={{ display: "block", border: 0, borderRadius: "0 20px 20px 0" }} />
          </td>
        </tr>
      </tbody>
    </table>
  );
}

/** One label-left, value-right line. `fact`: grey label; `item`: both in ink; `total`: both semibold and set apart. */
export function Fact({ label, value, tone = "fact" }: { label: string; value: string; tone?: "item" | "fact" | "total" }) {
  const size = tone === "total" ? { fontSize: 17, lineHeight: "24px", fontWeight: 600, letterSpacing: "-0.01em" } : { fontSize: 15, lineHeight: "22px", fontWeight: 400 };
  const pad = tone === "total" ? "16px" : "4px";
  return (
    <tr>
      <td className={tone === "fact" ? "m-muted" : undefined} style={{ ...size, padding: `${pad} 24px 4px 0`, verticalAlign: "top", color: tone === "fact" ? muted : undefined }}>
        {label}
      </td>
      <td align="right" style={{ ...size, padding: `${pad} 0 4px`, verticalAlign: "top", textAlign: "right", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
        {value}
      </td>
    </tr>
  );
}

/** Facts together, under a heading or not; groups are set apart by space, never a rule. */
export function Facts({ heading, gap = 36, children }: { heading?: string; gap?: number; children: ReactNode }) {
  return (
    <div style={{ marginTop: gap }}>
      {heading && <p style={{ margin: "0 0 6px", fontSize: 15, lineHeight: "22px", fontWeight: 600, letterSpacing: "-0.01em" }}>{heading}</p>}
      <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ width: "100%", borderCollapse: "collapse", fontFamily: font }}>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

/** One entry in a list: an update, a thing waiting on them, a request in the crew digest. */
export function Item({ title, meta, body, gap = 32 }: { title: string; meta: string; body: string; gap?: number }) {
  return (
    <div style={{ marginTop: gap }}>
      <p style={{ margin: 0, fontSize: 17, lineHeight: "24px", fontWeight: 600, letterSpacing: "-0.015em" }}>{title}</p>
      {meta && (
        <p className="m-muted" style={{ margin: "2px 0 0", fontSize: 14, lineHeight: "20px", color: muted }}>
          {meta}
        </p>
      )}
      <p style={{ margin: "8px 0 0", fontSize: 16, lineHeight: "24px" }}>
        <Lines>{body}</Lines>
      </p>
    </div>
  );
}

/** What the other person wrote, grey and smaller, with a line that says it is a quote and no rule beside it. */
export function Quote({ meta, body, gap = 36 }: { meta: string; body: string; gap?: number }) {
  return (
    <div style={{ marginTop: gap }}>
      <p className="m-muted" style={{ margin: 0, fontSize: 13, lineHeight: "18px", color: muted }}>
        {meta}
      </p>
      <p className="m-muted" style={{ margin: "6px 0 0", fontSize: 14, lineHeight: "21px", color: muted }}>
        <Lines>{body}</Lines>
      </p>
    </div>
  );
}

/** The one button in an email, and what it does under it. White on dark paper, black on light. */
export function Action({ label, url, note }: { label: string; url: string; note?: string }) {
  return (
    <>
      <div style={{ marginTop: 32 }}>
        <Button href={url} className="m-btn" style={{ backgroundColor: ink, color: paper, fontFamily: font, fontSize: 14, lineHeight: "16px", fontWeight: 500, padding: "11px 18px", borderRadius: 6 }}>
          {label}
        </Button>
      </div>
      {note && <Small gap={14}>{note}</Small>}
    </>
  );
}

/** A file attached to the email, by name and size, the way a mail app lists it. */
export function Attached({ base, name, bytes }: { base: string; name: string; bytes: number }) {
  return (
    <table role="presentation" cellPadding={0} cellSpacing={0} className="m-tile" bgcolor={tile} style={{ marginTop: 16, backgroundColor: tile, borderRadius: 8, borderCollapse: "separate", fontFamily: font }}>
      <tbody>
        <tr>
          <td style={{ padding: "12px 0 12px 12px" }}>
            <Img src={`${base}/email/file.png`} width={16} height={16} alt="" />
          </td>
          <td style={{ padding: "10px 0 10px 10px", fontSize: 14, lineHeight: "20px", fontWeight: 500 }}>{name}</td>
          <td className="m-muted" style={{ padding: "10px 14px 10px 10px", fontSize: 13, lineHeight: "20px", color: muted }}>
            {Math.max(1, Math.round(bytes / 1024))} KB
          </td>
        </tr>
      </tbody>
    </table>
  );
}

/**
 * One answer as one tap. The whole tile is the link: the project's icon (an 80px PNG with its corners rounded already,
 * shown at 40), its name, one fact, and what the tap does. The words are inside the link too, since desktop Outlook only
 * follows a link from its text. `iconLight` is the picture on light paper, for the empty tile.
 */
export function Choice({ href, icon, iconLight, title, meta, action, gap }: { href: string; icon: string; iconLight?: string; title: string; meta: string; action: string; gap: number }) {
  return (
    <Link href={href} className="m-tile m-ink" style={{ display: "block", marginTop: gap, textDecoration: "none", color: ink, backgroundColor: tile, borderRadius: 10 }}>
      <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} className="m-tile" bgcolor={tile} style={{ width: "100%", borderCollapse: "separate", backgroundColor: tile, borderRadius: 10, fontFamily: font }}>
        <tbody>
          <tr>
            <td width={40} style={{ width: 40, padding: "18px 0 18px 20px", verticalAlign: "middle" }}>
              {iconLight ? <Pair dark={icon} light={iconLight} width={40} height={40} alt="" /> : <Img src={icon} width={40} height={40} alt="" style={{ display: "block", border: 0, borderRadius: 9 }} />}
            </td>
            <td style={{ padding: "18px 0 18px 16px", verticalAlign: "middle" }}>
              <p className="m-ink" style={{ margin: 0, fontSize: 19, lineHeight: "24px", fontWeight: 600, letterSpacing: "-0.025em", color: ink }}>
                {title}
              </p>
              <p className="m-muted" style={{ margin: "3px 0 0", fontSize: 14, lineHeight: "20px", color: muted }}>
                {meta}
              </p>
            </td>
            <td align="right" className="m-ink" style={{ padding: "18px 22px 18px 16px", verticalAlign: "middle", textAlign: "right", whiteSpace: "nowrap", fontSize: 14, lineHeight: "20px", fontWeight: 500, color: ink }}>
              {action}
            </td>
          </tr>
        </tbody>
      </table>
    </Link>
  );
}

/** One person on a project: crew show their card small, the client's people their initials, since only the team carries an ID. */
export function Person({ card: face, initials, name, meta }: { card: string | null; initials: string; name: string; meta: string }) {
  return (
    <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ width: "100%", borderCollapse: "collapse", fontFamily: font }}>
      <tbody>
        <tr>
          <td width={40} style={{ width: 40, padding: "6px 0", verticalAlign: "middle" }}>
            {face ? (
              <Img src={face} width={36} height={51} alt="" style={{ display: "block", border: 0, borderRadius: 3 }} />
            ) : (
              <table role="presentation" cellPadding={0} cellSpacing={0} className="m-tile" bgcolor={tile} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: tile, borderCollapse: "separate" }}>
                <tbody>
                  <tr>
                    <td align="center" style={{ fontSize: 13, lineHeight: "36px", fontWeight: 600, textAlign: "center" }}>
                      {initials}
                    </td>
                  </tr>
                </tbody>
              </table>
            )}
          </td>
          <td style={{ padding: "6px 0 6px 14px", verticalAlign: "middle" }}>
            <p style={{ margin: 0, fontSize: 15, lineHeight: "20px", fontWeight: 600, letterSpacing: "-0.01em" }}>{name}</p>
            <p className="m-muted" style={{ margin: "1px 0 0", fontSize: 14, lineHeight: "20px", color: muted }}>
              {meta}
            </p>
          </td>
        </tr>
      </tbody>
    </table>
  );
}

/** The foot of an email, signed the way a person signs a letter: their crew card (72 by 102), name, role, and where a reply goes. */
export function Signature({ card: face, name, role, note }: Signed) {
  return (
    <table role="presentation" cellPadding={0} cellSpacing={0} style={{ borderCollapse: "collapse", fontFamily: font }}>
      <tbody>
        <tr>
          <td style={{ verticalAlign: "bottom", padding: 0 }}>
            <Img src={face} width={72} height={102} alt="" style={{ display: "block", border: 0, borderRadius: 5 }} />
          </td>
          <td style={{ verticalAlign: "bottom", padding: "0 0 2px 16px" }}>
            <p style={{ margin: 0, fontSize: 15, lineHeight: "20px", fontWeight: 600, letterSpacing: "-0.01em" }}>{name}</p>
            <p className="m-muted" style={{ margin: 0, fontSize: 14, lineHeight: "20px", color: muted }}>
              {role}
            </p>
            <p className="m-muted" style={{ margin: "12px 0 0", fontSize: 14, lineHeight: "20px", color: muted }}>
              {note}
            </p>
          </td>
        </tr>
      </tbody>
    </table>
  );
}
