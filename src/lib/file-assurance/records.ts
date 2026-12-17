/**
 * Turns extracted tables and text into the records the checks run on:
 * support logs, STAR / risk entries and documents. Pure functions, no I/O.
 *
 * Dates are London wall-clock times stored as if UTC ("24-NOV-2026 15:00"
 * becomes 2026-11-24T15:00Z). Every date comes from the same kind of source,
 * so comparisons and day counts stay right without a timezone library.
 */

export type SupportLog = {
  sessionAt: Date | null;
  createdAt: Date | null;
  type: string;
  mode: string;
  createdBy: string;
  assignedTo: string | null;
  details: string;
  file: string;
};
export type StarEntry = { area: string; level: number | null; dueAt: Date | null; updatedAt: Date | null; updatedBy: string; file: string };
export type DocType =
  | "SESSION_NOTE" | "NEEDS_ASSESSMENT" | "RISK_ASSESSMENT" | "SUPPORT_PLAN" | "LICENCE" | "CONTACT_LOG"
  | "EXIT_FORM" | "WARNING_LETTER" | "MISSING_PERSON" | "ID_PROOF" | "OTHER";
export type Doc = { type: DocType; text: string; fields: Record<string, string>; file: string; worker: string | null; date: Date | null; signature?: "signed" | "unsigned" | "no_box" | "unknown" };

export const DOC_TYPE_LABEL: Record<DocType, string> = {
  SESSION_NOTE: "Session note", NEEDS_ASSESSMENT: "Needs assessment", RISK_ASSESSMENT: "Risk assessment / STAR",
  SUPPORT_PLAN: "Support plan", LICENCE: "Licence", CONTACT_LOG: "Contact log", EXIT_FORM: "Exit form",
  WARNING_LETTER: "Warning letter", MISSING_PERSON: "Missing person form", ID_PROOF: "ID / proof", OTHER: "Other",
};

const MONTHS: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

/** "24-NOV-2026 15:00", "24/11/2026", "24/11/26 9:30", "2026-11-24T15:00", "24 November 2026", Excel serials. */
export function parseDate(raw: string | null | undefined): Date | null {
  const s = (raw ?? "").trim();
  if (!s) return null;
  const serial = s.match(/^#serial:(\d+(?:\.\d+)?)$/);
  if (serial) return new Date(Math.round((Number(serial[1]) - 25569) * 86_400_000));
  const time = s.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?/i);
  let h = time ? Number(time[1]) : 0;
  const mi = time ? Number(time[2]) : 0;
  if (time?.[4]) h = (h % 12) + (/pm/i.test(time[4]) ? 12 : 0);
  let y: number, mo: number, d: number;
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
  else if ((m = s.match(/^(\d{1,2})[-/. ]([A-Za-z]{3,9})[-/. ,]+(\d{2,4})/))) {
    const month = MONTHS[m[2].slice(0, 3).toLowerCase()];
    if (month === undefined) return null;
    [y, mo, d] = [Number(m[3]), month, Number(m[1])];
  } else if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/))) [y, mo, d] = [Number(m[3]), Number(m[2]) - 1, Number(m[1])];
  else return null;
  if (y < 100) y += 2000;
  if (mo < 0 || mo > 11 || d < 1 || d > 31) return null;
  return new Date(Date.UTC(y, mo, d, h, mi));
}

/** A line that is only a date, e.g. "21/09/26", "Date: 5 October 2026", "Mon 12/10/2026". */
const DATE_LINE = /^\s*(?:(?:session\s+)?date\s*[:-]?\s*)?(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+)?(\d{1,2})(?:st|nd|rd|th)?([/.\- ](?:\d{1,2}|[A-Za-z]{3,9})[/.\- ,]+\d{2,4})\s*[:\-\u2013]?\s*$/i;
const PHONE_ONLY = /\b(phone|telephone|phoned|called|video call|text message|whatsapp)\b/i;
const MET = /\b(met|meet|visit|visited|face to face|in person|in her room|in his room|at the property)\b/i;

/**
 * Support notes written as a document: each session starts with a line that's
 * just its date, then what happened. Returns nothing unless there are at least
 * two dated sessions. There's no "created" date in a document, so late-entry
 * checks don't apply to these.
 */
