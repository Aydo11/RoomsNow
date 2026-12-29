import { contactRecord, type Contact } from "./contact";
import { createHash } from "crypto";
import type { AiReview } from "./ai";
import type { Access, Work } from "./credits";
import { extract, fileMeta } from "./extract";
import { DOC_TYPE_LABEL, initials, narrativeLogs, readDoc, readTable, residentFromFileName, residentKey, ukDate, type Doc, type DocType, type Field, type StarEntry, type SupportLog } from "./records";
import { checkResident, rate, RATING_ORDER, type Finding, type Rating, type Thresholds } from "./checks";

/**
 * One audit run: every uploaded file is read in memory, grouped by resident
 * and checked. What comes back is all that gets stored: initials, a stable
 * reference, dates, findings and file fingerprints. No document text.
 */

/** `text` is set when the file was read by OCR first; `blocked` when a virus scan refused it. */
export type InputFile = { name: string; data: Buffer; lastModified?: number; text?: string; blocked?: string };
export type DocCheck = "OK" | "Issues" | "Unreliable" | "Missing";
export const DOC_CHECK_TYPES = ["SESSION_NOTE", "RISK_ASSESSMENT", "SUPPORT_PLAN", "NEEDS_ASSESSMENT", "LICENCE"] as const;

export type ResidentResult = {
  ref: string;
  initials: string;
  worker: string;
  movedIn: string | null;
  rating: Rating;
  findings: Finding[];
  docCheck: Record<(typeof DOC_CHECK_TYPES)[number], DocCheck>;
  notes: number;
  working: string[];
  /** Claude's full review of the notes, risk assessments and documents (AI reading on). */
  ai?: AiReview;
  /** Week-by-week contact and how promptly notes were written. */
  contact?: Contact;
};
export type FileResult = { name: string; type: string; size: number; sha256: string; modified?: string; modifiedSource: string; docType?: string; resident?: string; status: "CHECKED" | "NOT_CHECKED"; reason?: string; readBy?: "OCR" };
/** Who asked for the records and by when, as entered on upload. */
export type RunContext = { requestedBy?: string; requestDate?: string; dueBy?: string };
export type RunResult = { residents: ResidentResult[]; files: FileResult[]; context?: RunContext; access?: Access; work?: Work };

/** Who the machine found in a batch, shown to the uploader before the run. Never stored. */
export type Roster = { residents: { name: string; files: number }[]; unplaced: string[] };

/** A folder called "John Smith", not "82 Cherry Orchard Road" or "Room 4". */
const PLACE_WORDS = /\b(road|rd|street|st|lane|avenue|ave|close|drive|way|house|room|flat|court|place|grove|hill|park|gardens?|terrace|crescent|square|walk|view|mews|row|no|number|files?|notes|docs?|documents|records|support|risk|assessments?|plans?|logs?|archive|old|new|scans?|folder|residents?|tenants?|forms?|letters?|referrals?|intro|pack|licen[cs]es?)\b/i;
/** Words in file names that aren't part of a person's name. */
const DOC_WORDS = /\b(audit|audits|review|reviews|weekly|monthly|report|summary|notes?|forms?|assessments?|plans?|checks?|copy|scan(ned)?|final|draft|signed|updated|update|version|v|letters?|agreements?|pack|intro|introduction|referral|needs|star|support|risk|licen[cs]e|tenancy|induction|welcome|exit|warning|missing|person|contact|logs?|files?|documents?|records?|session|sessions|key|work|keywork|evidence|hb|housing|benefit|claim|pdf|docx?|scan)\b/gi;
/** "Audit Naima Bint Islam .PDF" → "Naima Bint Islam"; null if what's left isn't a name. */
export function nameFromFile(fileName: string) {
  const base = (fileName.split(" - ").pop() ?? "").replace(/\.[a-z0-9]+$/i, "").replace(/[_.()[\],-]+/g, " ").replace(/\d+/g, " ").replace(DOC_WORDS, " ").replace(/\s+/g, " ").trim();
  return looksLikeName(base) ? base : null;
}
const looksLikeName = (d: string) => /^[A-Za-z][A-Za-z'-]+( [A-Za-z][A-Za-z'-]+){1,2}$/.test(d.trim()) && !PLACE_WORDS.test(d);

type Bucket = { name: string; logs: SupportLog[]; star: StarEntry[]; docs: Doc[]; files: Set<string> };

