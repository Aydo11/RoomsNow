import { A4, PdfDoc, hex, textWidth, wrap } from "../pdf";
import { C, bullets } from "../pro-pack-pdf";
import { DOC_CHECK_TYPES, type ResidentResult, type RunResult } from "./run";
import { DOC_TYPE_LABEL } from "./records";
import type { Finding } from "./checks";
import { readOverview, type AiOverview, type AiReview, type Fix, type RiskLink } from "./ai";
import { AREAS, areaOf, RAG_RULE, scoreOf, workerScore, RAG_ORDER, type Rag, type Score } from "./score";

/**
 * File Audit PDFs, built on demand from a stored run and streamed to the
 * provider. Nothing is kept on RoomsNow: the download is the only copy.
 * Residents appear by initials only.
 *
 * The layout follows a support quality audit: every resident scored 0–4 on
 * five areas (out of 20) with a RAG, each risk on the risk assessment set
 * against what the notes show (Linked / Partly / GAP), how the records were
 * made, a conclusion and dated actions. The master pack covers every worker;
 * each worker gets their own pack with a timeline to the deadline. When AI
 * reading is on, Claude's review fills these; otherwise they're estimated
 * from the rule checks.
 */

type RGB = [number, number, number];
const RED = hex("#B42318"), AMBER = hex("#B54708"), BLUE = hex("#1666AA"), GREEN = hex("#2E9E6B"), GREY = hex("#667085");
const SEV: Record<string, RGB> = { CRITICAL: RED, Critical: RED, HIGH: AMBER, High: AMBER, MEDIUM: BLUE, Medium: BLUE };
const STATUS_COLOUR: Record<string, RGB> = { OK: GREEN, Issues: AMBER, Unreliable: RED, Missing: RED, "N/A": GREY, Copied: RED, "Not done": RED, Unresolved: RED, Gap: RED };
const SEV_LABEL: Record<string, string> = { CRITICAL: "Critical", HIGH: "High", MEDIUM: "Medium", NOTE: "Note" };
const RAG_COLOUR: Record<Rag, RGB> = { RED, AMBER, GREEN };
const RAG_TINT: Record<Rag, RGB> = { RED: hex("#FBE0DD"), AMBER: hex("#FDF0D5"), GREEN: hex("#DCF2E6") };
const LINK_STYLE: Record<string, [RGB, RGB]> = { Linked: [GREEN, RAG_TINT.GREEN], Partly: [AMBER, RAG_TINT.AMBER], GAP: [RED, RAG_TINT.RED] };
const AREA_COLOUR: RGB[] = [hex("#1666AA"), hex("#549DE5"), hex("#2A9D8F"), hex("#E9A23B"), hex("#6E59A5")];

export const TODAYS_RULES = [
  "Do not change or delete any existing entry, and do not change any dates. Systems record when every entry was created, and the council or managing agent can see it.",
  "Anything recorded late is a new note headed LATE ENTRY, with today's date, the date it relates to, the reason it's late and what you're basing it on.",
  "Only record what actually happened. If you can't remember a session, say so to your manager. Don't fill gaps.",
  "Use your own login, never a shared one.",
  "Welfare checks must say what was discussed. Not 'He/She is fine'.",
];

export const BEFORE_SENDING = [
  "Send only records that genuinely exist, as they were made. Never create, backdate or 'tidy' documents to fill gaps.",
  "Never send a note for a session that hasn't happened yet, or one whose date can't be explained.",
  "Where records were written late or need correcting, add a dated manager note that says so. Transparency is far safer than a hidden fix.",
  "Missing documents are completed now, dated today and signed. Say so in the covering note.",
  "Remove other residents' details and any login details before sharing, and keep a copy of exactly what was sent, and when.",
];

/** What a council or managing agent checks in a support file. */
export const COUNCIL_CHECKS = [
  "**Assessed** – a dated, signed risk assessment written about this resident.",
  "**Planned** – support plan goals that come from those risks. The highest scores get the most work.",
  "**Delivered** – regular sessions, written on the day, that work on those risks.",
  "**Outcomes** – what changed: GP named, referral made, budget written, application sent.",
  "**Reviewed** – scores re-checked at 3 months with the resident, and signed.",
];

export const RECORD_RULES = [
  "Never delete, overwrite or backdate. Anything added now is headed **LATE ENTRY** with today's date, your name and the reason.",
  "Never write a note for a session that hasn't happened, and never pre-fill dates, durations or the resident's feedback.",
  "Never use AI tools to write session notes.",
  "Every risk gets a score. Any risk scored 5 or above needs its own risk management plan.",
];

const EVERY_WEEK = [
  "One face-to-face session each week on their highest-scored risk.",
  "Write the note **the same day**: what you did, who was involved, what changed, what happens next. Get it signed.",
  "Every referral, registration or application: save the proof (email, letter, screenshot, reference number) in the resident's folder that day.",
  "If a session doesn't happen, write a missed-contact note that day saying why and what you'll do next.",
];

const USEFUL_NUMBERS = [
  "**Samaritans** (free, 24 hours): 116 123",
  "**NHS 111, option 2**: mental health crisis · **Emergency**: 999",
  "**NHS Talking Therapies**: the resident can self-refer online or through their GP",
  "**Citizens Advice**: benefits, debt and savings advice (0800 144 8848 in England)",
  "**Shelter** housing advice: 0808 800 4444 · **National Domestic Abuse Helpline** (24 hours): 0808 2000 247 · **FRANK** (drugs): 0300 123 6600",
];
const ADVICE: [string, string][] = [
  ["Safety first: ask about suicide directly", "Asking someone whether they have thought about ending their life does not put the idea in their head; it shows you take them seriously. Ask in private, in plain words, write down the answer in their words and tell your manager the same day."],
  ["Stop, then correct, never rewrite", "Old notes stay exactly as they are. If something in them is wrong, add a separate LATE ENTRY underneath: today's date, your name, what is wrong and why. Never re-upload a file over the old one: that wipes the version history the council may ask to see."],
  ["Never copy a note", "If you cover the same topic again, the note must say what was different this time: what they tried since last week, what worked, what didn't, what they said. A copied note counts as no note."],
  ["Work with how the resident takes in information", "Use plain words, short written steps they keep, and ask them to tell you back what they will do. A long video and a long talk are not support on their own."],
  ["Every claim needs a receipt", "If a note says 'checked the claim', 'booked the GP' or 'applied for housing', the proof goes in the file the same day: a screenshot, email, letter or reference number. A note without proof counts as talk only."],
];
const NOTE_TEMPLATE = ["Resident", "Date and duration", "1. Need: which risk or goal (and its score)?", "2. What we did (activity, who was there, in person or by phone)", "3. What came out of it (referral, application, budget or appointment, with the reference number)", "4. What changed for the resident (in their words, and a number if possible)", "Proof saved in the file? (what and where, or why not)", "Journey score 1–10 (last time / today, agreed with the resident)", "Safety or safeguarding concern? (no / yes: told the manager on ___ at ___)", "5. Next step and date", "Resident's comment (their own words, never pre-written)", "Signed: resident and worker"];
const COPY_MATTERS = "When two notes months apart are the same, the council can't tell whether either session happened as written. It puts the whole file in doubt, including the good notes.";
const GOOD_NOTE = "A good note says what you did, who was involved, what changed for the resident and what happens next. It links to a risk or goal, is written on the day, and is signed.";

export const MANAGER_NOTE_TEMPLATE = [
  "MANAGER NOTE – dated [today's date], written by [manager name, role]",
  "Relates to: records for [resident initials / ID] dated [date range].",
  "What was found: [e.g. notes entered 21 days after the sessions they describe].",
  "What we checked: [e.g. fact-finding meeting with [worker] on [date]; resident check by [another worker] on [date]].",
  "What we know happened: [the facts, as confirmed].",
  "What has been done: original records left unchanged; late entries added as new notes marked LATE ENTRY on [date].",
  "Signed: ____________________   Date: ____________",
];

const MANAGER_NOTE_WORDING =
  "“Manager note, [date] ([manager name]). This STAR / these support logs were entered on [date], after the sessions took place. The sessions on [dates] were delivered by [worker] and are evidenced by [diary / text messages / sign-in]. The delay was due to [reason]. We have since introduced same-day recording and weekly manager spot-checks.”";

/* ---------- Text helpers ---------- */

const KEEP = new Set("£•–—‘’“”…·×é→");
/** Characters the built-in PDF font can't draw are swapped for plain ones. */
const clean = (s: string) =>
  [...(s ?? "")].map((ch) => (ch.charCodeAt(0) <= 126 || KEEP.has(ch) ? ch : ch === "½" ? "1/2" : ch === "≥" ? ">=" : ch === "≤" ? "<=" : ch === " " ? " " : ch.normalize("NFKD").replace(/[^\x20-\x7e]/g, "") || "")).join("");

const shortDate = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" });
const fmtDate = (d: Date, withDay = false) =>
  d.toLocaleDateString("en-GB", { ...(withDay ? { weekday: "short" } : {}), day: "numeric", month: withDay ? "short" : "long", year: withDay ? undefined : "numeric", timeZone: "Europe/London" });

/** "Today" / "Within 3 days" → a dated deadline. */
function byWhen(by: string, date: Date) {
  const b = by.toLowerCase();
  const n = /today/.test(b) ? 0 : Number(b.match(/(\d+)/)?.[1] ?? NaN);
  if (Number.isNaN(n)) return clean(by);
  let d = new Date(date.getTime() + n * 86_400_000);
  // Deadlines land on a working day: Saturday and Sunday move back to Friday.
  if (n > 2) d = new Date(d.getTime() - [2, 0, 0, 0, 0, 0, 1][d.getUTCDay()] * 86_400_000);
  return n === 0 ? `Today (${fmtDate(d, true)})` : fmtDate(d, true);
}

/** Days from the report date an action is due ("Today" 0, "Within 3 days" 3); unknown wording sorts last. */
const dueDays = (by: string) => (/today/i.test(by) ? 0 : /this week/i.test(by) ? 5 : Number(by.match(/(\d+)/)?.[1] ?? 99));

/** "04/12/2026" → that day at midday, or null. */
function dmy(s: string | undefined) {
  const m = s?.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? new Date(Date.UTC(+m[3], +m[2] - 1, +m[1], 12)) : null;
}