export function narrativeLogs(text: string, file: string): SupportLog[] {
  const out: SupportLog[] = [];
  let cur: SupportLog | null = null;
  for (const line of text.split("\n")) {
    const m = line.match(DATE_LINE);
    const at = m ? parseDate(`${m[1]}${m[2]}`) : null;
    if (at) {
      if (cur) out.push(cur);
      cur = { sessionAt: at, createdAt: null, type: "Support", mode: "", createdBy: "", assignedTo: null, details: "", file };
    } else if (cur && line.trim()) cur.details += `${cur.details ? "\n" : ""}${line.trim()}`;
  }
  if (cur) out.push(cur);
  const logs = out.filter((l) => l.details.length >= 20);
  for (const l of logs) if (PHONE_ONLY.test(l.details) && !MET.test(l.details)) l.mode = "Telephone";
  return logs.length >= 2 ? logs : [];
}

/** Now, as London wall-clock time in the same convention as parsed dates. */
export function londonNow(now = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(now).map((x) => [x.type, x.value]),
  );
  return new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute)));
}

export const DAY = 86_400_000;
export const dayKey = (d: Date) => d.toISOString().slice(0, 10);
export const ukDate = (d: Date | null | undefined) => (d ? `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}` : "—");

/* ---------- Columns ---------- */

export type Field = "resident" | "sessionAt" | "createdAt" | "type" | "mode" | "createdBy" | "assignedTo" | "details" | "area" | "level" | "dueAt" | "updatedAt" | "updatedBy";

export const DEFAULT_COLUMNS: Record<Field, string[]> = {
  resident: ["resident", "client", "service user", "tenant", "resident name", "client name"],
  sessionAt: ["support date", "session date", "date of support", "date of support session", "contact date", "visit date", "date"],
  createdAt: ["created on", "created", "date created", "created date", "entered on", "recorded on", "timestamp"],
  type: ["support type", "contact type", "type"],
  mode: ["mode", "method", "contact method"],
  createdBy: ["created by", "worker", "support worker", "staff", "author", "entered by", "recorded by"],
  assignedTo: ["assign to", "assigned to", "key worker", "keyworker"],
  details: ["full details", "details", "note", "notes", "summary", "description", "comments", "case note"],
  area: ["situation", "area", "outcome area", "domain"],
  level: ["assessment level", "assessment level (1-5)", "level", "score", "rating"],
  dueAt: ["due date", "review date", "next review"],
  updatedAt: ["updated on", "last updated", "date updated", "assessed on"],
  updatedBy: ["updated by", "assessed by"],
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9()]+/g, " ").trim();

/** Which column holds which field. Extra names from the provider's settings are tried first. */
export function mapColumns(header: string[], extra: Partial<Record<Field, string[]>> = {}) {
  const cols = header.map(norm);
  const map: Partial<Record<Field, number>> = {};
  for (const field of Object.keys(DEFAULT_COLUMNS) as Field[]) {
    const names = [...(extra[field] ?? []), ...DEFAULT_COLUMNS[field]].map(norm);
    const i = names.map((n) => cols.indexOf(n)).find((x) => x >= 0);
    if (i !== undefined && !Object.values(map).includes(i)) map[field] = i;
  }
  return map;
}

export function residentFromFileName(name: string): string | null {
  const base = name.replace(/^.*[\\/]/, "").replace(/\.[a-z0-9]+$/i, "");
  const rms = base.match(/^(?:support_logs|star)_(.+?)_\d{6}(?:_\d{4})?$/i);
  if (rms) return rms[1].replace(/_/g, " ").trim();
  return null;
}

export type TableResult = { logs: SupportLog[]; star: StarEntry[]; residentColumn: boolean; problem?: string };

