import { A4, PdfDoc, hex, textWidth, wrap } from "../pdf";
import { C, bullets } from "../pro-pack-pdf";
import { DOC_CHECK_TYPES, type ResidentResult, type RunResult } from "./run";
import { DOC_TYPE_LABEL } from "./records";
import type { Finding } from "./checks";
import { readOverview, type AiOverview, type AiReview } from "./ai";
import { AREAS, RAG_RULE, scoreOf, workerScore, RAG_ORDER, type Rag, type Score } from "./score";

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
const STATUS_COLOUR: Record<string, RGB> = { OK: GREEN, Issues: AMBER, Unreliable: RED, Missing: RED, "N/A": GREY };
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
  "Assessed – a dated, signed risk assessment written about this resident.",
  "Planned – support plan goals that come from those risks. The highest scores get the most work.",
  "Delivered – regular sessions, written on the day, that work on those risks.",
  "Outcomes – what changed: GP named, referral made, budget written, application sent.",
  "Reviewed – scores re-checked at 3 months with the resident, and signed.",
];

export const RECORD_RULES = [
  "Never delete, overwrite or backdate. Anything added now is headed LATE ENTRY with today's date, your name and the reason.",
  "Never write a note for a session that hasn't happened, and never pre-fill dates, durations or the resident's feedback.",
  "Never use AI tools to write session notes.",
  "Every risk gets a score. Any risk scored 5 or above needs its own risk management plan.",
  "Use your own login, never a shared one.",
];

const EVERY_WEEK = [
  "One face-to-face session each week on their highest-scored risk.",
  "Write the note the same day: what you did, who was involved, what changed, what happens next. Get it signed.",
  "Every referral, registration or application: save the proof (email, letter, screenshot, reference number) in the resident's folder that day.",
  "If a session doesn't happen, write a missed-contact note that day saying why and what you'll do next.",
];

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
  const d = new Date(date.getTime() + n * 86_400_000);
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
    d.text(clean(`${company.toUpperCase()}`).slice(0, 60), d.margin.side, A4.h - 30, 8.5, C.navy, true);
    const tag = `CONFIDENTIAL – ${audience}`;
    d.text(tag, A4.w - d.margin.side - textWidth(tag, 8.5, true), A4.h - 30, 8.5, RED, true);
    d.line(d.margin.side, A4.h - 38, A4.w - d.margin.side, A4.h - 38, C.mist);
    d.y = A4.h - 50;
    void title;
  });
}

function finish(doc: PdfDoc, label: string) {
  return doc.toBuffer((d, i, total) => {
    d.text(clean(label).slice(0, 110), d.margin.side, 30, 8, C.faint);
    const p = `Page ${i + 1} of ${total}`;
    d.text(p, A4.w - d.margin.side - textWidth(p, 8), 30, 8, C.faint);
  });
}

