// The /contact form's calls: the Concierge's lines straight from the realtime worker (POST /concierge,
// realtime/worker.ts, the same worker and URL as Ask anything), and the request itself through our own
// /api/contact, which checks for bots and saves it in Postgres. Bodies are JSON sent as text/plain, which
// the browser sends without a CORS preflight.
import type { Answers, ConciergeMoment } from "@/content/contact";

const URL_ = process.env.NEXT_PUBLIC_REALTIME_URL?.replace(/^ws/, "http");

/** False without NEXT_PUBLIC_REALTIME_URL: the form then shows its fixed lines (it can still send). */
export const realtimeEnabled = Boolean(URL_);

export type { Answers };

/**
 * Ask the Concierge for its line at `moment`. `onText` gets each piece as it is written. Resolves when
 * the line is complete, or quietly on any failure (the form keeps its fixed line). Rejects only when
 * `signal` aborts it.
 */
export async function conciergeLine(
  visit: string,
  moment: ConciergeMoment,
  answers: Answers,
  onText: (piece: string) => void,
  signal: AbortSignal,
): Promise<void> {
  if (!URL_) return;
  try {
    const res = await fetch(`${URL_}/concierge`, { method: "POST", body: JSON.stringify({ visit, moment, answers }), signal });
    if (!res.ok || !res.body) return;
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      if (value) onText(value);
    }
  } catch (error) {
    if (signal.aborted) throw error;
  }
}

/** Why a request did not send: too many from here (429), BotID took it for a bot (403), or the server couldn't save it. */
export type SendFailure = "limit" | "check" | "down";

/** What a saved request answers with. */
export type Sent = { answerBy: string | null; follow: string | null };

/**
 * Send the request. It goes to /api/contact on our own server, which checks it with Vercel BotID and
 * saves it (app/api/contact/route.ts). `website` is the hidden field only bots fill in. Once saved it
 * resolves what the last screen needs: the day they hear back and the path of the request's own page.
 */
export async function sendRequest(visit: string, answers: Answers, website: string): Promise<SendFailure | Sent> {
  try {
    const res = await fetch("/api/contact", { method: "POST", body: JSON.stringify({ visit, website, ...answers }) });
    if (res.status === 429) return "limit";
    if (res.status === 403) return "check";
    if (!res.ok) return "down";
    // it is saved, so an answer that can't be read only costs the link
    const said = (await res.json().catch(() => ({}))) as Partial<Sent>;
    return { answerBy: said.answerBy ?? null, follow: said.follow ?? null };
  } catch {
    return "down";
  }
}