/** Rows of a CSV/XLSX into support logs or STAR entries, by header. */
export function readTable(rows: string[][], file: string, extra: Partial<Record<Field, string[]>> = {}): TableResult & { residents: string[] } {
  const headerIndex = rows.findIndex((r) => r.filter((c) => c.trim()).length >= 2);
  if (headerIndex < 0) return { logs: [], star: [], residentColumn: false, residents: [], problem: "The sheet is empty." };
  const header = rows[headerIndex];
  const map = mapColumns(header, extra);
  const body = rows.slice(headerIndex + 1).filter((r) => r.some((c) => c.trim()));
  const get = (r: string[], f: Field) => (map[f] !== undefined ? (r[map[f]!] ?? "").trim() : "");
  const residents = map.resident !== undefined ? body.map((r) => get(r, "resident")) : [];

  if (map.area !== undefined && map.level !== undefined) {
    return {
      logs: [],
      residentColumn: map.resident !== undefined,
      residents,
      star: body.map((r) => {
        const lv = get(r, "level");
        return { area: get(r, "area"), level: lv === "" ? null : Number(lv.match(/\d+/)?.[0] ?? NaN), dueAt: parseDate(get(r, "dueAt")), updatedAt: parseDate(get(r, "updatedAt")), updatedBy: get(r, "updatedBy"), file };
      }),
    };
  }
  if (map.sessionAt === undefined || map.details === undefined) {
    return { logs: [], star: [], residentColumn: false, residents: [], problem: `Couldn't find the session date and note columns. Columns found: ${header.filter(Boolean).slice(0, 12).join(", ")}. Add your column names in File Audit settings.` };
  }
  return {
    star: [],
    residentColumn: map.resident !== undefined,
    residents,
    logs: body.map((r) => ({
      sessionAt: parseDate(get(r, "sessionAt")),
      createdAt: parseDate(get(r, "createdAt")),
      type: get(r, "type"),
      mode: get(r, "mode"),
      createdBy: get(r, "createdBy"),
      assignedTo: map.assignedTo !== undefined ? get(r, "assignedTo") : null,
      details: get(r, "details"),
      file,
    })),
  };
}

/* ---------- Documents ---------- */

const TYPE_RULES: [DocType, RegExp][] = [
  ["MISSING_PERSON", /missing person/i],
  ["EXIT_FORM", /\b(exit form|move[- ]on form|leaving form|notice to quit|exit interview|departure)\b/i],
  ["WARNING_LETTER", /\b(warning letter|first warning|final warning|written warning)\b/i],
  ["RISK_ASSESSMENT", /\b(risk assessment|risk management plan|outcomes? star|\bstar\b)/i],
  ["SUPPORT_PLAN", /\bsupport plan\b/i],
  ["NEEDS_ASSESSMENT", /\bneeds assessment\b/i],
  ["LICENCE", /\b(licen[cs]e agreement|licen[cs]e to occupy|tenancy agreement|occupancy agreement)\b/i],
  ["CONTACT_LOG", /\bcontact log\b/i],
  ["SESSION_NOTE", /\b(support session|session note|key ?work(er)? session|date of support session|case note)\b/i],
  ["ID_PROOF", /\b(passport|driving licen[cs]e|proof of (id|identity|address)|birth certificate)\b/i],
];

export function classify(name: string, text: string): DocType {
  const head = `${name}\n${text.slice(0, 2500)}`;
  return TYPE_RULES.find(([, re]) => re.test(head))?.[0] ?? "OTHER";
}