/** A stable, non-identifying reference for a resident within one provider. */
export const residentRef = (companyId: string, name: string) => createHash("sha256").update(`${companyId}:${residentKey(name)}`).digest("hex").slice(0, 10);

export function runAudit(
  companyId: string,
  files: InputFile[],
  opts: { thresholds: Thresholds; columns?: Partial<Record<Field, string[]>>; requestDate?: Date | null; claimStart?: Date | null; claimEnd?: Date | null; now: Date; docTypes?: Record<string, DocType>; onResident?: (ref: string, m: { name: string; others: string[]; logs: SupportLog[]; star: StarEntry[]; docs: Doc[] }) => void; onRoster?: (r: Roster) => void },
): RunResult {
  const buckets = new Map<string, Bucket>();
  const bucket = (name: string) => {
    const key = residentKey(name);
    if (!buckets.has(key)) buckets.set(key, { name: name.trim(), logs: [], star: [], docs: [], files: new Set() });
    return buckets.get(key)!;
  };
  const fileResults: (FileResult & { residentName?: string })[] = [];
  const orphans: { file: FileResult; doc?: Doc; logs?: SupportLog[]; star?: StarEntry[] }[] = [];
  const modified: Record<string, Date | undefined> = {};

  for (const f of files) {
    const meta = fileMeta(f.name, f.data, f.lastModified);
    const base: FileResult = { ...meta, modifiedSource: f.lastModified ? "your computer's file date" : "not available", status: "CHECKED", ...(f.text ? { readBy: "OCR" as const } : {}) };
    modified[f.name] = f.lastModified ? new Date(f.lastModified) : undefined;
    const ex = f.blocked ? { kind: "skip" as const, reason: f.blocked } : f.text ? { kind: "text" as const, text: f.text } : extract(f.name, f.data);
    if (ex.kind === "skip") {
      fileResults.push({ ...base, status: "NOT_CHECKED", reason: ex.reason });
      continue;
    }
    if (ex.kind === "table") {
      const t = readTable(ex.rows, f.name, opts.columns);
      if (t.problem) {
        fileResults.push({ ...base, status: "NOT_CHECKED", reason: t.problem });
        continue;
      }
      const fromName = residentFromFileName(f.name);
      const docType = t.star.length ? "STAR / risk assessment export" : "Support log export";
      if (t.residentColumn) {
        const names = new Set(t.residents.filter(Boolean));
        t.logs.forEach((l, i) => t.residents[i] && bucket(t.residents[i]).logs.push(l));
        t.star.forEach((s, i) => t.residents[i] && bucket(t.residents[i]).star.push(s));
        names.forEach((n) => bucket(n).files.add(f.name));
        fileResults.push({ ...base, docType, residentName: names.size === 1 ? [...names][0] : `${names.size} residents` });
      } else if (fromName) {
        const b = bucket(fromName);
        b.logs.push(...t.logs);
        b.star.push(...t.star);
        b.files.add(f.name);
        fileResults.push({ ...base, docType, residentName: fromName });
      } else orphans.push({ file: { ...base, docType }, logs: t.logs, star: t.star });
      continue;
    }
    const doc = readDoc(f.name, ex.text);
    // A scan's handwritten signature doesn't come through OCR, so an empty box there isn't proof it's unsigned.
    if (f.text && doc.signature !== "signed") doc.signature = "unknown";
    // A document of dated sessions is support notes, whatever forms it mentions.
    const notes = narrativeLogs(ex.text, f.name);
    if (notes.length) doc.type = "SESSION_NOTE";
    if (opts.docTypes?.[meta.sha256]) doc.type = opts.docTypes[meta.sha256];
    const label = notes.length ? `Support notes (${notes.length} sessions)` : DOC_TYPE_LABEL[doc.type];
    // Parsed notes are counted and read as notes, not again as a document.
    const asDoc = notes.length ? undefined : doc;
    if (doc.resident) {
      const b = bucket(doc.resident);
      if (asDoc) b.docs.push(asDoc);
      b.logs.push(...notes);
      b.files.add(f.name);
      fileResults.push({ ...base, docType: label, residentName: doc.resident });
    } else orphans.push({ file: { ...base, docType: label }, doc: asDoc, logs: notes });
  }

  // Files that don't name anyone: a resident's name in the file or folder name, then the folder
  // their other files are in, then a folder that reads like a person's name, then the only
  // resident, then a name left in the file name once words like "audit" or "notes" are removed.
  // Each folder as its full path, deepest last, so "House A - Room 2" and "House B - Room 2" stay apart.
  const folders = (name: string) => name.split(" - ").slice(0, -1).map((_, i, all) => all.slice(0, i + 1).join(" - ").toLowerCase());
  const padded = (t: string) => ` ${residentKey(t)} `;
  const folderOwners = new Map<string, Set<string>>();
  for (const [key, b] of buckets) for (const f of b.files) for (const d of folders(f)) folderOwners.set(d, (folderOwners.get(d) ?? new Set()).add(key));
  const place = (o: (typeof orphans)[number]) => {
    const name = padded(o.file.name);
    const named = [...buckets.keys()].filter((k) => name.includes(` ${k} `));
    if (named.length === 1) return buckets.get(named[0])!;
    const dirs = folders(o.file.name);
    for (const d of [...dirs].reverse()) {
      const owners = folderOwners.get(d);
      if (owners?.size === 1) return buckets.get([...owners][0])!;
    }
    // shortcut: a folder that reads like a name is taken as the resident; the list before the run shows it if that's wrong.
    const parent = o.file.name.split(" - ").slice(-2, -1)[0];
    if (parent && !folderOwners.has(dirs[dirs.length - 1]) && looksLikeName(parent)) return bucket(parent);
    if (buckets.size === 1) return [...buckets.values()][0];
    const fromName = nameFromFile(o.file.name);
    return fromName ? bucket(fromName) : null;
  };
  const unplaced: string[] = [];
  for (const o of orphans) {
    const b = place(o);
    if (b) {
      if (o.doc) b.docs.push(o.doc);
      b.logs.push(...(o.logs ?? []));
      b.star.push(...(o.star ?? []));
      b.files.add(o.file.name);
      fileResults.push({ ...o.file, residentName: b.name });
    } else {
      unplaced.push(o.file.name);
      fileResults.push({ ...o.file, status: "NOT_CHECKED", reason: "Couldn't tell which resident this belongs to. Put the resident's name in the file or folder name, or upload one resident at a time." });
    }
  }
  opts.onRoster?.({ residents: [...buckets.values()].map((b) => ({ name: b.name, files: b.files.size })), unplaced });

  const allNames = [...buckets.values()].map((b) => b.name);
  const words = (t: string) => (t.match(/\S+/g) ?? []).length;
  const work: Work = { residents: buckets.size, notes: 0, risks: 0, docs: 0, words: 0 };
  for (const b of buckets.values()) {
    work.notes += b.logs.length;
    work.risks += b.star.length + b.docs.filter((d) => d.type === "RISK_ASSESSMENT").length;
    work.docs += b.docs.length;
    work.words += b.logs.reduce((n, l) => n + words(l.details), 0) + b.docs.reduce((n, d) => n + words(d.text), 0);
  }
  const residents: ResidentResult[] = [...buckets.values()].map((b) => {
    const others = allNames.filter((n) => n !== b.name);
    opts.onResident?.(residentRef(companyId, b.name), { name: b.name, others, logs: b.logs, star: b.star, docs: b.docs });
    const findings = checkResident({ name: b.name, logs: b.logs, star: b.star, docs: b.docs, others }, { now: opts.now, requestDate: opts.requestDate, claimStart: opts.claimStart, claimEnd: opts.claimEnd, fileModified: modified }, opts.thresholds);
    const counts = new Map<string, number>();
    // The resident's worker: whoever records are assigned to, ignoring shared logins like "Office".
    const shared = new Set(opts.thresholds.sharedLogins.map((x) => x.toLowerCase().trim()));
    for (const w of [...b.logs.map((l) => l.assignedTo || l.createdBy), ...b.docs.map((d) => d.worker)]) if (w && !shared.has(w.toLowerCase().trim())) counts.set(w, (counts.get(w) ?? 0) + 1);
    const worker = [...counts.entries()].sort((a, c) => c[1] - a[1])[0]?.[0] ?? "Unassigned";
    const sessions = b.logs.map((l) => l.sessionAt).filter(Boolean) as Date[];
    const movedIn = sessions.length ? new Date(Math.min(...sessions.map((d) => d.getTime()))) : null;
    return {
      ref: residentRef(companyId, b.name),
      initials: initials(b.name),
      worker,
      movedIn: movedIn ? ukDate(movedIn) : null,
      rating: rate(findings),
      findings,
      docCheck: docChecks(b, findings),
      notes: b.logs.length,
      working: whatsWorking(b, findings),
      contact: contactRecord(b.logs, opts.now),
    };
  });
  residents.sort((a, b) => RATING_ORDER[a.rating] - RATING_ORDER[b.rating] || a.initials.localeCompare(b.initials));

  const nameToInitials = (n?: string) => (n && !/residents$/.test(n) ? initials(n) : n);
  // Findings quote file names, and file names can hold a resident's name.
  for (const r of residents) for (const f of r.findings) {
    f.detail = hideNames(f.detail, allNames);
    if (f.file) f.file = hideNames(f.file, allNames);
  }
  return {
    residents,
    work,
    files: fileResults.map(({ residentName, ...f }) => ({ ...f, name: hideNames(f.name, allNames), resident: nameToInitials(residentName) })),
  };
}