const firstName = (w: string) => w.trim().split(/\s+/)[0] || w;
const sentence = (s: string) => (s.match(/^.*?[.!?]['’"]?(\s|$)/)?.[0] ?? s).trim();

/* ---------- Layout ---------- */

function newDoc(company: string, title: string, audience: string) {
  return new PdfDoc({ top: 56, bottom: 64, side: 46 }, (d) => {
    d.text(clean(company.toUpperCase()).slice(0, 70), d.margin.side, A4.h - 30, 8, C.soft);
    const tag = `CONFIDENTIAL – ${audience}`;
    d.text(tag, A4.w - d.margin.side - textWidth(tag, 8), A4.h - 30, 8, C.soft);
    d.line(d.margin.side, A4.h - 37, A4.w - d.margin.side, A4.h - 37, C.ink, 0.6);
    d.y = A4.h - 50;
    void title;
  });
}

function finish(doc: PdfDoc) {
  return doc.toBuffer((d, i, total) => {
    const p = `Page ${i + 1} of ${total}`;
    d.text(p, (A4.w - textWidth(p, 7.5)) / 2, 28, 7.5, C.ink);
  });
}

function title(doc: PdfDoc, text: string, sub: string) {
  doc.y -= 8;
  for (const line of wrap(clean(text), doc.width, 20, true)) { doc.y -= 24; doc.text(line, doc.margin.side, doc.y, 20, C.navy, true); }
  doc.y -= 2;
  para(doc, sub, { size: 9, color: C.soft, after: 6 });
}

function section(doc: PdfDoc, text: string) {
  doc.ensure(50);
  doc.y -= 20;
  doc.text(clean(text), doc.margin.side, doc.y, 13, C.navy, true);
  doc.y -= 6;
  doc.line(doc.margin.side, doc.y, A4.w - doc.margin.side, doc.y, C.mist, 1);
  doc.y -= 2;
}

/** A coloured call-out: label in bold, then the text. */
function callout(doc: PdfDoc, label: string, text: string, colour: RGB) {
  const lines = wrap(clean(text), doc.width - 24, 10);
  const h = 22 + lines.length * 14 + 8;
  doc.ensure(h + 6);
  doc.y -= 6;
  doc.rect(doc.margin.side, doc.y - h, doc.width, h, C.paper);
  doc.rect(doc.margin.side, doc.y - h, 4, h, colour);
  doc.text(clean(label), doc.margin.side + 14, doc.y - 16, 10, colour, true);
  lines.forEach((l, i) => doc.text(l, doc.margin.side + 14, doc.y - 32 - i * 14, 10, C.ink));
  doc.y -= h + 4;
}

/* Rich text: **bold** runs inside a line, wrapped by word. */
type Tok = { t: string; b: boolean; sp: boolean };
function tokens(s: string, bold = false): Tok[] {
  const out: Tok[] = [];
  let sp = false;
  clean(s).split("**").forEach((part, i) => {
    for (const m of part.split(/(\s+)/)) {
      if (!m) continue;
      if (/^\s+$/.test(m)) { sp = true; continue; }
      out.push({ t: m, b: bold || i % 2 === 1, sp: sp && out.length > 0 });
      sp = false;
    }
  });
  return out;
}
function richWrap(s: string, width: number, size: number, bold = false): Tok[][] {
  const lines: Tok[][] = [[]];
  let w = 0;
  for (const tk of tokens(s, bold)) {
    const add = (tk.sp ? textWidth(" ", size) : 0) + textWidth(tk.t, size, tk.b);
    const line = lines[lines.length - 1];
    if (line.length && tk.sp && w + add > width) { lines.push([{ ...tk, sp: false }]); w = textWidth(tk.t, size, tk.b); }
    else { line.push(tk); w += add; }
  }
  return lines;
}
function drawRich(doc: PdfDoc, line: Tok[], x: number, y: number, size: number, colour: RGB, italic = false) {
  for (const tk of line) {
    if (tk.sp) x += textWidth(" ", size);
    doc.text(tk.t, x, y, size, colour, tk.b, italic);
    x += textWidth(tk.t, size, tk.b);
  }
}
const richWidth = (line: Tok[], size: number) => line.reduce((n, tk) => n + (tk.sp ? textWidth(" ", size) : 0) + textWidth(tk.t, size, tk.b), 0);

const EDGE = hex("#B9C8DD"), HEAD = hex("#E6ECF4");

type Cell = string | { text: string; colour?: RGB; bold?: boolean; fill?: RGB };
/** A ruled table (light header, grid lines) whose rows grow to fit wrapped text and break cleanly across pages. */
function table(doc: PdfDoc, cols: { label: string; w: number }[], rows: Cell[][], size = 9) {
  const x0 = doc.margin.side;
  const lead = size * 1.35;
  const showHead = cols.some((c) => c.label);
  const grid = (top: number, h: number) => {
    let x = x0;
    for (const c of cols) { doc.line(x, top, x, top - h, EDGE, 0.6); x += c.w; }
    doc.line(x0 + doc.width, top, x0 + doc.width, top - h, EDGE, 0.6);
    doc.line(x0, top - h, x0 + doc.width, top - h, EDGE, 0.6);
  };
  const head = () => {
    if (!showHead) { doc.line(x0, doc.y, x0 + doc.width, doc.y, EDGE, 0.6); return; }
    doc.ensure(40);
    doc.y -= 4;
    doc.rect(x0, doc.y - 18, doc.width, 18, HEAD);
    doc.line(x0, doc.y, x0 + doc.width, doc.y, EDGE, 0.6);
    let x = x0 + 5;
    for (const c of cols) { doc.text(c.label, x, doc.y - 12.5, 8.5, C.ink, true); x += c.w; }
    grid(doc.y, 18);
    doc.y -= 18;
  };
  head();
  for (const row of rows) {
    const cells = row.map((c) => (typeof c === "string" ? { text: c } : c));
    const lines = cells.map((c, i) => richWrap(c.text, cols[i].w - 10, size, c.bold));
    const h = Math.max(1, ...lines.map((l) => l.length)) * lead + 8;
    if (doc.y - h < doc.margin.bottom) { doc.addPage(); head(); }
    let x = x0 + 5;
    cells.forEach((c, i) => { if (c.fill) doc.rect(x0 + cols.slice(0, i).reduce((n, k) => n + k.w, 0), doc.y - h, cols[i].w, h, c.fill); });
    lines.forEach((ls, i) => {
      ls.forEach((line, j) => drawRich(doc, line, x, doc.y - 4 - (j + 1) * lead + (lead - size) / 2, size, cells[i].colour ?? C.ink));
      x += cols[i].w;
    });
    grid(doc.y, h);
    doc.y -= h;
  }
  doc.y -= 4;
}

/** Wrapped rich text flowing down the page. */
function para(doc: PdfDoc, text: string, o: { size?: number; bold?: boolean; italic?: boolean; color?: RGB; after?: number; x?: number; width?: number } = {}) {
  const size = o.size ?? 10, lead = size * 1.4, x = o.x ?? doc.margin.side;
  for (const line of richWrap(text, o.width ?? doc.width - (x - doc.margin.side), size, o.bold)) {
    doc.ensure(lead);
    doc.y -= lead;
    drawRich(doc, line, x, doc.y + (lead - size) / 2, size, o.color ?? C.ink, o.italic);
  }
  doc.y -= o.after ?? 2;
}

/** Draws a ruled frame around whatever `draw` adds, across page breaks. */
function framed(doc: PdfDoc, draw: () => void, pad = 8) {
  doc.y -= 6;
  const startPage = doc.pages.length - 1, top = doc.y;
  doc.y -= pad;
  draw();
  doc.y -= pad - 2;
  const endPage = doc.pages.length - 1, x0 = doc.margin.side, x1 = x0 + doc.width;
  const all = doc.pages;
  for (let p = startPage; p <= endPage; p++) {
    doc.pages = all.slice(0, p + 1);
    const t = p === startPage ? top : A4.h - doc.margin.top + 4;
    const b = p === endPage ? doc.y : doc.margin.bottom - 4;
    doc.line(x0, t, x0, b, EDGE, 0.7);
    doc.line(x1, t, x1, b, EDGE, 0.7);
    if (p === startPage) doc.line(x0, t, x1, t, EDGE, 0.7);
    if (p === endPage) doc.line(x0, b, x1, b, EDGE, 0.7);
  }
  doc.pages = all;
  doc.y -= 4;
}

/* ---------- Content, from AI review or the rule checks ---------- */

const ACTIONS: Record<string, string> = {
  created_before_session: "Fact-finding meeting with the worker about when these notes were written. Don't change the dates.",
  backdated_after_request: "Fact-finding meeting about the records created after the request. Explain in a dated manager note.",
  star_after_request: "Explain the risk assessment update in a dated manager note.",
  edited_after_request: "Check the document's version history and record what changed and why.",
  other_resident: "Check how another resident's details got into this file. Treat as a possible data breach.",
  claim_gap: "Find out whether support happened in the gap. Add LATE ENTRY notes only for contact that really took place.",
  ai_link: "Ask the worker how the note was written. Notes must describe real contact.",
  credentials: "Remove the login details, change the password and log a data breach.",
  star_missing: "Upload the risk assessment / STAR with the notes next time. If there isn't one, complete one this week.",
  star_late: "Record in a manager note why the risk assessment was late.",
  star_overdue: "Review the risk assessment now and set the next review date.",
  star_blank: "Score every area of the STAR.",
  review_early: "Check who completed the review and when. Don't pre-fill future reviews.",
  late_notes: "Stop late write-ups. Anything still missing is added as a LATE ENTRY note.",
  bulk_same_day: "Ask the worker why several notes were written on one day.",
  no_in_person: "Book an in-person support session this week.",
  disclosure_no_action: "Follow up the disclosure: update the risk assessment and make any referral needed.",
  exit_no_date: "Add the leaving date to the exit form.",
  exit_no_hb: "Record that Housing Benefit was told the resident left.",
  shared_login: "Every worker uses their own login from today.",
  dates_out_of_order: "Check the date against the diary or rota. Correct it with a dated manager note; don't overwrite the entry.",
  worker_not_named: "From today, end every note with the worker's name and the date it was written.",
  unassigned: "Fill in 'Assigned To' on new notes.",
  repeated_note: "Write notes that describe what actually happened in each contact.",
  short_notes: "Notes need enough detail: who, what was discussed, what happens next.",
  unsigned: "Get the document signed by the resident and the worker.",
  licence_dates: "Check the licence dates against the move-in date and correct with a dated note.",
  no_phone: "Record and verify the resident's phone number.",
  no_primary_need: "Record the resident's primary support need.",
  many_logins: "Confirm the allocated worker and that every worker uses their own login.",
  ai_records_conflict: "Check the documents against each other and record which is right in a dated manager note.",
  ai_vague_notes: "Notes must say what support was given and what happens next.",
  ai_no_outcomes: "Record outcomes and agreed next steps in each session note.",
  ai_copy_paste: "Ask the worker why notes repeat. Each note must describe that session.",
  ai_risk_not_in_star: "Add the risk to the STAR and plan how it will be managed.",
  ai_missed_disclosure: "Follow up the disclosure now and record what was done.",
  ai_risk_score: "Review the score with the resident and record the reason for it.",
  copied_notes: "Explain in writing what really happened in each copied session. Don't change the old notes; add a LATE ENTRY under each. From today, write every note new, on the day.",
  copied_document: "Redo the assessment or plan with the resident, with today's date, and get it signed by you both. Keep the old one as it is.",
  future_date: "Check the future date against the diary and correct it with a dated note; don't overwrite the document.",
  ra_stale: "Redo the risk assessment with the resident (not a copy), score every risk and sign it together.",
  score_jump: "Record why the score changed, in a dated note or review agreed with the resident.",
};
export const actionFor = (code: string) => ACTIONS[code] ?? "Review this finding and record what was done.";
const MANAGER_CODES = /^(copied_document|created_before_session|backdated_after_request|star_after_request|edited_after_request|other_resident|ai_link|credentials|bulk_same_day|many_logins|ai_records_conflict)$/;

type Row = { severity: string; text: string };
function findingRows(r: ResidentResult): Row[] {
  const rows: Row[] = r.ai?.findings.length
    ? r.ai.findings.map((f) => ({ severity: f.severity, text: f.text }))
    : r.findings.filter((f) => !f.code.startsWith("ai_")).map((f) => ({ severity: SEV_LABEL[f.sev], text: `${f.title}. ${f.detail}${f.evidence ? ` Evidence: '${f.evidence}'` : ""}` }));
  // AI-flagged extras the review itself didn't already list.
  if (!r.ai?.findings.length) for (const f of r.findings.filter((x) => x.code.startsWith("ai_"))) rows.push({ severity: SEV_LABEL[f.sev], text: `${f.title}. ${f.detail}` });
  return rows;
}

function headline(r: ResidentResult) {
  if (r.ai?.headline) return r.ai.headline;
  const top = r.findings.filter((f) => !f.code.startsWith("ai_")).slice(0, 3);
  if (!top.length) return "No problems found by the automatic checks. Read a sample of notes before sending.";
  return top.map((f) => `${f.title}: ${sentence(f.detail)}`).join(" ");
}
export const mainIssue = (r: ResidentResult) => clean(r.ai?.headline ? sentence(r.ai.headline) : r.findings[0] ? `${r.findings[0].title}. ${sentence(r.findings[0].detail)}` : "No issues found.");

type Action = { action: string; owner: string; by: string };
function actions(r: ResidentResult): Action[] {
  if (r.ai?.actions.length) return r.ai.actions;
  const seen = new Set<string>();
  const out: Action[] = [];
  for (const f of r.findings) {
    const a = actionFor(f.code);
    if (seen.has(a)) continue;
    seen.add(a);
    out.push({ action: a, owner: MANAGER_CODES.test(f.code) ? "Manager" : r.worker, by: f.sev === "CRITICAL" ? "Today" : f.sev === "HIGH" ? "Within 3 days" : "Within 5 days" });
  }
  return out;
}

const DOC_CODES: Record<string, RegExp> = {
  SESSION_NOTE: /^(copied_notes|created_before_session|backdated_after_request|late_notes|bulk_same_day|no_in_person|repeated_note|short_notes|shared_login|unassigned|claim_gap|ai_link|other_resident|disclosure_no_action|many_logins)$/,
  RISK_ASSESSMENT: /^(star_\w+|review_early|copied_document|ra_stale|score_jump|future_date)$/,
  SUPPORT_PLAN: /^(unsigned|copied_document|future_date)$/,
  NEEDS_ASSESSMENT: /^(no_phone|no_primary_need)$/,
  LICENCE: /^(licence_dates|unsigned)$/,
};
function documents(r: ResidentResult): { doc: string; status: string; found: string }[] {
  if (r.ai?.documents.length) return r.ai.documents;
  return DOC_CHECK_TYPES.map((k) => {
    const related = r.findings.filter((f) => DOC_CODES[k]?.test(f.code));
    const status = r.docCheck[k];
    return {
      doc: k === "SESSION_NOTE" ? "Support notes / logs" : DOC_TYPE_LABEL[k],
      status,
      found: status === "Missing" ? "Not uploaded with this check." : related.length ? related.map((f) => sentence(f.detail)).join(" ") : "No problems found by the automatic checks.",
    };
  });
}

function conversations(r: ResidentResult) {
  if (r.ai?.conversations.length) return r.ai.conversations;
  const serious = r.findings.filter((f) => f.sev !== "MEDIUM" && !f.code.startsWith("ai_")).slice(0, 6);
  return [
    {
      with: `${r.worker} – fact-finding (recorded)`,
      why: "Establish what actually happened and when.",
      questions: serious.length ? serious.map((f) => `${f.title}: what happened here? (${sentence(f.detail)})`) : ["Talk through a sample of recent sessions: what was done and what happens next."],
      record: "A signed meeting record, kept on file.",
    },
    {
      with: `${r.initials} – support check (by a different worker)`,
      why: "Hear the resident's account and check their wellbeing.",
      questions: ["Who is your support worker? How often do you see them, and for how long?", "What have you worked on together recently?", "Is there anything you need help with that you're not getting?", "Did you sign your licence and support plan? Do you have copies?"],
      record: "Their answers, the date and who visited. Make referrals if needed.",
    },
  ];
}

function findingsTable(doc: PdfDoc, rows: Row[]) {
  if (!rows.length) { para(doc, "No issues found.", { color: C.soft }); return; }
  table(doc, [{ label: "#", w: 22 }, { label: "Severity", w: 58 }, { label: "Finding", w: doc.width - 80 }], rows.map((f, i) => [String(i + 1), { text: f.severity, colour: SEV[f.severity] ?? C.ink, bold: true }, f.text]));
}


/* ---------- Score blocks ---------- */

function heading(doc: PdfDoc, text: string, colour: RGB = C.navy) {
  // Room for the heading and the first rows under it, so it never sits alone at the foot of a page.
  doc.ensure(70);
  doc.y -= 16;
  doc.text(clean(text), doc.margin.side, doc.y, 11, colour, true);
  doc.y -= 4;
}

/** A coloured bar across the page: "Overall: AMBER · average 11.0/20". */
function bar(doc: PdfDoc, text: string, colour: RGB) {
  doc.ensure(40);
  doc.y -= 8;
  doc.rect(doc.margin.side, doc.y - 24, doc.width, 24, colour);
  doc.text(clean(text), doc.margin.side + 10, doc.y - 16.5, 13, C.white, true);
  doc.y -= 28;
}

const centre = (doc: PdfDoc, t: string, x: number, w: number, y: number, size: number, colour: RGB, bold = false) => doc.text(t, x + (w - textWidth(t, size, bold)) / 2, y, size, colour, bold);

/** Five area scores and the total, in a row of boxes. */
function scoreCard(doc: PdfDoc, s: Score) {
  const h = 46, w = doc.width / 6, x0 = doc.margin.side;
  doc.ensure(h + 10);
  doc.y -= 4;
  doc.rect(x0, doc.y - h, doc.width, h, C.white, C.mist);
  AREAS.forEach((a, i) => {
    const x = x0 + i * w;
    if (i) doc.line(x, doc.y - h + 6, x, doc.y - 6, C.mist);
    centre(doc, a.label, x, w, doc.y - 13, 7.5, C.soft);
    centre(doc, `${s.areas[a.key]}/4`, x, w, doc.y - 32, 14, C.navy, true);
  });
  const x = x0 + 5 * w;
  doc.rect(x, doc.y - h, w, h, RAG_TINT[s.rag]);
  centre(doc, "Total", x, w, doc.y - 12, 7.5, C.soft);
  centre(doc, `${s.total}/20`, x, w, doc.y - 28, 14, RAG_COLOUR[s.rag], true);
  centre(doc, s.rag, x, w, doc.y - 40, 8, RAG_COLOUR[s.rag], true);
  doc.y -= h + 4;
}

const AREA_KEY = () => [{ label: "Area", w: 78 }, { label: "0", w: 120 }, { label: "2", w: 140 }, { label: "4", w: 0 }];
function scoringKey(doc: PdfDoc) {
  doc.ensure(200);
  framed(doc, () => {
    para(doc, "**How the score works (out of 20)** – each resident is scored 0–4 on five areas:", { size: 9.5, x: doc.margin.side + 9, after: 0 });
    const side = doc.margin.side;
    // The table sits inside the frame, 9pt in from each side.
    (doc.margin as { side: number }).side = side + 9;
    const cols = AREA_KEY();
    cols[3].w = doc.width - 338;
    table(doc, cols, AREAS.map((a) => [{ text: a.label, bold: true }, a.zero, a.two, a.four]), 8.5);
    para(doc, RAG_RULE.replace(/^RAG:/, "**RAG:**"), { size: 9, after: 0 });
    (doc.margin as { side: number }).side = side;
  });
}

/* ---------- Outcome-based support ---------- */

const JOURNEY = "**The journey scale used in each outcomes plan** (1–10, based on the Outcomes Star): **1–2** stuck, not accepting help · **3–4** accepting help · **5–6** believing things can change, taking part · **7–8** learning to do it themselves · **9–10** self-reliant.";
const NOTE_ORDER = "**Write every note in this order:** 1. Need (which risk and score) · 2. What we did (activity) · 3. What came out of it (output, with the proof saved) · 4. What changed for the resident (outcome, in their words and in numbers) · 5. Next step and date.";
const FLOW_STYLE: { title: string; fill: RGB; edge: RGB; ink: RGB }[] = [
  { title: "1. NEED", fill: hex("#EEF2F7"), edge: hex("#9AAAC0"), ink: C.ink },
  { title: "2. ACTIVITY", fill: hex("#EEF2F7"), edge: hex("#9AAAC0"), ink: C.ink },
  { title: "3. OUTPUT", fill: hex("#FFF4D9"), edge: hex("#E0A33A"), ink: C.ink },
  { title: "4. OUTCOME", fill: hex("#E3F2E6"), edge: hex("#3C8C56"), ink: hex("#2E7D4A") },
];
const FLOW_EXAMPLE = ["Money scored 7: £57 a week, behind on service charge", "Session: income check, Pension Credit claim made together", "Claim reference saved in the file (proof it happened)", "Income up £X a week, arrears cleared, risk re-scored from 7 to 4"];

/** A concrete next outcome step and the proof to keep, by risk area, for when Claude didn't give one. First match wins. */
const STEP_LIBRARY: [RegExp, string, string][] = [
  [/self.?harm|suicid|risk to self/i, "Safety plan written with the resident and shared with their GP", "the signed safety plan"],
  [/money|debt|arrears|benefit|income|budget|financ/i, "Income check done and any missing benefit claimed together; a written budget agreed", "the claim reference and signed budget"],
  [/mental|mood|anxiety|depress|wellbeing/i, "GP appointment booked or a talking therapies referral made together", "the appointment letter or referral confirmation"],
  [/substance|drug|alcohol|cannabis|drink|gambl/i, "Referral to the local drug and alcohol service made together", "the referral confirmation and first appointment date"],
  [/physical|health|gp|medic|dental/i, "Registered with a GP, or the overdue appointment booked together", "the surgery name and appointment date"],
  [/hous|tenan|move|accommodation|homeless/i, "Housing register application made or updated together", "the application reference and band"],
  [/employ|work|training|education|skills|volunteer/i, "Referral to an employment or training service made together", "the referral confirmation or course start date"],
  [/offend|probation|crime|police|court/i, "Probation contact agreed and appointments recorded", "the probation officer's name and next appointment"],
  [/social|isolat|family|relationship|community|loneli/i, "One community group or activity chosen and attended together", "the group name and date attended"],
  [/self.?care|daily living|cook|clean|hygiene|living skills/i, "Weekly living-skills session with a checklist the resident signs", "the signed checklist"],
];

type Outcome = { area: string; score: string; verdict: string; link: RiskLink; now: number; target: number; next: string; proof: string; by: string };
const LINK_ORDER: Record<RiskLink, number> = { GAP: 0, Partly: 1, Linked: 2 };
/** The current score: the last of a history like "8, 9, 8, 7", else the first number. */
const riskNum = (s: string) => Number(s.match(/^\s*\d+(?:\s*[,→]\s*\d+)*/)?.[0].match(/\d+/g)?.pop() ?? 0);
/** Each risk as an outcome to reach: where they are, the target, the next concrete step, the proof and a date. Gaps and the highest scores first. */
export function outcomeSteps(r: ResidentResult): Outcome[] {
  return (r.ai?.riskReview ?? []).map((x) => {
    const link = x.link ?? "Partly";
    const lib = STEP_LIBRARY.find(([re]) => re.test(x.area));
    const next = x.next || (link === "Linked" ? "Keep going and record the result, with the resident's own words, at the next review" : lib?.[1] ?? `Agree one concrete step on ${x.area.toLowerCase()} with the resident (a referral, application or registration) and do it together`);
    return { area: x.area, score: x.score, verdict: x.verdict, link, ...stepsFor(x), next, proof: x.proof || lib?.[2] || "the reference, letter or screenshot", by: link === "GAP" ? "Within 3 days" : link === "Partly" ? "Within 5 days" : "Within 10 days" };
  }).sort((a, b) => LINK_ORDER[a.link] - LINK_ORDER[b.link] || riskNum(b.score) - riskNum(a.score));
}
const outcomeText = (o: Outcome) => `**${o.area}${o.score ? ` (${o.score})` : ""}:** ${o.next.replace(/\.$/, "")}. Save ${o.proof.replace(/\.$/, "")}.`;

/** What "outcome-based" means: the need → activity → output → outcome chain, with the journey scale and note order. */
function outcomeBased(doc: PdfDoc, requester: string, residents: ResidentResult[]) {
  doc.ensure(240);
  heading(doc, "What \"outcome-based\" means");
  doc.y -= 4;
  para(doc, `${requester} are not checking that a session took place. They are checking that the resident's life **changed** because of the support. Every note should finish with a result you can prove.`, { size: 9.5, after: 8 });
  // Built from the highest open risk in these files, so the example is this team's own; the fixed example otherwise.
  const pick = residents.flatMap((r) => outcomeSteps(r).filter((o) => o.link !== "Linked").map((o) => ({ r, o }))).sort((a, b) => LINK_ORDER[a.o.link] - LINK_ORDER[b.o.link] || riskNum(b.o.score) - riskNum(a.o.score))[0];
  const bodies = pick
    ? [`${pick.o.area}${pick.o.score ? ` scored ${pick.o.score}` : ""}: ${sentence(pick.o.verdict)}`, `Session: ${pick.o.next}`, `${pick.o.proof.replace(/^the /, "").replace(/^./, (c) => c.toUpperCase())} saved in the file (proof it happened)`, `Moves from ${pick.o.now} to ${pick.o.target} on the journey scale; risk re-scored lower at the review`]
    : FLOW_EXAMPLE;
  if (pick) para(doc, `**Example from this audit – ${pick.r.initials}, ${pick.o.area}:**`, { size: 8.5, after: 3 });
  const gap = 14, w = (doc.width - gap * 3) / 4, x0 = doc.margin.side, top = doc.y;
  const lines = bodies.map((b) => {
    const ls = wrap(clean(b), w - 12, 7.5);
    return ls.length > 5 ? [...ls.slice(0, 4), `${ls[4].replace(/\s*\S*$/, "")}…`] : ls;
  });
  const h = 26 + Math.max(...lines.map((l) => l.length)) * 9.5;
  FLOW_STYLE.forEach((f, i) => {
    const x = x0 + i * (w + gap);
    doc.rect(x, top - h, w, h, f.fill, f.edge);
    centre(doc, f.title, x, w, top - 12, 8, f.ink, true);
    lines[i].forEach((l, j) => centre(doc, l, x, w, top - 24 - j * 9.5, 7.5, C.ink));
    if (i < 3) {
      const ax = x + w + 2, ay = top - h / 2;
      doc.line(ax, ay, ax + gap - 4, ay, GREY, 0.8);
      doc.line(ax + gap - 7, ay + 2.5, ax + gap - 4, ay, GREY, 0.8);
      doc.line(ax + gap - 7, ay - 2.5, ax + gap - 4, ay, GREY, 0.8);
    }
  });
  doc.y = top - h - 2;
  const talk = residents.filter((r) => scoreOf(r).areas.outcomes <= 2).length;
  if (talk) para(doc, `${talk * 2 > residents.length ? "Most" : "Some"} notes in this audit stop at step 2 ("we discussed…", "signposted to…"). ${requester} need steps 3 and 4.`, { size: 7.5, color: RED, after: 0 });
  para(doc, "Re-score the risk with the resident at each review. A score that goes down, with proof, is the strongest evidence of outcome-based support.", { size: 7.5, color: C.soft, after: 6 });
  noteBox(doc, JOURNEY, () => journeyLegend(doc, doc.margin.side + 9));
  noteBox(doc, NOTE_ORDER);
}

/** "● = now · ● = target" with drawn dots (the PDF font has no ●). */
function journeyLegend(doc: PdfDoc, x: number) {
  const parts: [RGB, string][] = [[RED, "= where the file shows them now (auditor's estimate, so agree the real score with the resident at your next session)"], [GREEN, "= realistic target by the 3-month review"]];
  for (const [c, t] of parts) {
    richWrap(t, doc.width - (x - doc.margin.side) - 22, 9.5).forEach((line, j) => {
      doc.y -= 13.3;
      if (!j) doc.circle(x + 4, doc.y + 6.3, 3.4, c);
      drawRich(doc, line, x + 12, doc.y + 3, 9.5, C.ink);
    });
  }
}

/** Where the file shows a resident now on the 1–10 scale, and a realistic target: Claude's read, else estimated from the link. */
const ESTIMATE: Record<string, [number, number]> = { GAP: [2, 4], Partly: [3, 5], Linked: [5, 7] };
function stepsFor(x: AiReview["riskReview"][number]) {
  if (x.now && x.target) return { now: x.now, target: Math.max(x.now, x.target) };
  const [now, target] = ESTIMATE[x.link ?? "Partly"];
  return { now, target };
}

/** Each risk on a 1–10 track (red dot now, green dot target), with the next outcome step, the proof to keep and a date. */
function outcomesPlan(doc: PdfDoc, r: ResidentResult, date: Date) {
  const steps = outcomeSteps(r).slice(0, 8);
  if (!steps.length) return;
  heading(doc, `Outcomes plan – where ${r.initials} is now, the target and the next step`);
  const x0 = doc.margin.side, label = 150, tx = x0 + label + 10, tw = doc.width - label - 60;
  const at = (n: number) => tx + ((n - 1) / 9) * tw;
  doc.ensure(30);
  doc.y -= 10;
  for (let n = 1; n <= 10; n++) centre(doc, String(n), at(n) - 8, 16, doc.y, 7, C.faint);
  for (const o of steps) {
    const lines = wrap(clean(`${o.area}${o.score ? ` (${o.score})` : ""}`), label, 8.5).slice(0, 2);
    const note = richWrap(`**Next:** ${o.next.replace(/\.$/, "")} · **Save:** ${o.proof} · **By ${byWhen(o.by, date)}**`, tw + 50, 7.5);
    doc.ensure(22 + note.length * 9.5);
    doc.y -= 14;
    const cy = doc.y + 3;
    lines.forEach((l, i) => doc.text(l, x0, doc.y - i * 10, 8.5, C.ink, !i));
    doc.line(tx, cy, tx + tw, cy, C.mist, 2.5);
    for (let n = 1; n <= 10; n++) doc.line(at(n), cy - 2.5, at(n), cy + 2.5, C.mist, 0.6);
    if (o.target > o.now) doc.line(at(o.now), cy, at(o.target), cy, hex("#9FD4B4"), 2.5);
    doc.circle(at(o.target), cy, 4, GREEN);
    doc.circle(at(o.now), cy, 4, RED);
    doc.text(`${o.now} to ${o.target}`, tx + tw + 10, cy - 3, 8.5, C.soft, true);
    note.forEach((l, j) => drawRich(doc, l, tx, doc.y - 11 - j * 9.5, 7.5, o.link === "Linked" ? C.soft : C.ink));
    doc.y -= Math.max(lines.length * 10, 6 + note.length * 9.5) + 2;
  }
  doc.y -= 6;
}

function linkKey(doc: PdfDoc) {
  doc.ensure(22);
  doc.y -= 14;
  let x = doc.margin.side;
  doc.text("Link key:", x, doc.y, 9, C.navy, true);
  x += 50;
  for (const [k, t] of [["Linked", "support matches the risk and shows a result"], ["Partly", "talked about, no result"], ["GAP", "no support for that risk"]] as const) {
    const w = textWidth(k, 8.5, true) + 10;
    doc.rect(x, doc.y - 3.5, w, 13, LINK_STYLE[k][1]);
    doc.text(k, x + 5, doc.y, 8.5, LINK_STYLE[k][0], true);
    x += w + 4;
    doc.text(t, x, doc.y, 8.5, C.soft);
    x += textWidth(t, 8.5) + 12;
  }
  doc.y -= 6;
}

/** A ruled box: a bold title, then bullet points (rich text). */
function box(doc: PdfDoc, label: string, lines: string[]) {
  doc.ensure(60);
  framed(doc, () => {
    para(doc, label, { size: 9.5, bold: true, x: doc.margin.side + 9, width: doc.width - 18, after: 1 });
    for (const l of lines) {
      richWrap(l, doc.width - 40, 9.5).forEach((line, j) => {
        doc.ensure(13.5);
        doc.y -= 13.2;
        if (!j) doc.text("•", doc.margin.side + 15, doc.y + 3, 9.5, C.ink, true);
        drawRich(doc, line, doc.margin.side + 26, doc.y + 3, 9.5, C.ink);
      });
    }
  });
}

/** A ruled box holding one rich paragraph, e.g. "**Write every note in this order:** …". */
function noteBox(doc: PdfDoc, text: string, after?: () => void) {
  doc.ensure(50);
  framed(doc, () => { para(doc, text, { size: 9.5, x: doc.margin.side + 9, width: doc.width - 18, after: 0 }); after?.(); }, 6);
}

/** How the records were made: Claude's read, or the rule checks about timing and signing. */
const RECORD_CODES = /^(copied_notes|copied_document|future_date|backdated_after_request|created_before_session|late_notes|bulk_same_day|ai_link|other_resident|shared_login|unsigned|dates_out_of_order|worker_not_named|repeated_note|ai_copy_paste)$/;
function records(r: ResidentResult) {
  if (r.ai?.records) return r.ai.records;
  const hits = r.findings.filter((f) => RECORD_CODES.test(f.code)).slice(0, 3);
  return hits.length ? hits.map((f) => sentence(f.detail)).join(" ") : "The automatic checks found no problems with when or how the notes were made.";
}

const conclusion = (r: ResidentResult) => r.ai?.conclusion || headline(r);

/** One resident: score card, risks against support, records, conclusion and dated actions. */
function residentBlock(doc: PdfDoc, r: ResidentResult, o: { date: Date; actionsTitle?: string; worker?: boolean }) {
  const s = scoreOf(r);
  doc.ensure(150);
  doc.y -= 10;
  doc.rect(doc.margin.side, doc.y - 22, doc.width, 22, C.paper);
  doc.rect(doc.margin.side, doc.y - 22, 4, 22, RAG_COLOUR[s.rag]);
  const head = clean(`${r.initials} · ${s.rag} · ${s.total}/20 · ${r.worker}${r.movedIn ? ` · from ${r.movedIn}` : ""} · ${r.notes} notes`);
  doc.text(head.slice(0, 95), doc.margin.side + 12, doc.y - 15, 11, C.navy, true);
  doc.y -= 24;
  scoreCard(doc, s);
  if (s.autoRed) para(doc, `Automatic RED: ${s.autoRed}`, { size: 9.5, bold: true, color: RED, after: 2 });
  if (r.ai?.profile) para(doc, `**Who ${r.initials} is:** ${r.ai.profile}`, { size: 9.5, after: 4 });
  if (s.estimated) para(doc, "Scores estimated from the automatic checks. An AI read (Mild or Intense audit) scores every area from the notes themselves.", { size: 8, color: C.faint });
  part(doc, "Part 1 · Audit of the support work", "What the file shows, with the evidence");
  scoreEvidence(doc, r, s);
  if (r.ai?.read) para(doc, r.ai.read.notes >= r.ai.read.of ? `Claude read all ${r.ai.read.of} notes in full. The contact record and rule checks cover every note.` : `Claude read the newest ${r.ai.read.notes} of ${r.ai.read.of} notes in full; the older ones were too many for one read. The contact record, quarterly counts and rule checks still cover every note.`, { size: 8.5, color: r.ai.read.notes >= r.ai.read.of ? C.soft : AMBER, after: 0 });
  if (r.contact) contactChart(doc, r.contact);
  quarterReview(doc, r);

  const risks = r.ai?.riskReview ?? [];
  if (risks.length) {
    heading(doc, "Risk assessment vs support delivered");
    table(doc, [{ label: "Risk (score)", w: 140 }, { label: "What the notes show", w: doc.width - 200 }, { label: "Link", w: 60 }], risks.map((x) => {
      const link = x.link ?? "Partly";
      return [`${x.area}${x.score ? ` (${x.score})` : ""}`, x.verdict, { text: link, bold: true, colour: LINK_STYLE[link][0], fill: LINK_STYLE[link][1] }];
    }));
  }
  heading(doc, "What we checked, and what we found");
  table(doc, [{ label: "Record", w: 120 }, { label: "Verdict", w: 70 }, { label: "What it shows", w: doc.width - 190 }], documents(r).map((d) => [{ text: d.doc, bold: true }, { text: d.status, colour: STATUS_COLOUR[d.status] ?? C.ink, bold: true }, d.found]), 8.5);
  heading(doc, "What we found");
  findingsTable(doc, findingRows(r));
  doc.y -= 2;
  para(doc, `Records: ${records(r)}`, { size: 9.5, after: 2 });
  if (r.findings.some((f) => f.code === "copied_notes" || f.code === "copied_document") || r.ai?.documents.some((d) => d.status === "Copied")) noteBox(doc, `**Why copying matters so much:** ${COPY_MATTERS}`);
  callout(doc, "Conclusion", conclusion(r), RAG_COLOUR[s.rag]);

  part(doc, `Part 2 · Action plan for ${r.initials}`, "What must change for the resident, and what must be fixed in the file");
  outcomesPlan(doc, r, o.date);
  beforeAfter(doc, r);

  // The worker pack lists every action once, in date order, at the end.
  if (o.worker) return s;
  heading(doc, o.actionsTitle ?? "Actions");
  // Outcome actions first: what must change for the resident, then the record fixes.
  const list = [...outcomeSteps(r).filter((x) => x.link !== "Linked").map((x) => ({ action: outcomeText(x), owner: r.worker, by: x.by })), ...actions(r)];
  if (!list.length) para(doc, "No actions. Keep to the weekly routine.", { size: 9.5, color: C.soft });
  else table(doc, [{ label: "Action", w: doc.width - 200 }, { label: "Who", w: 90 }, { label: "By", w: 110 }], list.map((a) => [a.action, a.owner, byWhen(a.by, o.date)]));
  return s;
}

/** Weak notes from this file next to the same session written outcome-first. */
function beforeAfter(doc: PdfDoc, r: ResidentResult) {
  for (const x of r.ai?.rewrites ?? []) {
    heading(doc, `Before and after: a note for ${r.initials}${x.risk ? ` (${x.risk}${x.date ? `, ${x.date}` : ""})` : x.date ? ` (${x.date})` : ""}`);
    table(doc, [{ label: "What the council sees now (not enough)", w: doc.width * 0.42 }, { label: "What they need (outcome-based)", w: doc.width * 0.58 }], [[{ text: x.before, colour: C.soft }, x.after]], 8.5);
  }
  if (r.ai?.rewrites?.length) para(doc, "The details in [square brackets] are placeholders. Write only what really happened.", { size: 8, italic: true, color: C.soft });
}

/* ---------- The support work, in depth ---------- */

/** A labelled divider between the audit and the action plan in a resident's section. */
function part(doc: PdfDoc, label: string, sub: string) {
  doc.ensure(90);
  doc.y -= 14;
  doc.line(doc.margin.side, doc.y, doc.margin.side + doc.width, doc.y, C.navy, 1.2);
  doc.y -= 13;
  doc.text(clean(label.toUpperCase()), doc.margin.side, doc.y, 9, C.navy, true);
  doc.text(clean(sub), doc.margin.side + textWidth(clean(label.toUpperCase()), 9, true) + 10, doc.y, 8.5, C.soft);
  doc.y -= 2;
}

/** Area | Score | Evidence: Claude's reason for each score, else the rule findings that took points off. */
function scoreEvidence(doc: PdfDoc, r: ResidentResult, s: Score) {
  const rows = AREAS.map((a) => {
    const why = r.ai?.scoreReasons?.[a.key] || r.findings.filter((f) => areaOf(f.code) === a.key).map((f) => `${f.title}.`).join(" ") || (s.areas[a.key] === 4 ? a.four : "No problem found by the automatic checks; read a sample of notes to confirm.");
    const rag: Rag = s.areas[a.key] >= 3 ? "GREEN" : s.areas[a.key] >= 2 ? "AMBER" : "RED";
    return [{ text: a.label, bold: true }, { text: `${s.areas[a.key]}/4`, bold: true, colour: RAG_COLOUR[rag], fill: RAG_TINT[rag] }, why];
  });
  heading(doc, "Why these scores");
  table(doc, [{ label: "Area", w: 100 }, { label: "Score", w: 44 }, { label: "Evidence", w: doc.width - 144 }], rows, 8.5);
}

const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "–");
/** Sessions per week as stacked bars (face to face / other), empty weeks marked red, and the key figures. */
function contactChart(doc: PdfDoc, c: NonNullable<ResidentResult["contact"]>) {
  heading(doc, "Contact record – sessions each week");
  const x0 = doc.margin.side, chartH = 46, n = c.weeks.length, colW = doc.width / Math.max(n, 1);
  const max = Math.max(2, ...c.weeks.map((w) => w.f2f + w.other));
  doc.ensure(chartH + 60);
  doc.y -= 6;
  const base = doc.y - chartH;
  doc.line(x0, base, x0 + doc.width, base, C.mist, 0.6);
  doc.line(x0, base + chartH * (1 / max), x0 + doc.width, base + chartH * (1 / max), hex("#EEF2F7"), 0.5);
  c.weeks.forEach((w, i) => {
    const x = x0 + i * colW + colW * 0.2, bw = colW * 0.6;
    const hf = (w.f2f / max) * chartH, ho = (w.other / max) * chartH;
    if (hf) doc.rect(x, base, bw, hf, hex("#2E7D4A"));
    if (ho) doc.rect(x, base + hf, bw, ho, hex("#9AAAC0"));
    if (!w.f2f && !w.other) { doc.rect(x, base, bw, 3, RED); centre(doc, "none", x0 + i * colW, colW, base + 6, 6.5, RED, true); }
    else centre(doc, String(w.f2f + w.other), x0 + i * colW, colW, base + hf + ho + 3, 7, C.soft, true);
    centre(doc, w.start, x0 + i * colW, colW, base - 10, 6.5, C.soft);
  });
  doc.y = base - 22;
  doc.rect(x0, doc.y + 1, 7, 7, hex("#2E7D4A")); doc.text("Face to face", x0 + 10, doc.y + 1.5, 7.5, C.soft);
  doc.rect(x0 + 70, doc.y + 1, 7, 7, hex("#9AAAC0")); doc.text("Phone, text or other", x0 + 80, doc.y + 1.5, 7.5, C.soft);
  doc.rect(x0 + 170, doc.y + 3, 7, 3, RED); doc.text("No contact recorded that week (week starting shown below each bar)", x0 + 180, doc.y + 1.5, 7.5, C.soft);
  doc.y -= 4;
  table(doc, [{ label: "Sessions", w: doc.width / 5 }, { label: "Face to face", w: doc.width / 5 }, { label: "Longest gap", w: doc.width / 5 }, { label: "Written same day", w: doc.width / 5 }, { label: "Typical delay", w: doc.width / 5 }],
    [[{ text: String(c.sessions), bold: true }, { text: `${c.f2f} (${pct(c.f2f, c.sessions)})`, bold: true }, { text: `${c.longestGap} days${c.gapFrom ? ` from ${c.gapFrom}` : ""}`, bold: true, colour: c.longestGap > 14 ? RED : C.ink }, { text: `${c.sameDay} of ${c.dated} (${pct(c.sameDay, c.dated)})`, bold: true, colour: c.dated && c.sameDay / c.dated < 0.7 ? AMBER : C.ink }, { text: `${c.medianLate} day${c.medianLate === 1 ? "" : "s"}`, bold: true, colour: c.medianLate > 2 ? AMBER : C.ink }]], 8.5);
}

/** Q1–Q4… of the stay: counts from every note, and Claude's read of what happened and what changed. */
function quarterReview(doc: PdfDoc, r: ResidentResult) {
  const qs = r.contact?.quarters ?? [];
  if (!qs.length) return;
  heading(doc, `3-monthly review – ${qs.length === 1 ? "Q1" : `Q1 to Q${qs.length}`} from the start of the stay`);
  const ai = new Map((r.ai?.quarters ?? []).map((q) => [q.quarter.toUpperCase(), q]));
  table(doc, [{ label: "Quarter", w: 70 }, { label: "Sessions", w: 50 }, { label: "Same day", w: 50 }, { label: "Gap", w: 50 }, { label: "Results", w: 52 }, { label: "What happened, and what changed", w: doc.width - 314 }, { label: "RAG", w: 46 }],
    qs.map((q) => {
      const a = ai.get(q.label);
      const rag: Rag = a?.rag ?? (q.sessions >= 10 && q.longestGap <= 14 && (!q.dated || q.sameDay / q.dated >= 0.7) ? "GREEN" : q.sessions >= 6 ? "AMBER" : "RED");
      const text = a ? `${a.summary}${a.results ? ` **Results:** ${a.results}` : ""}` : `${q.sessions} session${q.sessions === 1 ? "" : "s"}, ${q.f2f} face to face. ${q.sessions ? `${q.sameDay} of ${q.dated} notes written the same day.` : "No support recorded."} Read with an AI audit (Mild or Intense) for what was worked on and what changed.`;
      return [{ text: `**${q.label}**\n${q.from.slice(0, 5)} – ${q.to.slice(0, 5)}${q.to.slice(5)}` }, `${q.sessions} (${q.f2f} F2F)`, pct(q.sameDay, q.dated), { text: `${q.longestGap} days`, colour: q.longestGap > 14 ? RED : C.ink, bold: q.longestGap > 14 }, a?.reached !== undefined ? { text: `${a.reached} of ${q.sessions}`, bold: true, colour: q.sessions && a.reached * 2 < q.sessions ? RED : GREEN } : "–", text, { text: rag, bold: true, colour: RAG_COLOUR[rag], fill: RAG_TINT[rag] }];
    }), 8);
}

/** The file is ready to send when every risk has a dated result and the basics are done. */
function readyList(r: ResidentResult, signOff: string) {
  return [
    ...(r.ai?.riskReview ?? []).map((x) => (x.link === "Linked" ? `${x.area} – keep the proof (letter, screenshot or reference) in the file` : `${x.area}${x.score ? ` (${x.score})` : ""} – a dated note showing what was done and the result (name, date, reference)`)),
    "Risk assessment – every risk scored and described, a specific plan for every 5+, signed and dated with the resident",
    "Late entries – anything added now is headed LATE ENTRY with today's date, your name and the reason",
    `Signed off – ${signOff}`,
  ].map((t) => `[  ]  ${t}`);
}

function ctxLine(run: RunResult, date: Date, due?: string) {
  const c = run.context ?? {};
  return [c.requestedBy ? `${c.requestedBy} request${c.requestDate ? ` of ${c.requestDate}` : ""}` : c.requestDate ? `Records requested ${c.requestDate}` : "File check", `Audited ${fmtDate(date, true)} ${date.getUTCFullYear()}`, due ?? (c.dueBy ? `Due: ${c.dueBy}` : null), "read-only, no records changed"].filter(Boolean).join(" · ");
}

const who = (run: RunResult) => run.context?.requestedBy?.trim() || "The council";
const intro = (run: RunResult) => `${who(run)} will check whether the support each resident received matched the risks on their risk assessment. This audit scores each file out of 20, puts each risk next to what the notes actually show, gives a conclusion, and lists what must be done and by when.`;

export const masterFileName = (company: string, date: Date) => `00 MASTER - ${company.slice(0, 40)} Support Audit - All Workers - ${shortDate(date)}.pdf`;
export const residentFileName = (r: ResidentResult, company: string, date: Date) => `${scoreOf(r).rag} - ${company.slice(0, 40)} Support Audit - ${r.initials} - ${shortDate(date)}.pdf`;

/* ---------- Master pack (all workers) ---------- */

export function managerSummaryPdf(run: RunResult, o: { company: string; date: Date; aiSummary?: string | null; overview?: AiOverview | null; changes?: { initials: string; was: string | null; now: string; fixed: number; added: number }[] }) {
  const doc = newDoc(o.company, "summary", "MANAGEMENT");
  const r = run.residents;
  title(doc, "Support Quality Audit", `${r.length} resident${r.length === 1 ? "" : "s"} · ${ctxLine(run, o.date)}`);
  para(doc, intro(run), { size: 10, after: 4 });

  const overview = o.overview ?? readOverview(o.aiSummary);
  const tier = run.access?.tier;
  if (tier && tier !== "OVERSIGHT" && !r.some((x) => x.ai)) callout(doc, "Claude's review didn't run", `This was a ${tier === "INTENSE" ? "Intense" : "Mild"} audit, but the AI review couldn't be completed, so this report has the automatic rule checks only and the scores are estimates. The AI part of the price was refunded as credits. Run the check again to get the full review.`, AMBER);
  const scores = new Map(r.map((x) => [x.ref, scoreOf(x)]));
  const count = (k: Rag) => r.filter((x) => scores.get(x.ref)!.rag === k).length;
  if (overview?.summary) callout(doc, "Summary", overview.summary, count("RED") ? RED : count("AMBER") ? AMBER : GREEN);
  para(doc, `RED ${count("RED")} · AMBER ${count("AMBER")} · GREEN ${count("GREEN")}`, { size: 9, color: C.soft });

  const workers = [...new Set(r.map((x) => x.worker))].map((w) => ({ w, mine: r.filter((x) => x.worker === w) })).map((x) => ({ ...x, ...workerScore(x.mine) }));
  workers.sort((a, b) => RAG_ORDER[a.rag] - RAG_ORDER[b.rag] || a.average - b.average);
  heading(doc, "At a glance");
  table(doc, [{ label: "Worker", w: 100 }, { label: "Residents", w: 120 }, { label: "Score / RAG", w: 70 }, { label: "Biggest issue", w: doc.width - 290 }], workers.map((x) => {
    const worst = [...x.mine].sort((a, b) => scores.get(a.ref)!.total - scores.get(b.ref)!.total)[0];
    return [{ text: x.w, bold: true }, x.mine.map((m) => m.initials).join(", "), { text: `${x.average.toFixed(1)}/20 ${x.rag}`, bold: true, colour: RAG_COLOUR[x.rag], fill: RAG_TINT[x.rag] }, mainIssue(worst)];
  }));
  scoringKey(doc);
  linkKey(doc);

  const first: string[] = [];
  for (const x of r) {
    const s = scores.get(x.ref)!;
    const codes = new Set(x.findings.map((f) => f.code));
    if (s.autoRed) first.push(`Hold back ${x.initials}'s file (${x.worker}) until a manager has reviewed it: ${s.autoRed}.`);
    if (codes.has("claim_gap")) first.push(`Welfare check within 48 hours for ${x.initials}: there's a gap with no support recorded.`);
    if (codes.has("other_resident")) first.push(`Move the other person's records out of ${x.initials}'s file and log a possible data breach.`);
    if (codes.has("credentials")) first.push(`Remove the login details from ${x.initials}'s file, change the password and log a data breach.`);
  }
  box(doc, "Do these first (this week)", first.length ? first.slice(0, 10) : ["No file needs holding back. Work through each worker's actions below."]);
  const decide = r.flatMap((x) => (x.ai?.decisions ?? []).map((d) => `**${x.initials} (${x.worker}):** ${d}`));
  if (decide.length) box(doc, "For management: serious points to decide on", decide.slice(0, 12));
  box(doc, `What ${who(run) === "The council" ? "the council" : who(run)} checks`, COUNCIL_CHECKS);
  box(doc, "Rules – read before you touch any record", RECORD_RULES);
  outcomeBased(doc, who(run), r);

  let issues = overview?.issues ?? [];
  if (!issues.length) {
    const byCode = new Map<string, { title: string; who: string[] }>();
    for (const x of r) for (const f of new Map(x.findings.map((f) => [f.code, f])).values()) {
      const e = byCode.get(f.code) ?? { title: f.title, who: [] };
      e.who.push(x.initials);
      byCode.set(f.code, e);
    }
    issues = [...byCode.entries()].filter(([, v]) => v.who.length > 1).sort((a, b) => b[1].who.length - a[1].who.length).map(([code, v]) => ({ issue: v.title, residents: v.who.join(", "), fix: actionFor(code) }));
  }
  if (issues.length) {
    heading(doc, "Issues across several files");
    table(doc, [{ label: "Issue", w: 170 }, { label: "Residents", w: 120 }, { label: "Fix before anything is sent", w: doc.width - 290 }], issues.map((i) => [{ text: i.issue, bold: true }, i.residents, i.fix]));
  }

  const due = run.context?.dueBy ? ` – send answers by ${run.context.dueBy}` : "";
  for (const x of workers) {
    doc.addPage();
    bar(doc, `${x.w} · average ${x.average.toFixed(1)}/20 · ${x.rag}`, RAG_COLOUR[x.rag]);
    const red = x.scores.filter((s) => s.rag === "RED").length;
    para(doc, `${x.mine.length} file${x.mine.length === 1 ? "" : "s"}${red ? `, ${red} RED` : ""}. ${mainIssue([...x.mine].sort((a, b) => scores.get(a.ref)!.total - scores.get(b.ref)!.total)[0])}`, { size: 10, after: 2 });
    for (const m of x.mine) residentBlock(doc, m, { date: o.date, actionsTitle: `Actions${due}` });
  }

  section(doc, "Wording for a manager note (adapt per file)");
  para(doc, MANAGER_NOTE_WORDING, { size: 10, color: C.ink });
  if (o.changes?.length) {
    section(doc, "Changes since the last check");
    bullets(doc, o.changes.map((c) => clean(`${c.initials}: ${c.was ?? "new"} → ${c.now} (${c.fixed} fixed, ${c.added} new)`)), { size: 9.5 });
  }
  const skipped = run.files.filter((f) => f.status === "NOT_CHECKED");
  if (skipped.length) {
    section(doc, "Not checked");
    bullets(doc, skipped.map((f) => clean(`${f.name}: ${f.reason}`)), { size: 9.5 });
  }
  doc.y -= 6;
  const ocr = run.files.filter((f) => f.readBy === "OCR").length;
  para(doc, `Method: ${run.files.length} files uploaded, ${run.files.length - skipped.length} read${ocr ? ` (${ocr} from scans)` : ""}. Created dates come from the exports and file dates. ${r.some((x) => x.ai) ? "Each file was also read in full by Claude (AI) from redacted records, which scored it and set each risk against the notes; check its points against the originals before acting." : "Automatic rule checks only, so scores are estimates; read a sample of notes for quality."}`, { size: 8.5, color: C.faint });
  return finish(doc);
}

/* ---------- Worker pack ---------- */

const DAY = 86_400_000;
const dayNo = (d: Date) => Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / DAY);
const fromNo = (n: number) => new Date(n * DAY + 12 * 3_600_000);
const dow = (n: number) => fromNo(n).getUTCDay();
const weekend = (n: number) => dow(n) === 0 || dow(n) === 6;
const mon = (n: number) => fromNo(n).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });
const span = (a: number, b: number) => (a === b ? `${fromNo(a).getUTCDate()} ${mon(a)}` : mon(a) === mon(b) ? `${fromNo(a).getUTCDate()}–${fromNo(b).getUTCDate()} ${mon(b)}` : `${fromNo(a).getUTCDate()} ${mon(a)} – ${fromNo(b).getUTCDate()} ${mon(b)}`);
const dayLabel = (n: number) => `${fromNo(n).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" })} ${fromNo(n).getUTCDate()}`;

