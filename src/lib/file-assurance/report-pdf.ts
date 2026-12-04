import { A4, PdfDoc, hex, textWidth, wrap } from "../pdf";
import { C, bullets } from "../pro-pack-pdf";
import { DOC_CHECK_TYPES, type ResidentResult, type RunResult } from "./run";
import { DOC_TYPE_LABEL } from "./records";
import type { Finding } from "./checks";
import { readOverview, type AiOverview, type AiReview } from "./ai";

/**
 * File Audit PDFs, built on demand from a stored run and streamed to the
 * provider. Nothing is kept on RoomsNow: the download is the only copy.
 * Residents appear by initials only.
 *
 * The layout follows a manager's own file review: a short summary of the
 * concerns, a document check, numbered findings with evidence, what's
 * working, an action plan with owners and deadlines, the conversations to
 * have, and the rules for anything sent out. When AI reading is on, Claude's
 * review fills these sections; otherwise they're built from the rule checks.
 */

type RGB = [number, number, number];
const RED = hex("#B42318"), AMBER = hex("#B54708"), BLUE = hex("#1666AA"), GREEN = hex("#2E9E6B"), GREY = hex("#667085");
const SEV: Record<string, RGB> = { CRITICAL: RED, Critical: RED, HIGH: AMBER, High: AMBER, MEDIUM: BLUE, Medium: BLUE };
const RATING_COLOUR: Record<string, RGB> = { MAJOR: RED, HIGH: AMBER, MEDIUM: BLUE, OK: GREEN };
const STATUS_COLOUR: Record<string, RGB> = { OK: GREEN, Issues: AMBER, Unreliable: RED, Missing: RED, "N/A": GREY };
const SEV_LABEL: Record<string, string> = { CRITICAL: "Critical", HIGH: "High", MEDIUM: "Medium", NOTE: "Note" };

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

type Cell = string | { text: string; colour?: RGB; bold?: boolean };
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

function ctxLine(run: RunResult, date: Date, due?: string) {
  const c = run.context ?? {};
  return [c.requestedBy ? `${c.requestedBy} request${c.requestDate ? ` of ${c.requestDate}` : ""}` : c.requestDate ? `Records requested ${c.requestDate}` : "File check", `Checked ${fmtDate(date)}`, due ?? (c.dueBy ? `Due: ${c.dueBy}` : null)].filter(Boolean).join(" | ");
}

/* ---------- Manager summary ---------- */

