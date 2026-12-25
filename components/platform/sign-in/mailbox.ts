/** The web mail an address surely lives in, or null: most work domains don't say. */
export function mailboxOf(email: string): { name: string; href: string } | null {
  const domain = email.trim().toLowerCase().split("@")[1] ?? "";
  if (domain === "gmail.com" || domain === "googlemail.com")
    // the right account, already searching for our mail, spam included
    return { name: "Gmail", href: `https://mail.google.com/mail/?authuser=${encodeURIComponent(email.trim())}#search/${encodeURIComponent("from:blankinterfaces.com in:anywhere newer_than:1h")}` };
  if (/^(outlook|hotmail|live|msn)\.[a-z.]+$/.test(domain)) return { name: "Outlook", href: "https://outlook.live.com/mail/0/" };
  if (/^(icloud|me|mac)\.com$/.test(domain)) return { name: "iCloud Mail", href: "https://www.icloud.com/mail/" };
  if (/^(yahoo\.[a-z.]+|ymail\.com|rocketmail\.com)$/.test(domain)) return { name: "Yahoo Mail", href: "https://mail.yahoo.com/" };
  return null;
}