type Phase = { a: number; b: number; label: string; colour: RGB; caption: string };
/**
 * The dated plan to the deadline: fix and explain until answers are due to the
 * manager, deliver and refer, the manager checks every file, then the pack goes in.
 */
export function auditPlan(start: Date, answers: Date, due: Date | null, mgr: string, requester: string) {
  const s0 = dayNo(start), ai = Math.max(s0 + 1, dayNo(answers));
  const di = due && dayNo(due) > ai + 3 ? dayNo(due) : null;
  const signoff = di !== null ? Math.max(ai + 2, di - 6) : null;
  const mgrCap = mgr === "your manager" ? "Manager" : mgr;
  // Work days only, except the deadline itself.
  const trim = (a: number, b: number) => { while (a < b && weekend(a)) a++; while (b > a && weekend(b)) b--; return [a, b] as const; };
  const raw: [number, number, string, RGB, string][] = di !== null && signoff !== null
    ? [[s0 + 1, ai, "Fix & explain", RED, `urgent fixes, welfare checks, written answers to ${mgr}`], [ai + 1, signoff - 1, "Deliver & refer", hex("#D98A1F"), "sessions, referrals, 3-month reviews"], [signoff, Math.max(signoff, di - 4), `${mgrCap} checks`, hex("#3F72B5"), `${mgr} checks every file`], [Math.max(signoff + 1, di - 3), di, "Submit", hex("#2E8540"), `final pack submitted to ${requester}`]]
    : [[s0 + 1, ai, "Fix & explain", RED, `urgent fixes, welfare checks, written answers to ${mgr}`], [ai + 1, ai + 12, "Deliver & keep going", hex("#D98A1F"), "weekly sessions, referrals, proof saved on file"]];
  const phases: Phase[] = raw.filter(([a, b]) => b >= a).map(([a, b, label, colour, caption], i, all) => {
    const [x, y] = i === all.length - 1 && di !== null ? [a, b] : trim(a, b);
    return { a: x, b: y, label, colour, caption };
  });
  const marks: [number, string][] = [[Math.min(s0 + 2, ai), "welfare checks done"], [ai, `answers to ${mgr}`], ...(signoff !== null ? [[signoff, `${mgrCap} signs off files`] as [number, string]] : []), ...(di !== null ? [[di, `${requester} deadline`] as [number, string]] : [])];
  return { s0, phases, marks, end: di ?? ai + 12, signoff: signoff !== null ? fromNo(signoff) : null };
}