/** Swaps resident names in file names for initials, so stored file lists hold no names. */
function hideNames(fileName: string, names: string[]) {
  let out = fileName;
  for (const n of names) {
    const variants = [n, n.replace(/\s+/g, "_"), n.replace(/\s+/g, "")];
    for (const v of variants) out = out.replace(new RegExp(v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), initials(n));
  }
  return out;
}

function docChecks(b: Bucket, findings: Finding[]) {
  const has: Record<string, boolean> = {
    SESSION_NOTE: b.logs.length > 0 || b.docs.some((d) => d.type === "SESSION_NOTE" || d.type === "CONTACT_LOG"),
    RISK_ASSESSMENT: b.star.length > 0 || b.docs.some((d) => d.type === "RISK_ASSESSMENT"),
    SUPPORT_PLAN: b.docs.some((d) => d.type === "SUPPORT_PLAN"),
    NEEDS_ASSESSMENT: b.docs.some((d) => d.type === "NEEDS_ASSESSMENT"),
    LICENCE: b.docs.some((d) => d.type === "LICENCE"),
  };
  const codes: Record<string, RegExp> = {
    SESSION_NOTE: /created_before|backdated|late_notes|bulk|no_in_person|repeated|short|shared|unassigned|ai_link|other_resident|claim_gap|disclosure/,
    RISK_ASSESSMENT: /star|review_early/,
    SUPPORT_PLAN: /unsigned|review_early|no_primary_need/,
    NEEDS_ASSESSMENT: /no_phone|no_primary_need|unsigned/,
    LICENCE: /licence_dates|unsigned/,
  };
  const out = {} as ResidentResult["docCheck"];
  for (const k of DOC_CHECK_TYPES) {
    const related = findings.filter((f) => codes[k].test(f.code));
    out[k] = !has[k] ? "Missing" : related.some((f) => f.sev === "CRITICAL") ? "Unreliable" : related.length ? "Issues" : "OK";
  }
  return out;
}

