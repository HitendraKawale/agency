/** How long an emailed code to sign in with works, and the link that finishes a crew invite. */
export const CODE_MINUTES = 10;
export const LINK_MINUTES = 15;

/** Where an invited person's emailed link lands. Only a link made for this page can make someone crew (lib/auth/auth.ts). */
export const JOIN_PATH = "/join/welcome";

/** Where a sign-in stops for the code from an authenticator app, for crew who use one (lib/auth/second-step.ts). */
export const CODE_PATH = "/sign-in/code";

/** Where GitHub lands: the crew member's own card, and from there on to `next` (app/(platform)/sign-in/welcome). */
export const WELCOME_PATH = "/sign-in/welcome";
export const welcomePath = (next: string) => `${WELCOME_PATH}?next=${encodeURIComponent(next)}`;

/** What anyone can post to that sends an email. BotID stands in front of each: a new one goes here. */
export const SENDS_EMAIL = ["/api/auth/email-otp/send-verification-otp", "/api/auth/sign-in/magic-link"];
