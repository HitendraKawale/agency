// GET /admin/broadcasts/<id>/preview: the email itself, as saved, made out to the first person on its list. The editor and the
// sent page show it in a frame that can run nothing.
import { render } from "react-email";
import { currentCrew } from "@/lib/auth/server";
import { peopleIn } from "@/lib/broadcasts/audience";
import { may } from "@/lib/crew/access";
import Broadcast from "@/lib/jobs/emails/broadcast";
import { broadcastData } from "@/lib/server/outreach";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentCrew();
  const b = me && may(me, "clients") ? await broadcastData((await params).id) : null;
  if (!me || !b) return new Response("not found", { status: 404 });
  const [first] = peopleIn(b.audience, b.lists).people;
  const reader = b.recipients[0]?.name ?? first?.name ?? me.name;
  const html = await render(Broadcast({ body: b.body, reader, from: b.sentBy ?? me.name, as: b.audience === "referrers" ? "referrer" : (first?.as ?? "client"), address: b.address, unsubscribeUrl: "#" }));
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'" } });
}