function title(doc: PdfDoc, text: string, sub: string) {
  doc.y -= 8;
  for (const line of wrap(clean(text), doc.width, 20, true)) { doc.y -= 24; doc.text(line, doc.margin.side, doc.y, 20, C.navy, true); }
  doc.y -= 4;
  doc.para(clean(sub), { size: 9.5, color: C.soft, after: 6 });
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

type Cell = string | { text: string; colour?: RGB; bold?: boolean; fill?: RGB };
/** A table whose rows grow to fit wrapped text and break cleanly across pages. */
function table(doc: PdfDoc, cols: { label: string; w: number }[], rows: Cell[][], size = 9) {
  const x0 = doc.margin.side;
  const lead = size * 1.4;
  const showHead = cols.some((c) => c.label);
  const head = () => {
    if (!showHead) return;
    doc.ensure(40);
    doc.y -= 4;
    doc.rect(x0, doc.y - 16, doc.width, 16, C.navy);
    let x = x0 + 5;
    for (const c of cols) { doc.text(c.label, x, doc.y - 11.5, 8.5, C.white, true); x += c.w; }
    doc.y -= 16;
  };
  head();
  rows.forEach((row, ri) => {
    const cells = row.map((c) => (typeof c === "string" ? { text: c } : c));
    const lines = cells.map((c, i) => wrap(clean(c.text), cols[i].w - 10, size, c.bold));
    const h = Math.max(1, ...lines.map((l) => l.length)) * lead + 8;
    if (doc.y - h < doc.margin.bottom) { doc.addPage(); head(); }
    if (ri % 2 === 1) doc.rect(x0, doc.y - h, doc.width, h, C.paper);
    let x = x0 + 5;
    cells.forEach((c, i) => { if (c.fill) doc.rect(x0 + cols.slice(0, i).reduce((n, k) => n + k.w, 0), doc.y - h, cols[i].w, h, c.fill); });
    lines.forEach((ls, i) => {
      ls.forEach((line, j) => doc.text(line, x, doc.y - 4 - (j + 1) * lead + (lead - size) / 2, size, cells[i].colour ?? C.ink, cells[i].bold));
      x += cols[i].w;
    });
    doc.y -= h;
    doc.line(x0, doc.y, x0 + doc.width, doc.y, C.mist, 0.5);
  });
  doc.y -= 4;
}

function para(doc: PdfDoc, text: string, o: { size?: number; bold?: boolean; color?: RGB; after?: number; x?: number } = {}) {
  doc.para(clean(text), { size: o.size ?? 10, bold: o.bold, color: o.color ?? C.ink, after: o.after ?? 2, x: o.x, width: o.x ? doc.width - (o.x - doc.margin.side) : undefined });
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
};
export const actionFor = (code: string) => ACTIONS[code] ?? "Review this finding and record what was done.";
const MANAGER_CODES = /^(created_before_session|backdated_after_request|star_after_request|edited_after_request|other_resident|ai_link|credentials|bulk_same_day|many_logins|ai_records_conflict)$/;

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
  SESSION_NOTE: /^(created_before_session|backdated_after_request|late_notes|bulk_same_day|no_in_person|repeated_note|short_notes|shared_login|unassigned|claim_gap|ai_link|other_resident|disclosure_no_action|many_logins)$/,
  RISK_ASSESSMENT: /^(star_\w+|review_early)$/,
  SUPPORT_PLAN: /^(unsigned)$/,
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
  doc.ensure(36);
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
  heading(doc, "How the score works (out of 20) – each resident is scored 0–4 on five areas");
  const cols = AREA_KEY();
  cols[3].w = doc.width - 338;
  table(doc, cols, AREAS.map((a) => [{ text: a.label, bold: true }, a.zero, a.two, a.four]), 8.5);
  para(doc, RAG_RULE, { size: 9, color: C.soft, after: 2 });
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

/** A shaded box of bullet points. */
function box(doc: PdfDoc, label: string, lines: string[]) {
  const ls = lines.map((l) => wrap(clean(l), doc.width - 34, 9.5));
  const h = 24 + ls.reduce((n, l) => n + l.length, 0) * 13.5 + 6;
  doc.ensure(Math.min(h, 300) + 8);
  doc.y -= 6;
  if (doc.y - h >= doc.margin.bottom) doc.rect(doc.margin.side, doc.y - h, doc.width, h, C.paper, C.mist);
  doc.text(clean(label), doc.margin.side + 10, doc.y - 15, 10, C.navy, true);
  doc.y -= 22;
  for (const l of ls) l.forEach((line, j) => { doc.ensure(14); doc.y -= 13.5; if (!j) doc.text("•", doc.margin.side + 14, doc.y + 3, 9.5, C.navy, true); doc.text(line, doc.margin.side + 24, doc.y + 3, 9.5, C.ink); });
  doc.y -= 10;
}

/** How the records were made: Claude's read, or the rule checks about timing and signing. */
const RECORD_CODES = /^(backdated_after_request|created_before_session|late_notes|bulk_same_day|ai_link|other_resident|shared_login|unsigned|dates_out_of_order|worker_not_named|repeated_note|ai_copy_paste)$/;
function records(r: ResidentResult) {
  if (r.ai?.records) return r.ai.records;
  const hits = r.findings.filter((f) => RECORD_CODES.test(f.code)).slice(0, 3);
  return hits.length ? hits.map((f) => sentence(f.detail)).join(" ") : "The automatic checks found no problems with when or how the notes were made.";
}

const conclusion = (r: ResidentResult) => r.ai?.conclusion || headline(r);

/** One resident: score card, risks against support, records, conclusion and dated actions. */
function residentBlock(doc: PdfDoc, r: ResidentResult, o: { date: Date; actionsTitle: string; worker?: boolean }) {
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
  if (s.estimated) para(doc, "Scores estimated from the automatic checks. An AI read (Mild or Intense audit) scores every area from the notes themselves.", { size: 8, color: C.faint });

  const risks = r.ai?.riskReview ?? [];
  if (risks.length) {
    heading(doc, "Risk assessment vs support delivered");
    table(doc, [{ label: "Risk (score)", w: 140 }, { label: "What the notes show", w: doc.width - 200 }, { label: "Link", w: 60 }], risks.map((x) => {
      const link = x.link ?? "Partly";
      return [`${x.area}${x.score ? ` (${x.score})` : ""}`, x.verdict, { text: link, bold: true, colour: LINK_STYLE[link][0], fill: LINK_STYLE[link][1] }];
    }));
  } else {
    heading(doc, "What we found");
    findingsTable(doc, findingRows(r));
  }
  doc.y -= 2;
  para(doc, `Records: ${records(r)}`, { size: 9.5, after: 2 });
  callout(doc, "Conclusion", conclusion(r), RAG_COLOUR[s.rag]);

  heading(doc, o.actionsTitle);
  const list = actions(r).filter((a) => !o.worker || !/manager|another|different|other worker/i.test(a.owner));
  if (o.worker) {
    const rows = (list.length ? list : [{ action: "Read this resident's recent notes and check each one says what support was given and what changed.", owner: r.worker, by: "Within 5 days" }]);
    table(doc, [{ label: "#", w: 22 }, { label: "Action", w: doc.width - 192 }, { label: "Complete by", w: 90 }, { label: "Done (date)", w: 80 }], rows.map((a, i) => [String(i + 1), a.action, { text: byWhen(a.by, o.date), bold: true }, ""]));
  } else if (!list.length) para(doc, "No actions. Keep to the weekly routine.", { size: 9.5, color: C.soft });
  else table(doc, [{ label: "Action", w: doc.width - 200 }, { label: "Who", w: 90 }, { label: "By", w: 110 }], list.map((a) => [a.action, a.owner, byWhen(a.by, o.date)]));
  return s;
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
  box(doc, `What ${who(run) === "The council" ? "the council" : who(run)} checks`, COUNCIL_CHECKS);
  box(doc, "Rules – read before you touch any record", RECORD_RULES);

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
  return finish(doc, masterFileName(o.company, o.date).replace(/\.pdf$/, ""));
}

/* ---------- Worker pack ---------- */

/** Stacked bars: each resident's five area scores out of 20. */
function scoreChart(doc: PdfDoc, mine: ResidentResult[]) {
  const x0 = doc.margin.side, label = 90, W = doc.width - label - 90;
  doc.ensure(40 + mine.length * 20);
  doc.y -= 14;
  let lx = x0 + label;
  AREAS.forEach((a, i) => { doc.rect(lx, doc.y - 1, 8, 8, AREA_COLOUR[i]); doc.text(a.label, lx + 11, doc.y, 8, C.soft); lx += textWidth(a.label, 8) + 24; });
  doc.y -= 8;
  for (const m of mine) {
    const s = scoreOf(m);
    doc.ensure(22);
    doc.y -= 18;
    doc.text(clean(m.initials), x0, doc.y + 3, 9.5, C.ink, true);
    let x = x0 + label;
    doc.rect(x, doc.y - 1, W, 12, C.paper);
    AREAS.forEach((a, i) => { const w = (s.areas[a.key] / 20) * W; if (w) doc.rect(x, doc.y - 1, w, 12, AREA_COLOUR[i]); x += w; });
    doc.text(`${s.total}/20 ${s.rag}`, x0 + label + W + 6, doc.y + 2, 9, RAG_COLOUR[s.rag], true);
  }
  doc.y -= 12;
  for (const t of [0, 5, 10, 15, 20]) {
    const x = x0 + label + (t / 20) * W;
    doc.line(x, doc.y + 8, x, doc.y + 4, C.faint, 0.5);
    centre(doc, String(t), x - 10, 20, doc.y - 4, 7.5, C.faint);
  }
  doc.y -= 8;
}

/** A day-by-day strip from today to the deadline (and the council's due date), with what happens when. */
function timeline(doc: PdfDoc, start: Date, deadline: Date, due: Date | null, requester: string) {
  const day = (d: Date) => Math.round((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate())) / 86_400_000);
  const dl = Math.max(0, day(deadline));
  const end = Math.min(34, Math.max(6, dl, due ? day(due) : 0));
  const dueAt = due && day(due) > dl && day(due) <= end ? day(due) : null;
  const n = end + 1, w = doc.width / n, x0 = doc.margin.side;
  doc.ensure(96);
  // Markers above the bars.
  const marks: [number, string][] = [[0, "Today"], [dl, `${fmtDate(deadline, true)} – answers to your manager`], ...(dueAt !== null ? [[dueAt, `${fmtDate(due!, true)} – due to ${requester}`] as [number, string]] : [])];
  doc.y -= 6;
  marks.forEach(([i, t], k) => {
    const x = x0 + (i + 0.5) * w, y = doc.y - 10 - (k % 2) * 11;
    const tx = Math.min(Math.max(x0, x - textWidth(t, 7.5, true) / 2), x0 + doc.width - textWidth(t, 7.5, true));
    doc.text(clean(t), tx, y, 7.5, C.navy, true);
    doc.line(x, y - 2, x, doc.y - 30, C.faint, 0.5);
  });
  doc.y -= 30;
  // Phase bars.
  const phases: [number, number, string, RGB][] = dueAt !== null
    ? [[0, dl, "Fix & explain", RED], [dl + 1, Math.max(dl + 1, dueAt - 3), "Deliver & refer", AMBER], [Math.max(dl + 2, dueAt - 2), dueAt - 1, "Manager checks", BLUE], [dueAt, dueAt, "Submit", GREEN]]
    : [[0, dl, "Fix & explain", RED], [dl + 1, end, "Deliver & keep going", AMBER]];
  for (const [a, b, t, c] of phases) {
    if (b < a || a > end) continue;
    const x = x0 + a * w + 1, pw = (Math.min(b, end) - a + 1) * w - 2;
    doc.rect(x, doc.y - 16, pw, 16, c);
    if (textWidth(t, 8, true) < pw - 4) centre(doc, t, x, pw, doc.y - 11, 8, C.white, true);
  }
  doc.y -= 22;
  for (let i = 0; i < n; i++) {
    const d = new Date(start.getTime() + i * 86_400_000);
    const x = x0 + i * w;
    centre(doc, "SMTWTFS"[d.getUTCDay()], x, w, doc.y - 6, 7, C.faint);
    centre(doc, String(d.getUTCDate()), x, w, doc.y - 15, 7.5, C.soft);
  }
  doc.y -= 20;
}

