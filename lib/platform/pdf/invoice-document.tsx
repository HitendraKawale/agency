// An invoice or a credit note as a PDF, laid out like the Doop frames "Invoice PDF" and "D3 Credit note": A4, black on
// white, Geist Mono. It draws `sheetOf`'s text, as the page in /admin does (components/platform/invoice/sheet.tsx), so
// what the crew checked is what the client gets.
import { Document, Font, Page, Path, StyleSheet, Svg, Text, View, renderToBuffer } from "@react-pdf/renderer";
import path from "node:path";
import { sheetOf, type SheetFacts, type SheetLine } from "@/lib/invoices/sheet";
import { fontDir, px } from "./geist";
import { wordmark } from "./noir";

Font.register({
  family: "Geist Mono",
  fonts: [
    { src: path.join(fontDir, "GeistMono-Regular.ttf"), fontWeight: 400 },
    { src: path.join(fontDir, "GeistMono-Medium.ttf"), fontWeight: 500 },
  ],
});

/** The frame's --color-paper-ink, and its footer's 62% of it on white. */
const ink = "#171616";
const quiet = "#6f6e6e";
/** Text sits this much higher in its line here than in a browser, so each block starts lower by as much. */
const drop = 2.5;

const s = StyleSheet.create({
  page: { backgroundColor: "#ffffff", color: ink, fontFamily: "Geist Mono", fontSize: px(12), lineHeight: 1.8, paddingTop: px(27), paddingHorizontal: px(27), paddingBottom: px(27 - drop) },
  mark: { width: px(120), height: px(28), marginTop: px(6) },
  strong: { fontWeight: 500 },
  between: { flexDirection: "row", justifyContent: "space-between" },
  cols: { flexDirection: "row", gap: px(27) },
  col: { flex: 1 },
  heading: { fontWeight: 500, marginBottom: px(13) },
  row: { flexDirection: "row" },
  what: { flex: 1, paddingRight: px(16) },
  qty: { width: px(104), textAlign: "right" },
  amt: { width: px(148), textAlign: "right" },
  rule: { borderBottomWidth: px(1), borderBottomColor: ink },
  total: { fontSize: px(28), letterSpacing: px(28) * -0.02, lineHeight: 1 },
  foot: { marginTop: px(44), fontSize: px(11), lineHeight: 1.4, color: quiet },
});

const Line = ({ line }: { line: SheetLine }) => <Text style={[line.strong ? s.strong : {}, line.underline ? { textDecoration: "underline" } : {}]}>{line.text}</Text>;

export function InvoiceDocument({ facts, issuedAt }: { facts: SheetFacts; issuedAt: Date }) {
  const sheet = sheetOf(facts);
  return (
    // the dates in the file are the issue's, so drawing it again gives the same bytes
    <Document title={`${facts.number ?? "Draft"}, ${facts.to.name}`} author={facts.from.tradingAs || facts.from.legalName} creationDate={issuedAt} modificationDate={issuedAt}>
      <Page size="A4" style={s.page}>
        <Svg viewBox="0 0 1030 240" style={s.mark}>
          <Path d={wordmark} fill={ink} fillRule="evenodd" />
        </Svg>
        <View style={{ marginTop: px((sheet.title ? 106 : 128) + drop) }}>
          {sheet.title && <Text style={[s.strong, { marginBottom: px(4) }]}>{sheet.title}</Text>}
          <View style={s.between}>
            {sheet.meta.map((m) => (
              <Text key={m}>{m}</Text>
            ))}
          </View>
        </View>
        <View style={[s.cols, { marginTop: px(sheet.title ? 44 : 52) }]}>
          {(["from", "to"] as const).map((side) => (
            <View key={side} style={s.col}>
              <Text style={s.heading}>{side === "from" ? "From" : "To"}</Text>
              {sheet[side].map((line, i) => (
                <Line key={i} line={line} />
              ))}
            </View>
          ))}
        </View>
        <View style={{ marginTop: px(56) }}>
          <View style={[s.row, s.strong, s.rule, { paddingBottom: px(5 - drop) }]}>
            <Text style={s.what}>Description</Text>
            <Text style={s.qty}>Quantity</Text>
            <Text style={s.amt}>Price</Text>
            <Text style={s.amt}>Total</Text>
          </View>
          {sheet.rows.map((r, i) => (
            <View key={i} style={[s.row, { marginTop: px(i === 0 ? 14 + drop : 6) }]} wrap={false}>
              <Text style={s.what}>{r.what}</Text>
              <Text style={s.qty}>1</Text>
              <Text style={s.amt}>{r.price}</Text>
              <Text style={s.amt}>{r.price}</Text>
            </View>
          ))}
        </View>
        {/* the room over the sums closes up when there are several lines, so a long invoice still fits its page */}
        <View style={{ marginTop: px(Math.max(36, (sheet.title ? 72 : 100) - 24 * (sheet.rows.length - 1))), marginLeft: "auto", width: px(323) }} wrap={false}>
          <View style={[s.rule, { paddingBottom: px(10 - drop) }]}>
            {sheet.sums.map((x) => (
              <View key={x.label} style={s.between}>
                <Text>{x.label}</Text>
                <Text>{x.amount}</Text>
              </View>
            ))}
          </View>
          {/* the label stands on the amount's baseline, which react-pdf can't align by itself */}
          <View style={[s.between, { marginTop: px(8.5) }]}>
            <Text style={{ marginTop: px(15.5) }}>{sheet.total.label}</Text>
            <Text style={s.total}>{sheet.total.amount}</Text>
          </View>
        </View>
        <View style={{ marginTop: "auto", paddingTop: px(36) }} wrap={false}>
          <View style={s.cols}>
            <View style={s.col}>
              <Text style={s.heading}>{sheet.left.heading}</Text>
              {sheet.left.lines.map((line) => (
                <Text key={line}>{line}</Text>
              ))}
              {sheet.left.after && <Text style={{ marginTop: px(13) }}>{sheet.left.after}</Text>}
            </View>
            <View style={s.col}>
              {sheet.note.length > 0 && <Text style={s.heading}>Note</Text>}
              {sheet.note.map((p, i) => (
                <Text key={i} style={i > 0 ? { marginTop: px(13) } : {}}>
                  {p}
                </Text>
              ))}
            </View>
          </View>
          <Text style={s.foot}>{sheet.foot}</Text>
        </View>
      </Page>
    </Document>
  );
}

/** The PDF's bytes. An issued document's are drawn once and stored (lib/invoices/write.ts); a draft's each time. */
export const drawInvoice = (facts: SheetFacts, issuedAt: Date): Promise<Buffer> =>
  // renderToBuffer wants the <Document> element itself, so the component (which has no hooks) is called directly
  renderToBuffer(InvoiceDocument({ facts, issuedAt }));
