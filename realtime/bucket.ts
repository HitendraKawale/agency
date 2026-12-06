// The token bucket's arithmetic, kept apart from the Durable Object (limiter.ts) so it can be tested
// without a runtime. A bucket holds up to `capacity` tokens and refills all of them over `seconds`.

/** `capacity` takes in a burst, refilling all of them over `seconds`. */
export type Rule = { readonly capacity: number; readonly seconds: number };

/** What a bucket stores: its tokens at `at` (ms). */
export type Bucket = { readonly tokens: number; readonly at: number };

/** Tokens per ms under `rule`. */
const rate = (rule: Rule) => rule.capacity / (rule.seconds * 1000);

/** The tokens in `bucket` at `now`, refilled since it was stored. A bucket never stored is full. */
export const level = (bucket: Bucket | undefined, rule: Rule, now: number) =>
  bucket ? Math.min(rule.capacity, bucket.tokens + Math.max(0, now - bucket.at) * rate(rule)) : rule.capacity;

/** Spend one token at `now`. `allowed` is false when the bucket is empty; nothing is spent then. */
export const take = (bucket: Bucket | undefined, rule: Rule, now: number) => {
  const tokens = level(bucket, rule, now);
  const allowed = tokens >= 1;
  return { allowed, bucket: { tokens: allowed ? tokens - 1 : tokens, at: now } };
};

/** Give one token back at `now`, never past `capacity`. */
export const refund = (bucket: Bucket | undefined, rule: Rule, now: number): Bucket => ({
  tokens: Math.min(rule.capacity, level(bucket, rule, now) + 1),
  at: now,
});

/** When `bucket` is full again. A full bucket says the same as no bucket, so it can be deleted then. */
export const fullAt = (bucket: Bucket, rule: Rule) => bucket.at + Math.ceil((rule.capacity - bucket.tokens) / rate(rule));
