// Passkeys in the browser: signing in with one on /sign-in, and making one in Settings.
import { browserSupportsWebAuthn, browserSupportsWebAuthnAutofill, startAuthentication, startRegistration, WebAuthnError, type PublicKeyCredentialCreationOptionsJSON, type PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import { useSyncExternalStore } from "react";
import type { PasskeyStart } from "./security";

const json = (method: string, body: unknown) => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
/** The person closed their device's prompt, or another one took its place. */
const dismissed = (e: unknown) => (e instanceof WebAuthnError && e.code === "ERROR_CEREMONY_ABORTED") || (e instanceof Error && (e.name === "NotAllowedError" || e.name === "AbortError"));

export type PasskeySignIn = "in" | "cancelled" | "unknown" | "unsupported" | "limited" | "failed";

/** Sign in with a passkey. `quietly` offers it in the email field's own suggestions, and waits there until one is picked. */
export async function signInWithPasskey(quietly = false): Promise<PasskeySignIn> {
  if (!browserSupportsWebAuthn() || (quietly && !(await browserSupportsWebAuthnAutofill()))) return "unsupported";
  try {
    const asked = await fetch("/api/auth/passkey/generate-authenticate-options");
    if (!asked.ok) return asked.status === 429 ? "limited" : "failed";
    const optionsJSON = (await asked.json()) as PublicKeyCredentialRequestOptionsJSON;
    const response = await startAuthentication({ optionsJSON, useBrowserAutofill: quietly });
    const res = await fetch("/api/auth/passkey/verify-authentication", json("POST", { response }));
    if (res.ok) return "in";
    if (res.status === 429) return "limited";
    const { code } = (await res.json().catch(() => ({}))) as { code?: string };
    return code === "PASSKEY_NOT_FOUND" ? "unknown" : "failed";
  } catch (e) {
    return dismissed(e) ? "cancelled" : "failed";
  }
}

type StartProblem = Extract<PasskeyStart<unknown>, { problem: unknown }>["problem"];
export type PasskeyAdded = "added" | "cancelled" | "already" | "unsupported" | StartProblem;

/** Make a passkey on this device. `code` is from the authenticator app, for someone who uses one. */
export async function addPasskey(code?: string): Promise<PasskeyAdded> {
  if (!browserSupportsWebAuthn()) return "unsupported";
  try {
    const begun = (await (await fetch("/admin/settings/passkey", json("POST", { code }))).json()) as PasskeyStart<PublicKeyCredentialCreationOptionsJSON>;
    if ("problem" in begun) return begun.problem;
    const response = await startRegistration({ optionsJSON: begun.options });
    const { added } = (await (await fetch("/admin/settings/passkey", json("PUT", { response }))).json()) as { added: boolean };
    return added ? "added" : "failed";
  } catch (e) {
    if (e instanceof WebAuthnError && e.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") return "already";
    return dismissed(e) ? "cancelled" : "failed";
  }
}

const never = () => () => {};
/** Whether this browser can use passkeys. The server's page says yes, as nearly all can. */
export const usePasskeys = () => useSyncExternalStore(never, browserSupportsWebAuthn, () => true);
