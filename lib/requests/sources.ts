/** Where a request added by hand came from. Its own file, so the form can list them without the server's code. */
export const requestSources = ["Call", "Referral", "Email"] as const;
export type RequestSource = (typeof requestSources)[number];