/** "Label: value" lines and "Label | value" table rows from a form. */
export function formFields(text: string): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const line of text.split(/\n/)) {
    const cells = line.includes("|") ? line.split("|").map((c) => c.trim()) : [];
    const pairs: [string, string][] = [];
    if (cells.length >= 2) for (let i = 0; i + 1 < cells.length; i += 2) pairs.push([cells[i], cells[i + 1]]);
    else {
      const m = line.match(/^\s*([A-Za-z][A-Za-z0-9 '’()/&-]{2,60}?)\s*[:\t]\s*(.*)$/);
      if (m) pairs.push([m[1], m[2]]);
    }
    for (const [k, v] of pairs) {
      const key = norm(k);
      if (key && !(key in fields)) fields[key] = v.trim();
    }
  }
  return fields;
}

export const FIELD_LABELS = {
  resident: ["name of resident", "resident name", "resident", "service user", "service user name", "client name", "name of service user", "tenant name", "licensee", "name"],
  worker: ["name of support worker", "support worker", "keyworker", "key worker", "worker", "completed by", "staff name", "assessor"],
  sessionDate: ["date of support session", "session date", "date of session", "date of contact", "date"],
  moveIn: ["move in date", "date moved in", "moved in", "start date", "tenancy start date", "licence start date", "date of admission", "admission date"],
  leaving: ["leaving date", "date left", "move out date", "date of leaving", "end date", "departure date"],
  review: ["review date", "next review date", "date of review"],
  completed: ["date completed", "completed on", "date of assessment", "assessment date", "date signed"],
  primaryNeed: ["primary support need", "primary need", "main support need"],
  phone: ["phone", "phone number", "telephone", "mobile", "contact number"],
} as const;

export function field(fields: Record<string, string>, labels: readonly string[]): string | null {
  for (const l of labels) if (l in fields) return fields[l];
  return null;
}

const SIGN_WORD = /\b(signature|signed|sign)\b(?!-)/i;
const E_SIGNED = /\[(signature mark|digital signature)\]|\b(docu ?signed by|digitally signed by|electronically signed|signed electronically|e-?signed by)\b/i;
/** Other boxes found beside a signature: "Date: ___", "Print name". */
const OTHER_LABEL = /\b(date|dated|print(ed)? name|name|position|role|job title|on behalf of)\b\s*[:.…_]/i;

/** A signature box's content counts when it holds a picture or a typed name, not only lines or dots. */
function signedValue(v: string | undefined): boolean {
  if (!v) return false;
  if (/\[image\]/.test(v)) return true;
  if (/:\s*$/.test(v)) return false; // another label, e.g. "Support worker signature:"
  const cut = v.search(OTHER_LABEL);
  const own = (cut >= 0 ? v.slice(0, cut) : v).replace(/[^A-Za-z]+/g, " ").trim();
  return !SIGN_WORD.test(own) && own.replace(/\b(date|name|print)\b/gi, "").replace(/\s/g, "").length >= 2 && own.split(" ").length <= 6;
}

/**
 * Whether a form is signed: "signed" (a box with a picture, typed name or an
 * e-signature), "unsigned" (it has signature boxes and all are empty) or
 * "no_box" (no signature box found).
 */
export function signatureState(text: string): "signed" | "unsigned" | "no_box" {
  if (E_SIGNED.test(text)) return "signed";
  const rows = text.split("\n").map((l) => l.split(/\s*\|\s*|\t+/).map((c) => c.trim()));
  let boxes = 0;
  for (let i = 0; i < rows.length; i++) {
    const cells = rows[i];
    for (let c = 0; c < cells.length; c++) {
      const m = cells[c].match(/^([^:]*?)(?::\s*(.*))?$/)!;
      const label = m[1];
      // A label, not a sentence: "Resident signature:", "Signed by the Licensee", a table heading.
      if (!SIGN_WORD.test(label) || label.split(/\s+/).length > 8) continue;
      // With no colon, the sign word must start or end it ("Resident signature"), so "Complete and sign the SD-1" is prose.
      if (m[2] === undefined && !/^\W*(signature|signed|sign)\b|\b(signature|signed|sign)\W*$/i.test(label.replace(/\s*\[image\]\s*/g, ""))) continue;
      boxes += 1;
      const next = rows.slice(i + 1).find((r) => r.some(Boolean));
      const candidates = [
        m[2],
        /\[image\]/.test(label) ? label : undefined, // "Signature [image]" with no colon
        cells[c + 1] !== undefined && !SIGN_WORD.test(cells[c + 1]) && !/:\s*$/.test(cells[c + 1]) ? cells[c + 1] : undefined,
        next && next.length === cells.length && cells.length > 1 ? next[c] : undefined, // the same column on the row below
        next && next.length === 1 && c === cells.length - 1 && !/:/.test(next[0]) && !SIGN_WORD.test(next[0]) ? next[0] : undefined, // the line below
      ];
      if (candidates.some(signedValue)) return "signed";
    }
  }
  return boxes ? "unsigned" : "no_box";
}

export function readDoc(name: string, text: string): Doc & { resident: string | null } {
  const fields = formFields(text);
  const type = classify(name, text);
  return {
    type,
    text,
    fields,
    signature: signatureState(text),
    file: name,
    resident: field(fields, FIELD_LABELS.resident) || residentFromFileName(name),
    worker: field(fields, FIELD_LABELS.worker) || null,
    date: parseDate(field(fields, FIELD_LABELS.sessionDate) ?? field(fields, FIELD_LABELS.completed)),
  };
}

/** "John Smith" → "JS". */
export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).map((w) => w[0]!.toUpperCase()).join("").slice(0, 4) || "?";

/** Groups names that differ only by case/spacing. */
export const residentKey = (name: string) => name.toLowerCase().replace(/[^a-z]+/g, " ").trim();
