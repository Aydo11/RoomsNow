/**
 * Strips personal identifiers from any text that leaves the parser: evidence
 * snippets, emails and (later) AI prompts. Also spots login details, which a
 * provider must treat as a data breach.
 */

const RULES: [RegExp, string][] = [
  [/\b[A-CEGHJ-PR-TW-Z]{2}\s?\d{2}\s?\d{2}\s?\d{2}\s?[A-D]\b/gi, "[NI number]"],
  [/\b(date of birth|d\.?o\.?b\.?)\s*[:\-]?\s*[^\n|,;]{0,30}/gi, "$1: [removed]"],
  [/\b(?:\d[ -]?){13,19}\b/g, "[card number]"],
  [/\b\d{2}-\d{2}-\d{2}\b/g, "[sort code]"],
  [/\b(account (?:no|number)|acc no)\.?\s*[:\-]?\s*\d{6,10}\b/gi, "$1: [removed]"],
  [/\b(password|passcode|pin|pwd|login|username|user name)\s*[:=]\s*\S+/gi, "$1: [removed]"],
];

export function redact(text: string, names: string[] = []): string {
  let out = text;
  for (const [re, sub] of RULES) out = out.replace(re, sub);
  for (const name of names) {
    if (name.trim().length < 3) continue;
    const ini = name.split(/\s+/).filter(Boolean).map((w) => w[0]!.toUpperCase()).join("");
    out = out.replace(new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")}\\b`, "gi"), ini);
  }
  return out;
}

/** A short evidence snippet: redacted and cut to 160 characters. */
export function snippet(text: string, names: string[] = [], max = 160) {
  const clean = redact(text.replace(/\s+/g, " ").trim(), names);
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

export function hasCredentials(text: string) {
  return /\b(password|passcode|pwd|login details|username|user name)\s*[:=]\s*\S{3,}/i.test(text);
}