/** A Monday-to-Sunday calendar strip from this week to the deadline, with dated markers, phase bars and what each week is for. */
function timeline(doc: PdfDoc, plan: ReturnType<typeof auditPlan>) {
  const { s0, phases, marks } = plan;
  const first = s0 - ((dow(s0) + 6) % 7);
  const weeks = Math.min(5, Math.ceil((plan.end - first + 1) / 7));
  const n = weeks * 7, w = doc.width / n, x0 = doc.margin.side;
  const cx = (i: number) => x0 + (i - first + 0.5) * w;
  doc.ensure(130);
  const top = doc.y - 4, barTop = top - 36;
  marks.filter(([i]) => i - first < n).forEach(([i, t], k) => {
    const x = cx(i), y = top - 8 - (k % 2) * 11, label = clean(`${dayLabel(i)} – ${t}`), lw = textWidth(label, 7, true);
    doc.circle(x, y + 2.4, 1.8, C.ink);
    doc.line(x, y + 1, x, barTop, C.faint, 0.4);
    const right = x + 4 + lw <= x0 + doc.width;
    doc.text(label, right ? x + 4 : x - 4 - lw, y, 7, C.ink, true);
  });
  for (const p of phases) {
    const a = Math.max(p.a, first), b = Math.min(p.b, first + n - 1);
    if (b < a) continue;
    const x = x0 + (a - first) * w + 1, pw = (b - a + 1) * w - 2;
    doc.rect(x, barTop - 17, pw, 17, p.colour);
    const t = textWidth(p.label, 7.5, true) < pw - 4 ? p.label : p.label.split(" ")[0];
    if (textWidth(t, 7.5, true) < pw - 2) centre(doc, t, x, pw, barTop - 11, 7.5, C.white, true);
  }
  doc.y = barTop - 26;
  for (let i = first; i < first + n; i++) {
    const x = x0 + (i - first) * w;
    centre(doc, "SMTWTFS"[dow(i)], x, w, doc.y, 6.5, C.soft);
    centre(doc, String(fromNo(i).getUTCDate()), x, w, doc.y - 9, 7, C.soft);
  }
  doc.y -= 20;
  const caps = phases.map((p) => {
    const wk = Math.floor((p.a - first) / 7) + 1, wk2 = Math.floor((p.b - first) / 7) + 1;
    const last = p === phases[phases.length - 1] && phases.length > 2;
    return `${last ? "" : `Week${wk2 > wk ? `s ${wk}–${wk2}` : ` ${wk}`} (`}${span(p.a, p.b)}${last ? "" : ")"}: ${p.caption}`;
  });
  const month = [...new Set([first, first + n - 1].map((i) => fromNo(i).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })))].join(" – ");
  const lines = richWrap(caps.join(" · "), doc.width - textWidth(month, 6.5) - 40, 6.5);
  lines.forEach((l, i) => { doc.y -= 8.5; drawRich(doc, l, x0 + 10, doc.y, 6.5, C.soft); if (i === lines.length - 1) doc.text(month, x0 + doc.width - textWidth(month, 6.5), doc.y, 6.5, C.soft); });
  doc.y -= 6;
}