export function managerSummaryPdf(run: RunResult, o: { company: string; date: Date; aiSummary?: string | null; overview?: AiOverview | null; changes?: { initials: string; was: string | null; now: string; fixed: number; added: number }[] }) {
  const doc = newDoc(o.company, "summary", "MANAGEMENT");
  const r = run.residents;
  const count = (k: string) => r.filter((x) => x.rating === k).length;
  title(doc, `File check: ${r.length} resident${r.length === 1 ? "" : "s"}`, ctxLine(run, o.date));

  const overview = o.overview ?? readOverview(o.aiSummary);
  const tier = run.access?.tier;
  if (tier && tier !== "OVERSIGHT" && !r.some((x) => x.ai)) callout(doc, "Claude's review didn't run", `This was a ${tier === "INTENSE" ? "Intense" : "Mild"} audit, but the AI review couldn't be completed, so this report has the automatic rule checks only. The AI part of the price was refunded as credits. Run the check again to get the full review.`, AMBER);
  const auto = `${count("MAJOR")} of ${r.length} files are MAJOR, ${count("HIGH")} HIGH, ${count("MEDIUM")} MEDIUM and ${count("OK")} OK. ${
    count("MAJOR") ? "MAJOR files must not be sent anywhere until they've been looked into. " : ""
  }Recommendation: don't present anything written late as made at the time. Before confirming to anyone, add a short dated manager note to each affected file explaining when it was completed and why.`;
  callout(doc, "Summary", overview?.summary || auto, count("MAJOR") ? RED : count("HIGH") ? AMBER : GREEN);
  para(doc, `MAJOR ${count("MAJOR")} · HIGH ${count("HIGH")} · MEDIUM ${count("MEDIUM")} · OK ${count("OK")}`, { size: 9, color: C.soft });

  section(doc, "1. At a glance");
  table(doc, [{ label: "Resident", w: 56 }, { label: "Worker", w: 82 }, { label: "Moved in", w: 62 }, { label: "Rating", w: 54 }, { label: "Main issue", w: doc.width - 254 }], r.map((x) => [
    { text: x.initials, bold: true }, x.worker, x.movedIn ?? "—", { text: x.rating, colour: RATING_COLOUR[x.rating], bold: true }, mainIssue(x),
  ]));

  section(doc, "2. Issues across several files");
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
  if (issues.length) table(doc, [{ label: "Issue", w: 170 }, { label: "Residents", w: 140 }, { label: "Fix before anything is sent", w: doc.width - 310 }], issues.map((i) => [{ text: i.issue, bold: true }, i.residents, i.fix]));
  else para(doc, "None. Each issue appears in one file only.", { color: C.soft });

  section(doc, "3. Resident findings");
  for (const x of r) {
    doc.ensure(70);
    doc.y -= 8;
    para(doc, `${x.initials} · worker: ${x.worker} · moved in ${x.movedIn ?? "unknown"} · ${x.notes} notes · ${x.rating}`, { size: 10.5, bold: true, color: RATING_COLOUR[x.rating] ?? C.navy });
    findingsTable(doc, findingRows(x));
    const today = actions(x).slice(0, 4).map((a) => clean(a.action));
    if (today.length) para(doc, `Do now: ${today.join(" • ")}`, { size: 9.5, color: C.navy, after: 4 });
  }

  section(doc, "4. Wording for the manager note (adapt per file)");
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
  para(doc, `Method: ${run.files.length} files uploaded, ${run.files.length - skipped.length} read${ocr ? ` (${ocr} from scans)` : ""}. Created dates come from the exports and file dates. ${r.some((x) => x.ai) ? "Each file was also read in full by Claude (AI) from redacted records; check its points against the originals before acting." : "Automatic rule checks only; read a sample of notes for quality."}`, { size: 8.5, color: C.faint });
  return finish(doc, `File check summary – ${fmtDate(o.date)}`);
}

/* ---------- Worker action plan ---------- */

export function workerPlanPdf(run: RunResult, worker: string, o: { company: string; date: Date; replyTo: string | null; deadline: Date }) {
  const mine = run.residents.filter((r) => r.worker === worker);
  const major = mine.some((r) => r.rating === "MAJOR");
  const doc = newDoc(o.company, worker, "STAFF");
  const due = fmtDate(o.deadline, true);
  title(doc, `Action Plan: ${worker}`, ctxLine(run, o.date, `Complete by ${due}`));
  const c = run.context ?? {};
  para(doc, `Hi ${firstName(worker)}, ${c.requestedBy ? `${c.requestedBy} asked${c.requestDate ? ` on ${c.requestDate}` : ""} for records for` : "I've checked the records for"} your resident${mine.length === 1 ? "" : "s"} below. ${c.requestedBy ? "I've checked the support logs, risk assessments and documents. " : ""}Please complete the actions in this document by ${due} and reply to me when they're done.`, { size: 10.5, after: 6 });

  section(doc, "Rules for today");
  bullets(doc, TODAYS_RULES.map(clean), { size: 9.5 });

  for (const r of mine) {
    section(doc, `${r.initials} · ${r.rating}`);
    para(doc, mainIssue(r), { size: 10, bold: true, color: RATING_COLOUR[r.rating] ?? C.navy, after: 2 });
    findingsTable(doc, findingRows(r));
    const yours = actions(r).filter((a) => !/manager|another|different|other worker/i.test(a.owner));
    para(doc, "Your actions", { size: 10.5, bold: true, color: C.navy });
    bullets(doc, (yours.length ? yours : [{ action: "Read through this resident's recent notes and check each one says what support was given.", owner: worker, by: "" }]).map((a) => clean(`[  ]  ${a.action}${a.by ? ` (by ${byWhen(a.by, o.date)})` : ""}`)), { size: 9.5 });
  }

  section(doc, "When you've finished");
  para(doc, `Reply ${o.replyTo ? `to ${o.replyTo} ` : ""}by ${due} with: (1) which actions are done, (2) your explanation notes, and (3) anything you couldn't do and why. Mark each action done in RoomsNow as you go.`, { size: 10.5 });
  return { pdf: finish(doc, `Action plan – ${worker} – ${fmtDate(o.date)}`), fileName: `${major ? "MAJOR - " : ""}Action plan - ${worker}.pdf` };
}

