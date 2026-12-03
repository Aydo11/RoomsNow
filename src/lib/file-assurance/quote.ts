import { createHash } from "crypto";
import { openToken, sealToken } from "./cloud";
import type { Work } from "./credits";
import type { InputFile } from "./run";

/**
 * A price shown before the audit runs. The machine weighs the files first
 * (counts only, nothing kept), and the run honours that price when the same
 * files come back within two hours, so the cost never jumps after you pull
 * the lever (scans read by OCR at run time don't add to it).
 */
const TTL = 2 * 60 * 60_000;
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");

export const batchHash = (files: InputFile[]) => sha(files.map((f) => sha(f.data)).sort().join(","));

export const sealQuote = (companyId: string, hash: string, work: Work) => sealToken(JSON.stringify({ c: companyId, h: hash, w: work, e: Date.now() + TTL }));

export function openQuote(token: string, companyId: string, hash: string): Work | null {
  try {
    const q = JSON.parse(openToken(token)) as { c: string; h: string; w: Work; e: number };
    return q.c === companyId && q.h === hash && q.e > Date.now() ? q.w : null;
  } catch {
    return null;
  }
}