/** Signature rows in a ruled table. */
function signatures(doc: PdfDoc) {
  doc.ensure(70);
  doc.y -= 8;
  const x0 = doc.margin.side, cols = [0, 0.66, 0.73, 0.89, 1].map((f) => x0 + f * doc.width);
  for (const l of ["Signed (worker)", "Reviewed by (manager)"]) {
    const top = doc.y;
    doc.y -= 27;
    for (const x of cols) doc.line(x, top, x, doc.y, EDGE, 0.6);
    doc.line(x0, top, x0 + doc.width, top, EDGE, 0.6);
    doc.line(x0, doc.y, x0 + doc.width, doc.y, EDGE, 0.6);
    doc.text(l, x0 + 5, top - 11, 9, C.ink);
    doc.text("Date", cols[2] + 5, top - 11, 9, C.ink);
  }
}

export function workerPlanPdf(run: RunResult, worker: string, o: { company: string; date: Date; replyTo: string | null; deadline: Date }) {
  const mine = run.residents.filter((r) => r.worker === worker);
  const ws = workerScore(mine);
  const doc = newDoc(o.company, worker, "STAFF");
  const c = run.context ?? {};
  const req = who(run);
  const councilDue = dmy(c.dueBy);
  // The reply-to setting is an email address; the plan names "your manager".
  const mgr = "your manager";
  // Answers fall on a working day: a Saturday or Sunday deadline moves back to Friday.
  const deadline = new Date(o.deadline.getTime() - ([2, 0, 0, 0, 0, 0, 1][o.deadline.getUTCDay()]) * DAY);
  const plan = auditPlan(o.date, deadline, councilDue, mgr, req);
  const answers = fmtDate(deadline, true);
  const sendTo = o.replyTo ? `your manager (**${o.replyTo}**)` : "**your manager**";
  title(doc, "Support Audit & Action Plan", `For: **${worker}** · ${c.requestedBy ? `${c.requestedBy} – care, support & supervision review` : "Support file review"} · Issued ${fmtDate(o.date, true)} ${o.date.getUTCFullYear()}`);
  para(doc, `${req} will check whether the support each resident received matched the risks on their risk assessment. This pack shows how your files scored, what is missing, and exactly what you need to do and by when. **Every action has a date.** Send answers and evidence to ${sendTo} by **${answers}**.${councilDue ? ` The final deadline for ${req} is **${fmtDate(councilDue, true)}**${plan.signoff ? `, so files must be ready for your manager's check on **${fmtDate(plan.signoff, true)}**` : ""}.` : ""}`, { size: 9.5, after: 6 });

  bar(doc, `Overall: ${ws.rag} · ${Number.isInteger(ws.average) ? ws.average : ws.average.toFixed(1)}/20`, RAG_COLOUR[ws.rag]);
  const worst = [...mine].sort((a, b) => scoreOf(a).total - scoreOf(b).total)[0];
  if (worst) para(doc, (worst.ai?.headline || mainIssue(worst)).replace(/^/, mine.length > 1 ? `**${worst.initials}:** ` : ""), { size: 9.5, after: 4 });
  for (const m of mine) para(doc, `**${m.initials}** – ${scoreOf(m).total}/20 ${scoreOf(m).rag}`, { size: 9, color: C.soft, after: 0 });
  const well = mine.flatMap((r) => (r.ai?.working.length ? r.ai.working : r.working).map((w) => `${mine.length > 1 ? `**${r.initials}:** ` : ""}${w}`));
  if (well.length) box(doc, "What you're doing well", well.slice(0, 5));
  const top = mine.flatMap((r) => outcomeSteps(r).filter((x) => x.link !== "Linked").map((x) => ({ x, r }))).sort((a, b) => dueDays(a.x.by) - dueDays(b.x.by) || riskNum(b.x.score) - riskNum(a.x.score)).slice(0, 2)
    .map(({ x, r }) => `**${byWhen(x.by, o.date)}:** ${mine.length > 1 ? `${r.initials} – ` : ""}${x.next.replace(/\.$/, "")}.`);
  if (mine.some((r) => r.findings.some((f) => f.code === "copied_notes"))) top.push("**From now on:** never copy a note. Write each note new, on the day, about what happened, and get it signed.");
  else { const fix = mine.flatMap((r) => actions(r).filter((a) => !/manager|another|different|other worker/i.test(a.owner)))[0]; if (fix) top.push(`**${byWhen(fix.by, o.date)}:** ${fix.action}`); }
  if (top.length) box(doc, `Your top ${top.length} priorit${top.length === 1 ? "y" : "ies"}`, top.slice(0, 3).map((t, i) => `${i + 1}. ${t}`));
  noteBox(doc, "**How to use this pack:** start with the priorities above, then work through the actions in date order at the end. Tick and initial each action when it's done, and send the proof to your manager. If you're stuck or a date can't be met, tell your manager before the date, not after. Do not open, edit or re-upload any old record.");

  heading(doc, `Your timeline to the ${councilDue ? `${req} ` : ""}deadline`);
  timeline(doc, plan);

  const mondays: string[] = [];
  for (let d = plan.s0 - ((dow(plan.s0) + 6) % 7); d <= plan.end && mondays.length < 5; d += 7) mondays.push(`w/c ${fromNo(d).getUTCDate()} ${mon(d)}`);
  box(doc, `Every resident, every week (from ${fmtDate(new Date(o.date.getTime() + DAY), true)})`, [`One face-to-face session each week on their highest-scored risk. Suggested days: **${mondays.join(", ")}**.`, ...EVERY_WEEK.slice(1)]);
  scoringKey(doc);
  box(doc, `What ${req === "The council" ? "the council" : req} checks`, COUNCIL_CHECKS);
  box(doc, "Rules – read before you touch any record", RECORD_RULES);
  outcomeBased(doc, req, mine);

  for (const r of mine) {
    residentBlock(doc, r, { date: o.date, worker: true });
    heading(doc, "This file is ready to send when:");
    for (const t of readyList(r, `your manager has checked the file${plan.signoff ? ` on ${fmtDate(plan.signoff, true)}` : ""}`)) para(doc, t, { size: 9.5, x: doc.margin.side + 8 });
  }

  doc.y -= 4;
  const tag = (r: ResidentResult) => (mine.length > 1 ? `**${r.initials}** – ` : "");
  const goals = mine.flatMap((r) => outcomeSteps(r).filter((x) => x.link !== "Linked").map((x) => ({ x, r })));
  goals.sort((a, b) => dueDays(a.x.by) - dueDays(b.x.by) || riskNum(b.x.score) - riskNum(a.x.score));
  if (goals.length) {
    heading(doc, "Outcome actions – what must change for each resident (do these first)");
    table(doc, [{ label: "Action", w: doc.width - 96 }, { label: "By", w: 96 }], goals.map(({ x, r }) => [`${tag(r)}${outcomeText(x)}`, { text: byWhen(x.by, o.date), bold: true }]));
    heading(doc, "Record fixes");
  }
  const all = mine.flatMap((r) => actions(r).filter((a) => !/manager|another|different|other worker/i.test(a.owner)).map((a) => ({ ...a, r })));
  all.sort((a, b) => dueDays(a.by) - dueDays(b.by));
  const rows = all.length ? all.map((a) => [`${tag(a.r)}${a.action}`, byWhen(a.by, o.date)]) : [["Read each resident's recent notes and check each one says what support was given and what changed.", answers]];
  table(doc, [{ label: "Action", w: doc.width - 96 }, { label: "By", w: 96 }], rows);
  doc.y -= 8;
  para(doc, GOOD_NOTE, { size: 9.5, italic: true, after: 10 });
  box(doc, "Useful numbers", USEFUL_NUMBERS);
  heading(doc, "Advice: how to put this right");
  for (const [h, t] of ADVICE) { para(doc, h, { size: 9.5, bold: true, color: C.navy, after: 1 }); para(doc, t, { size: 9, after: 5 }); }
  const copied = mine.flatMap((r) => r.findings.filter((f) => f.code === "copied_notes" || f.code === "late_notes" || f.code === "backdated_after_request"))[0];
  noteBox(doc, `**How to write a LATE ENTRY:** "LATE ENTRY – written [today's date] by ${worker}. Relates to the note dated [date]. ${copied?.code === "copied_notes" ? "That note repeats the text of an earlier note." : "This note was written after the session."} What actually happened was: [what really happened]. The original note is left unchanged." The date at the top is the day you write it.`);
  heading(doc, "Session note template (copy for every session)");
  table(doc, [{ label: "Field", w: doc.width * 0.45 }, { label: "Write here", w: doc.width * 0.55 }], NOTE_TEMPLATE.map((t) => [{ text: t, bold: /^\d\./.test(t) }, "\n\n"]), 8.5);
  para(doc, "Write it on the same day. Anything added later is headed LATE ENTRY with the date you write it, your name and the reason.", { size: 8, italic: true, color: C.soft });
  signatures(doc);
  notesPlanPage(doc, mine, worker, o.date, answers);
  const fileName = `${ws.rag} - ${o.company.slice(0, 40)} Support Audit - ${worker} - ${shortDate(o.date)}.pdf`;
  return { pdf: finish(doc), fileName };
}