export function workerPlanPdf(run: RunResult, worker: string, o: { company: string; date: Date; replyTo: string | null; deadline: Date }) {
  const mine = run.residents.filter((r) => r.worker === worker);
  const ws = workerScore(mine);
  const doc = newDoc(o.company, worker, "STAFF");
  const c = run.context ?? {};
  const due = fmtDate(o.deadline, true);
  const councilDue = dmy(c.dueBy);
  title(doc, "Support Audit & Action Plan", `For: ${worker} · ${c.requestedBy ? `${c.requestedBy} review` : "Support file review"} · Issued ${fmtDate(o.date, true)} ${o.date.getUTCFullYear()}`);
  para(doc, `Hi ${firstName(worker)}. ${intro(run)} This pack shows how your files scored, what is missing, and exactly what you need to do and by when. Every action has a date. Send answers and evidence ${o.replyTo ? `to ${o.replyTo} ` : "to your manager "}by ${due}.${c.dueBy ? ` The final deadline for ${who(run)} is ${c.dueBy}.` : ""}`, { size: 10, after: 4 });

  bar(doc, `Overall: ${ws.rag} · average ${ws.average.toFixed(1)}/20`, RAG_COLOUR[ws.rag]);
  const worst = [...mine].sort((a, b) => scoreOf(a).total - scoreOf(b).total)[0];
  if (worst) para(doc, mainIssue(worst), { size: 10, after: 2 });

  heading(doc, "Your scores at a glance");
  scoreChart(doc, mine);
  heading(doc, `Your timeline to the ${c.dueBy ? `${who(run)} ` : ""}deadline`);
  timeline(doc, o.date, o.deadline, councilDue, who(run));

  heading(doc, "All your actions, in date order");
  const all = mine.flatMap((r) => actions(r).filter((a) => !/manager|another|different|other worker/i.test(a.owner)).map((a) => ({ ...a, r })));
  all.sort((a, b) => dueDays(a.by) - dueDays(b.by));
  if (all.length) table(doc, [{ label: "Complete by", w: 90 }, { label: "Resident", w: 60 }, { label: "Action", w: doc.width - 230 }, { label: "Done (date)", w: 80 }], all.map((a) => [{ text: byWhen(a.by, o.date), bold: true }, a.r.initials, a.action, ""]));
  else para(doc, "No actions for you from the automatic checks. Keep to the weekly routine below.", { color: C.soft });

  box(doc, `Every resident, every week (from ${fmtDate(new Date(o.date.getTime() + 86_400_000), true)})`, EVERY_WEEK);
  scoringKey(doc);
  box(doc, `What ${who(run) === "The council" ? "the council" : who(run)} checks`, COUNCIL_CHECKS);
  box(doc, "Rules – read before you touch any record", RECORD_RULES);

  for (const r of mine) {
    residentBlock(doc, r, { date: o.date, actionsTitle: "Your action plan", worker: true });
    heading(doc, "This file is ready to send when:");
    for (const t of readyList(r, `your manager has checked the file${councilDue ? ` before ${c.dueBy}` : ""}`)) para(doc, t, { size: 9.5, x: doc.margin.side + 8 });
  }
  doc.y -= 6;
  para(doc, GOOD_NOTE, { size: 9.5, color: C.soft, after: 18 });
  doc.ensure(70);
  for (const l of ["Signed (worker)", "Reviewed by (manager)"]) {
    doc.y -= 26;
    doc.text(l, doc.margin.side, doc.y, 10, C.navy, true);
    doc.line(doc.margin.side + 130, doc.y - 2, doc.margin.side + 330, doc.y - 2, C.faint);
    doc.text("Date", doc.margin.side + 350, doc.y, 10, C.navy, true);
    doc.line(doc.margin.side + 380, doc.y - 2, doc.margin.side + doc.width, doc.y - 2, C.faint);
  }
  const fileName = `${ws.rag} - ${o.company.slice(0, 40)} Support Audit - ${worker} - ${shortDate(o.date)}.pdf`;
  return { pdf: finish(doc, fileName.replace(/\.pdf$/, "")), fileName };
}

/* ---------- Resident file review ---------- */

export function residentPlanPdf(run: RunResult, ref: string, o: { company: string; date: Date; signedOff?: { by: string; at: Date } | null }) {
  const r = run.residents.find((x) => x.ref === ref);
  if (!r) return null;
  const doc = newDoc(o.company, r.initials, "MANAGEMENT");
  title(doc, `Support Audit: ${r.initials}`, ctxLine(run, o.date));
  residentBlock(doc, r, { date: o.date, actionsTitle: "Action plan" });

  section(doc, "1. Document check");
  table(doc, [{ label: "Document", w: 120 }, { label: "Status", w: 70 }, { label: "What we found", w: doc.width - 190 }], documents(r).map((d) => [{ text: d.doc, bold: true }, { text: d.status, colour: STATUS_COLOUR[d.status] ?? C.ink, bold: true }, d.found]));
  if (r.ai?.riskReview.length) {
    section(doc, "2. Findings");
    findingsTable(doc, findingRows(r));
  }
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
  return finish(doc, residentFileName(r, o.company, o.date).replace(/\.pdf$/, ""));
}

export type { AiReview };
