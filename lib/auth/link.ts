/** How long an emailed sign-in link works. Shared by the server setup, the email and the form. */
export const LINK_MINUTES = 15;

/** Where an invited person's emailed link lands. Only a link made for this page can make someone crew (lib/auth/auth.ts). */
export const JOIN_PATH = "/join/welcome";

/** Where a sign-in stops for the code from an authenticator app, for crew who use one (lib/auth/second-step.ts). */
export const CODE_PATH = "/sign-in/code";