/* ---------- Support notes action plan: an extra page naming each record to fix ---------- */

const NOTES_RULES = "**Rules:** never edit, delete or backdate an existing note or form. Every fix is a new note headed **LATE ENTRY**, dated today, with your name, saying what it corrects and why. New forms are dated the day they are completed with the resident. Never write a note for a session that didn't happen.";
const FUTURE_PROOF = "**Future-proofing:** write each note the same day, using need → what we did → proof → what changed → next step. Record the language used and who interpreted in every note. Check that the name in the file title and text matches the resident before saving. Do the risk assessment and support plan reviews on their due dates. Get every form and review signed.";

/** Claude's list of records to fix, else one row per rule finding (its file, or its title, as the place). */
export function fixesFor(r: ResidentResult): Fix[] {
  if (r.ai?.fixes?.length) return r.ai.fixes;
  return r.findings.filter((f) => f.sev !== "NOTE" && !f.code.startsWith("ai_"))
    .map((f) => ({ where: f.file || f.title, problem: f.file ? `${f.title}. ${f.detail}` : f.detail, todo: actionFor(f.code) }));
}

function notesPlanPage(doc: PdfDoc, mine: ResidentResult[], worker: string, date: Date, due: string) {
  doc.addPage();
  title(doc, `Support notes action plan: ${worker}`, `${fmtDate(date)} · Notes, dates and periods that need fixing or don't make sense · Complete by **${due}** unless stated`);
  noteBox(doc, NOTES_RULES);
  const w = doc.width - 96 - 34;
  for (const r of mine) {
    heading(doc, `${r.initials}${r.movedIn ? ` · moved in ${r.movedIn}` : ""}`);
    const rows = fixesFor(r);
    if (!rows.length) { para(doc, "Nothing in the notes needs fixing.", { size: 9.5, color: C.soft }); continue; }
    table(doc, [{ label: "Note / period", w: 96 }, { label: "What doesn't add up", w: w * 0.5 }, { label: "What to do", w: w * 0.5 }, { label: "Done", w: 34 }], rows.map((f) => [{ text: f.where, bold: true }, f.problem, f.todo, ""]), 8.5);
  }
  doc.y -= 4;
  para(doc, FUTURE_PROOF, { size: 9, after: 0 });
}

