// The invoice as a PDF, laid out like the Doop frame "Invoice PDF" (reference/doop/frames/invoice-pdf.png): A4 on
// paper, Golden Canon margins (a ninth of the width inside, two ninths outside, a ninth of the height on top, two
// ninths below). The frame is drawn at 96 dpi, so every size here is the frame's pixels times 0.75.
import { Document, Font, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import path from "node:path";
import { daysBetween, formatRupees } from "@/lib/platform/format";
import { invoiceTotals, rupeesInWords, type BillingProfile, type Invoice, type Issuer } from "@/lib/platform/invoice";
import { paper } from "./paper";

const fonts = path.join(process.cwd(), "lib/platform/pdf/fonts");
Font.register({
  family: "Geist",
  fonts: [
    { src: path.join(fonts, "Geist-Regular.ttf"), fontWeight: 400 },
    { src: path.join(fonts, "Geist-Medium.ttf"), fontWeight: 500 },
    { src: path.join(fonts, "Geist-SemiBold.ttf"), fontWeight: 600 },
  ],
});
Font.register({ family: "Geist Mono", src: path.join(fonts, "GeistMono-Regular.ttf") });
Font.register({
  family: "Fraunces",
  fonts: [
    { src: path.join(fonts, "fraunces-latin-400-normal.woff"), fontWeight: 400 },
    { src: path.join(fonts, "fraunces-latin-600-normal.woff"), fontWeight: 600 },
  ],
});
// words break where they would in the frame, never mid-word with a hyphen
Font.registerHyphenationCallback((word) => [word]);

const px = (n: number) => n * 0.75;
// A unitless lineHeight on the Page is resolved at the page's font size and inherited as a fixed height, so every
// style with its own font size repeats lineHeight 1.5 (the frame's body line height).

const s = StyleSheet.create({
  page: {
    backgroundColor: paper.ground,
    color: paper.ink,
    fontFamily: "Geist",
    fontSize: px(10),
    lineHeight: 1.5,
    paddingTop: px(125),
    paddingRight: px(176),
    paddingBottom: 0,
    paddingLeft: px(88),
  },
  ink2: { color: paper.ink2 },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" },
  mark: { fontFamily: "Fraunces", fontWeight: 600, fontSize: px(22), letterSpacing: px(22) * -0.02, lineHeight: 1.5 },
  title: { marginTop: px(40), fontFamily: "Fraunces", fontSize: px(34), letterSpacing: px(34) * -0.02, lineHeight: 1.1 },
  meta: { marginTop: px(14), flexDirection: "row", gap: px(32) },
  k: { fontSize: px(8.5), lineHeight: 1.5, color: paper.ink2 },
  parties: { marginTop: px(36), flexDirection: "row", gap: px(24) },
  half: { flex: 1 },
  h3: { fontWeight: 600, marginBottom: px(4) },
  lines: { marginTop: px(36) },
  row: { flexDirection: "row", gap: px(12), paddingVertical: px(7) },
  th: { fontSize: px(8.5), lineHeight: 1.5, color: paper.ink2, paddingBottom: px(4), paddingTop: 0 },
  what: { flex: 1 },
  num: { fontFamily: "Geist Mono", fontSize: px(9.5), lineHeight: 1.5, textAlign: "right" },
  sac: { width: px(64) },
  amt: { width: px(96) },
  sum: { marginTop: px(10), marginLeft: "auto", width: px(320) },
  sumRow: { flexDirection: "row", paddingVertical: px(4) },
  total: { marginTop: px(6), fontWeight: 600, fontSize: px(12), lineHeight: 1.5 },
  totalNum: { fontFamily: "Geist Mono", fontSize: px(12), lineHeight: 1.5, textAlign: "right", width: px(96) },
  words: { marginTop: px(6), textAlign: "right", color: paper.ink2 },
  note: { marginTop: px(28) },
  pay: { marginTop: px(28), flexDirection: "row", gap: px(24) },
  // the text block is two thirds of the page tall (1123 - 125 - 250 px); the folio follows it in the bottom
  // margin, 150px above the page edge as in the frame. Normal flow, not absolute: an absolute box in the margin
  // made react-pdf break pages without end.
  block: { height: px(1123 - 125 - 250) },
  foot: { marginTop: px(250 - 150 - 15), flexDirection: "row", justifyContent: "space-between", color: paper.ink2 },
});

const longDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
/** 1,64,000.00: the amount columns carry paise and no rupee sign, as the frame does */
const amount = (paise: number) => `${formatRupees(paise).replace("₹", "")}${paise % 100 ? "" : ".00"}`;

export function InvoiceDocument({ invoice, client, issuer }: { invoice: Invoice; client: BillingProfile; issuer: Issuer }) {
  const t = invoiceTotals(invoice, client, issuer);
  const title = `${issuer.sample ? "Sample " : ""}${issuer.gstin ? (issuer.sample ? "tax invoice" : "Tax invoice") : issuer.sample ? "invoice" : "Invoice"}`;
  const terms = daysBetween(invoice.issuedIso, invoice.dueIso);
  const meta: [string, string][] = [
    ["Number", invoice.number],
    ["Issued", longDate(invoice.issuedIso)],
    ["Due", longDate(invoice.dueIso)],
  ];
  if (t.placeOfSupply) meta.push(["Place of supply", t.placeOfSupply]);
  if (client.poNumber) meta.push(["Purchase order", client.poNumber]);

  return (
    <Document title={`${invoice.number}, ${client.legalName}`} author={issuer.name}>
      <Page size="A4" style={s.page}>
        <View style={s.block}>
        <View style={s.head}>
          <Text style={s.mark}>Blank</Text>
          <Text style={s.ink2}>{issuer.site}</Text>
        </View>
        <Text style={s.title}>{title}</Text>
        <View style={s.meta}>
          {meta.map(([k, v]) => (
            <View key={k}>
              <Text style={s.k}>{k}</Text>
              <Text>{v}</Text>
            </View>
          ))}
        </View>

        <View style={s.parties}>
          <View style={s.half}>
            <Text style={s.h3}>From</Text>
            <Text>{issuer.name}</Text>
            <Text>
              {issuer.city}, {issuer.state.name} ({issuer.state.code})
            </Text>
            {issuer.gstin && (
              <Text>
                <Text style={s.ink2}>GSTIN </Text>
                {issuer.gstin}
              </Text>
            )}
          </View>
          <View style={s.half}>
            <Text style={s.h3}>Billed to</Text>
            <Text>{client.legalName}</Text>
            <Text>{client.state ? `${client.address}, ${client.state.name} (${client.state.code})` : `${client.address}${client.country ? `, ${client.country}` : ""}`}</Text>
            {client.gstin && (
              <Text>
                <Text style={s.ink2}>GSTIN </Text>
                {client.gstin}
              </Text>
            )}
            <Text>
              <Text style={s.ink2}>For </Text>
              {client.attention}
            </Text>
          </View>
        </View>

        <View style={s.lines}>
          <View style={[s.row, s.th]}>
            <Text style={s.what}>What this bills</Text>
            <Text style={[s.num, s.sac, { fontSize: px(8.5) }]}>SAC</Text>
            <Text style={[s.num, s.amt, { fontSize: px(8.5) }]}>Amount</Text>
          </View>
          {invoice.lines.map((l) => (
            <View key={l.description} style={s.row}>
              <Text style={s.what}>{l.description}</Text>
              <Text style={[s.num, s.sac]}>{issuer.sac}</Text>
              <Text style={[s.num, s.amt]}>{amount(l.amountPaise)}</Text>
            </View>
          ))}
        </View>

        <View style={s.sum}>
          {t.tax.length > 0 && (
            <View style={s.sumRow}>
              <Text style={[s.what, s.ink2]}>Taxable value</Text>
              <Text style={[s.num, s.amt]}>{amount(t.taxablePaise)}</Text>
            </View>
          )}
          {t.tax.map((x) => (
            <View key={x.label} style={s.sumRow}>
              <Text style={[s.what, s.ink2]}>{x.label}</Text>
              <Text style={[s.num, s.amt]}>{amount(x.paise)}</Text>
            </View>
          ))}
          <View style={[s.sumRow, s.total]}>
            <Text style={s.what}>Total</Text>
            <Text style={s.totalNum}>₹{amount(t.totalPaise)}</Text>
          </View>
          <Text style={s.words}>{rupeesInWords(t.totalPaise)}</Text>
        </View>

        {t.endorsement && <Text style={s.note}>{t.endorsement}.</Text>}
        {t.tds && t.tax.length > 0 && (
          <Text style={s.note}>If you deduct TDS under section 194J, deduct it on {formatRupees(t.taxablePaise)}, the fee before GST.</Text>
        )}

        <View style={s.pay}>
          <View style={s.half}>
            <Text style={s.h3}>Pay by bank transfer</Text>
            <Text>{issuer.bank.accountName}</Text>
            <Text>
              <Text style={s.ink2}>Account </Text>
              {issuer.bank.account}
            </Text>
            <Text>
              <Text style={s.ink2}>IFSC </Text>
              {issuer.bank.ifsc}
            </Text>
          </View>
          <View style={s.half}>
            <Text style={s.h3}>Or by UPI</Text>
            <Text>{issuer.upi}</Text>
            <Text style={s.ink2}>
              Due in {terms} {terms === 1 ? "day" : "days"} from the issue date
            </Text>
          </View>
        </View>

        </View>

        <View style={s.foot}>
          <Text>{invoice.number}</Text>
          <Text fixed render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
