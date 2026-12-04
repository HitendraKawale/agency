// Until the database and its API exist (M1), writes from the platform go nowhere. This stands in for the
// server's answer so optimistic UI has something to wait on: it resolves after a round trip's worth of time.
// Nothing leaves the browser and nothing survives a reload. Replace each call with the real request.
export const ROUND_TRIP_MS = 600;

export function acknowledge(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ROUND_TRIP_MS));
}
