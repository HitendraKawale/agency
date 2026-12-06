// The client's side (/c) is built against fixtures and clients can't sign in until M2, so it does not exist
// on the live site. Set PLATFORM_PREVIEW for a preview deployment that should show it. The /c layout and its
// route handlers (which skip the layouts) check this. /admin is behind crew sign-in instead (lib/auth).
export const platformHidden = process.env.NODE_ENV === "production" && !process.env.PLATFORM_PREVIEW;