/* ---------- Resident file review ---------- */

export function residentPlanPdf(run: RunResult, ref: string, o: { company: string; date: Date; signedOff?: { by: string; at: Date } | null }) {
  const r = run.residents.find((x) => x.ref === ref);
  if (!r) return null;
  const doc = newDoc(o.company, r.initials, "MANAGEMENT");
  title(doc, `Support Audit: ${r.initials}`, ctxLine(run, o.date));
  residentBlock(doc, r, { date: o.date, actionsTitle: "Action plan" });
  if (r.ai?.decisions?.length) box(doc, "For management: serious points to decide on", r.ai.decisions);

  section(doc, "What is working");
  const working = r.ai?.working.length ? r.ai.working : r.working;
  bullets(doc, (working.length ? working : ["Nothing confirmed yet."]).map(clean), { size: 9.5 });

  section(doc, "Conversations to have");
  for (const cv of conversations(r)) {
    doc.ensure(60);
    para(doc, cv.with, { size: 10.5, bold: true, color: C.navy });
    if (cv.why) para(doc, `Why: ${cv.why}`, { size: 9.5, color: C.soft });
    bullets(doc, cv.questions.map(clean), { size: 9.5 });
    if (cv.record) para(doc, `Record: ${cv.record}`, { size: 9.5, color: C.soft, after: 6 });
  }
  section(doc, "This file is ready to send when");
  for (const t of readyList(r, o.signedOff ? `done by ${o.signedOff.by} on ${fmtDate(o.signedOff.at)}` : "a manager has checked and signed it")) para(doc, t, { size: 9.5, x: doc.margin.side + 8 });
  section(doc, "Before anything is sent");
  bullets(doc, BEFORE_SENDING.map(clean), { size: 9.5 });
  doc.y -= 10;
  para(doc, o.signedOff ? `Signed off by ${o.signedOff.by} on ${fmtDate(o.signedOff.at)}.` : "Manager: ______________________   Signed: ______________   Date: ________", { size: 10 });
  if (r.ai) para(doc, "Scores and sections from the full read of the notes were written by Claude (AI) from redacted records. Check them against the originals before acting.", { size: 8, color: C.faint });
  return finish(doc);
}

export type { AiReview };