/* ---------- Resident action plan ---------- */

export function residentPlanPdf(run: RunResult, ref: string, o: { company: string; date: Date; signedOff?: { by: string; at: Date } | null }) {
  const r = run.residents.find((x) => x.ref === ref);
  if (!r) return null;
  const doc = newDoc(o.company, r.initials, "MANAGEMENT");
  title(doc, `Action Plan: ${r.initials}`, ctxLine(run, o.date));
  callout(doc, r.rating === "OK" ? "NO MAJOR CONCERNS" : `${r.rating} CONCERNS`, headline(r), RATING_COLOUR[r.rating] ?? BLUE);

  const c = run.context ?? {};
  table(doc, [{ label: "", w: 120 }, { label: "", w: doc.width - 120 }], [
    [{ text: "Resident", bold: true }, r.initials],
    [{ text: "Support worker", bold: true }, r.worker],
    [{ text: "Moved in", bold: true }, r.movedIn ?? "Not found in the records"],
    ...(c.requestedBy || c.requestDate ? [[{ text: "Requested by", bold: true }, `${c.requestedBy ?? "—"}${c.requestDate ? ` on ${c.requestDate}` : ""}${c.dueBy ? ` · due ${c.dueBy}` : ""}`] as Cell[]] : []),
    [{ text: "Records checked", bold: true }, `${r.notes} support notes · rating ${r.rating}`],
  ]);

  section(doc, "1. Document check");
  table(doc, [{ label: "Document", w: 120 }, { label: "Status", w: 70 }, { label: "What we found", w: doc.width - 190 }], documents(r).map((d) => [{ text: d.doc, bold: true }, { text: d.status, colour: STATUS_COLOUR[d.status] ?? C.ink, bold: true }, d.found]));

  section(doc, "2. Findings");
  findingsTable(doc, findingRows(r));

  if (r.ai?.riskReview.length) {
    section(doc, "3. Risk assessment review");
    table(doc, [{ label: "Risk area", w: 100 }, { label: "Score / review", w: 100 }, { label: "Review", w: doc.width - 200 }], r.ai.riskReview.map((x) => [{ text: x.area, bold: true }, x.score, x.verdict]));
  }
  const n = r.ai?.riskReview.length ? 4 : 3;

  section(doc, `${n}. What is working`);
  const working = r.ai?.working.length ? r.ai.working : r.working;
  bullets(doc, (working.length ? working : ["Nothing confirmed yet."]).map(clean), { size: 9.5 });

  section(doc, `${n + 1}. Action plan`);
  table(doc, [{ label: "Action", w: doc.width - 190 }, { label: "Owner", w: 95 }, { label: "By", w: 95 }], actions(r).map((a) => [a.action, a.owner, byWhen(a.by, o.date)]));

  section(doc, `${n + 2}. Conversations to have`);
  for (const cv of conversations(r)) {
    doc.ensure(60);
    para(doc, cv.with, { size: 10.5, bold: true, color: C.navy });
    if (cv.why) para(doc, `Why: ${cv.why}`, { size: 9.5, color: C.soft });
    bullets(doc, cv.questions.map(clean), { size: 9.5 });
    if (cv.record) para(doc, `Record: ${cv.record}`, { size: 9.5, color: C.soft, after: 6 });
  }

  section(doc, "Before anything is sent");
  bullets(doc, BEFORE_SENDING.map(clean), { size: 9.5 });
  doc.y -= 10;
  para(doc, o.signedOff ? `Signed off by ${o.signedOff.by} on ${fmtDate(o.signedOff.at)}.` : "Manager: ______________________   Signed: ______________   Date: ________", { size: 10 });
  if (r.ai) para(doc, "Sections marked from the full read of the notes were written by Claude (AI) from redacted records. Check them against the originals before acting.", { size: 8, color: C.faint });
  return finish(doc, `Action plan – ${r.initials} – ${fmtDate(o.date)}`);
}

export type { AiReview };
