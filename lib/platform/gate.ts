// /admin and /c are being built against fixtures and have no sign-in yet, so they do not exist on the live
// site. Set PLATFORM_PREVIEW for a preview deployment that should show them. The platform layout and every
// platform route handler (which skips the layouts) check this.
export const platformHidden = process.env.NODE_ENV === "production" && !process.env.PLATFORM_PREVIEW;