function whatsWorking(b: Bucket, findings: Finding[]) {
  const codes = new Set(findings.map((f) => f.code));
  const out: string[] = [];
  if (b.logs.length && !codes.has("no_in_person")) out.push("Regular in-person support sessions recorded.");
  if (b.logs.length && !codes.has("late_notes") && !codes.has("created_before_session")) out.push("Notes written up on time.");
  if ((b.star.length || b.docs.some((d) => d.type === "RISK_ASSESSMENT")) && !codes.has("star_overdue") && !codes.has("star_blank")) out.push("Risk assessment in place and in date.");
  if (b.docs.some((d) => d.type === "SUPPORT_PLAN") && !codes.has("unsigned")) out.push("Signed support plan on file.");
  return out;
}

/** What changed for each resident since an earlier run (by finding code). */
export function compareRuns(prev: RunResult, next: RunResult) {
  const before = new Map(prev.residents.map((r) => [r.ref, r]));
  return next.residents.map((r) => {
    const old = before.get(r.ref);
    const was = new Set(old?.findings.map((f) => f.code) ?? []);
    const now = new Set(r.findings.map((f) => f.code));
    return {
      ref: r.ref,
      initials: r.initials,
      was: old?.rating ?? null,
      now: r.rating,
      fixed: [...was].filter((c) => !now.has(c)).length,
      added: [...now].filter((c) => !was.has(c)).length,
    };
  });
}
