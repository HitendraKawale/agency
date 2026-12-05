import { notFound } from "next/navigation";
import { ChangeAnswer } from "@/components/platform/portal/actions";
import { ChangeLine, SubHeader } from "@/components/platform/portal/parts";
import { Message } from "@/components/platform/thread";
import { clientProject } from "@/lib/platform/fixtures/portal";
import { formatRupees, shortDate } from "@/lib/platform/format";

type Props = { params: Promise<{ project: string; change: string }>; searchParams: Promise<{ today?: string }> };

export const metadata = { title: "Change" };

/**
 * A priced change (C7): what it does to the price and the launch date, why, from the crew, and the client's
 * answer. Until they answer, work carries on as agreed.
 */
export default async function Change({ params, searchParams }: Props) {
  const [{ project, change: id }, { today }] = await Promise.all([params, searchParams]);
  const found = clientProject(project, today);
  const change = found?.client.changes.find((c) => c.id === id);
  if (!found || !change) notFound();
  const { row, overview } = found;
  const price = row.valuePaise ?? 0;
  const days = Math.round((Date.parse(change.goLive.toIso) - Date.parse(change.goLive.fromIso)) / 86_400_000);
  const words = ["no days", "one day", "two days", "three days", "four days", "five days", "six days", "a week"][days] ?? `${days} days`;
  return (
    <main className="pf-c-page">
      <SubHeader back={overview.headline} href={`/c/${row.id}${today ? `?today=${today}` : ""}`} client={row.name} title={change.title} />
      <div className="pf-c-changes">
        <ChangeLine tone="attention" label="Price" before={formatRupees(price)} after={formatRupees(price + change.pricePaise)} delta={`${formatRupees(change.pricePaise)} more, plus GST`} />
        <ChangeLine
          tone="attention"
          label="Go live"
          before={shortDate(change.goLive.fromIso)}
          after={shortDate(change.goLive.toIso)}
          delta={`${words.charAt(0).toUpperCase()}${words.slice(1)} later`}
        />
      </div>
      <div className="pf-c-note">
        <Message state="sent" initials={change.note.initials} author={change.note.author} when={shortDate(change.note.whenIso)} body={change.note.body} />
      </div>
      <ChangeAnswer newDate={shortDate(change.goLive.toIso)} notNow={change.meanwhile} />
      <p className="pf-c-small">
        Until you answer, {change.meanwhile} for {shortDate(change.goLive.fromIso)}.
      </p>
    </main>
  );
}
