import { A4, PdfDoc, hex, textWidth, wrap } from "../pdf";
import { C, bullets, cover, heading } from "../pro-pack-pdf";
import { DOC_CHECK_TYPES, type ResidentResult, type RunResult } from "./run";
import { DOC_TYPE_LABEL } from "./records";
import type { Finding } from "./checks";

/**
 * File Assurance PDFs, built on demand from a stored run and streamed to the
 * provider. Nothing is kept on RoomsNow: the download is the only copy.
 * Residents appear by initials only.
 */

const SEV: Record<Finding["sev"], [number, number, number]> = { CRITICAL: hex("#B42318"), HIGH: hex("#B54708"), MEDIUM: hex("#1666AA") };
const RATING_COLOUR: Record<string, [number, number, number]> = { MAJOR: hex("#B42318"), HIGH: hex("#B54708"), MEDIUM: hex("#1666AA"), OK: hex("#2E9E6B") };

export const TODAYS_RULES = [
  "Don't edit, delete or change the date of any existing record.",
  "Anything written late is a new note starting \"LATE ENTRY\", with today's date and the date it relates to.",
  "Use your own login only. Never share a login or write notes under someone else's name.",
  "Notes must describe real contact: what you did, what the resident said, and what happens next.",
];

export const BEFORE_SENDING = [
  "Nothing goes to the council or managing agent until a manager has signed off this plan.",
  "Don't alter records to make them match. Explain gaps in a dated manager note instead.",
  "Remove other residents' details and any login details before sharing documents.",
  "Keep a copy of exactly what was sent, and when.",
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

function newDoc(company: string, title: string) {
  return new PdfDoc({ top: 56, bottom: 64, side: 50 }, (d) => {
    if (d.pages.length === 1) return;
    d.rect(0, A4.h - 30, A4.w, 30, C.navy);
    d.text(`${company} · ${title}`.slice(0, 90), d.margin.side, A4.h - 19, 9, C.white, true);
    d.y = A4.h - 50;
  });
}

function finish(doc: PdfDoc, company: string) {
  return doc.toBuffer((d, i, total) => {
    d.text(`${company} · File Assurance · Confidential: contains resident information`, d.margin.side, 30, 8, C.faint);
    const p = `Page ${i + 1} of ${total}`;
    d.text(p, A4.w - d.margin.side - textWidth(p, 8), 30, 8, C.faint);
  });
}

/** A simple table: fixed column widths, text cut to fit each cell. */
function table(doc: PdfDoc, cols: { label: string; w: number }[], rows: { cells: string[]; colour?: [number, number, number] }[]) {
  const x0 = doc.margin.side;
  const size = 9;
  const head = () => {
    doc.ensure(40);
    doc.y -= 16;
    doc.rect(x0, doc.y - 5, doc.width, 18, C.paper);
    let x = x0 + 4;
    for (const c of cols) { doc.text(c.label, x, doc.y, size, C.navy, true); x += c.w; }
    doc.y -= 6;
  };
  head();
  for (const r of rows) {
    const lines = r.cells.map((cell, i) => wrap(cell, cols[i].w - 8, size).slice(0, 4));
    const h = Math.max(...lines.map((l) => l.length)) * 12 + 6;
    if (doc.y - h < doc.margin.bottom) { doc.addPage(); head(); }
    let x = x0 + 4;
    lines.forEach((l, i) => {
      l.forEach((line, j) => doc.text(line, x, doc.y - 12 - j * 12, size, i === 2 && r.colour ? r.colour : C.ink, i === 2 && Boolean(r.colour)));
      x += cols[i].w;
    });
    doc.y -= h;
    doc.line(x0, doc.y, x0 + doc.width, doc.y, C.mist);
  }
}

function findingsList(doc: PdfDoc, findings: Finding[]) {
  if (!findings.length) { doc.para("No issues found.", { color: C.soft, size: 10 }); return; }
  for (const f of findings) {
    doc.ensure(40);
    doc.y -= 4;
    doc.text(f.sev, doc.margin.side, doc.y - 10, 8, SEV[f.sev], true);
    doc.y -= 2;
    doc.para(f.title, { size: 10.5, bold: true, color: C.navy, x: doc.margin.side + 62, width: doc.width - 62 });
    doc.para(f.detail, { size: 9.5, color: C.ink, x: doc.margin.side + 62, width: doc.width - 62 });
    if (f.evidence) doc.para(`Evidence: "${f.evidence}"`, { size: 9, color: C.soft, x: doc.margin.side + 62, width: doc.width - 62 });
    if (f.file) doc.para(`Source: ${f.file}`, { size: 8.5, color: C.faint, x: doc.margin.side + 62, width: doc.width - 62, after: 4 });
  }
}

const main = (r: ResidentResult) => r.findings[0]?.title ?? "No issues";
const ACTIONS: Record<string, string> = {
  created_before_session: "Fact-finding meeting with the worker about when these notes were written. Don't change the dates.",
  backdated_after_request: "Fact-finding meeting about the records created after the request. Explain in a dated manager note.",
  star_after_request: "Explain the risk assessment update in a dated manager note.",
  edited_after_request: "Check the document's version history and record what changed and why.",
  other_resident: "Check how another resident's details got into this file. Treat as a possible data breach.",
  claim_gap: "Find out whether support happened in the gap. Add LATE ENTRY notes only for contact that really took place.",
  ai_link: "Ask the worker how the note was written. Notes must describe real contact.",
  credentials: "Remove the login details, change the password and log a data breach.",
  star_missing: "Complete a risk assessment / STAR this week.",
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
  unassigned: "Fill in 'Assigned To' on new notes.",
  repeated_note: "Write notes that describe what actually happened in each contact.",
  short_notes: "Notes need enough detail: who, what was discussed, what happens next.",
  unsigned: "Get the document signed by the resident and the worker.",
  licence_dates: "Check the licence dates against the move-in date and correct with a dated note.",
  no_phone: "Record and verify the resident's phone number.",
  no_primary_need: "Record the resident's primary support need.",
};
export const actionFor = (code: string) => ACTIONS[code] ?? "Review this finding and record what was done.";

/** Claude's headed "- " text as PDF paragraphs: headings bold, other lines indented. */
function aiSection(doc: PdfDoc, text: string) {
  for (const raw of text.split(/\n+/)) {
    const line = raw.replace(/^#+\s*|\*\*/g, "").trim();
    if (!line) continue;
    const bullet = line.startsWith("- ");
    const isHeading = !bullet && line.length < 45 && !/[.!?]$/.test(line);
    doc.para(bullet ? `• ${line.slice(2)}` : line, isHeading ? { size: 10.5, bold: true, color: C.navy } : { size: 9.5, color: C.ink, x: doc.margin.side + (bullet ? 10 : 0), width: doc.width - (bullet ? 10 : 0) });
  }
  doc.para("Written by Claude (AI) from redacted records. Check against the originals before acting.", { size: 8.5, color: C.faint, after: 4 });
}

export function managerSummaryPdf(run: RunResult, o: { company: string; date: Date; aiSummary?: string | null; changes?: { initials: string; was: string | null; now: string; fixed: number; added: number }[] }) {
  const doc = newDoc(o.company, "File Assurance summary");
  const r = run.residents;
  const count = (k: string) => r.filter((x) => x.rating === k).length;
  cover(doc, "File Assurance: manager summary", `${o.company} · ${r.length} residents checked · ${run.files.filter((f) => f.status === "CHECKED").length} files read`, { date: o.date, preparedFor: o.company }, "FILE ASSURANCE · CONFIDENTIAL");

  heading(doc, "Bottom line");
  doc.para(
    count("MAJOR")
      ? `${count("MAJOR")} resident file(s) have MAJOR issues and must not be sent anywhere until they've been looked into. ${count("HIGH")} more are HIGH. Start with the MAJOR files today.`
      : count("HIGH")
        ? `No MAJOR issues. ${count("HIGH")} file(s) are HIGH and need fixing this week.`
        : "No MAJOR or HIGH issues. Work through the smaller points below.",
    { color: C.ink, size: 11 },
  );
  doc.para(`MAJOR ${count("MAJOR")} · HIGH ${count("HIGH")} · MEDIUM ${count("MEDIUM")} · OK ${count("OK")}`, { color: C.soft, size: 10, after: 4 });

  if (o.aiSummary) {
    heading(doc, "AI breakdown");
    aiSection(doc, o.aiSummary);
  }

  heading(doc, "Residents");
  table(doc, [{ label: "Resident", w: 70 }, { label: "Worker", w: 105 }, { label: "Rating", w: 60 }, { label: "Moved in", w: 70 }, { label: "Main issue", w: 190 }], r.map((x) => ({ cells: [x.initials, x.worker, x.rating, x.movedIn ?? "—", main(x)], colour: RATING_COLOUR[x.rating] })));

  const byCode = new Map<string, { title: string; n: number }>();
  for (const x of r) for (const f of new Map(x.findings.map((f) => [f.code, f])).values()) byCode.set(f.code, { title: f.title, n: (byCode.get(f.code)?.n ?? 0) + 1 });
  const common = [...byCode.values()].filter((v) => v.n > 1).sort((a, b) => b.n - a.n);
  heading(doc, "Issues across several files");
  bullets(doc, common.length ? common.map((c) => `${c.title}: ${c.n} residents`) : ["None. Each issue appears in one file only."]);

  heading(doc, "Patterns by worker");
  const workers = [...new Set(r.map((x) => x.worker))];
  bullets(doc, workers.map((w) => {
    const mine = r.filter((x) => x.worker === w);
    const crit = mine.reduce((n, x) => n + x.findings.filter((f) => f.sev === "CRITICAL").length, 0);
    const high = mine.reduce((n, x) => n + x.findings.filter((f) => f.sev === "HIGH").length, 0);
    return `${w}: ${mine.length} resident(s), ${crit} critical and ${high} high findings${mine.some((x) => x.rating === "MAJOR") ? " — includes a MAJOR file" : ""}.`;
  }));

  heading(doc, "Plan by day");
  bullets(doc, [
    `Day 1: hold recorded fact-finding meetings for the MAJOR files (${r.filter((x) => x.rating === "MAJOR").map((x) => x.initials).join(", ") || "none"}). Send every worker their action plan.`,
    `Day 2: arrange a resident check by a different worker for each MAJOR file. Start on HIGH findings (${r.filter((x) => x.rating === "HIGH").map((x) => x.initials).join(", ") || "none"}).`,
    "Days 3–4: workers add LATE ENTRY notes and complete risk assessments; managers write dated manager notes.",
    "Day 5: run File Assurance again and compare. Sign off each resident's plan before anything is sent.",
  ], { numbered: false });

  if (o.changes?.length) {
    heading(doc, "Changes since the last check");
    bullets(doc, o.changes.map((c) => `${c.initials}: ${c.was ?? "new"} → ${c.now} (${c.fixed} fixed, ${c.added} new)`));
  }

  const skipped = run.files.filter((f) => f.status === "NOT_CHECKED");
  if (skipped.length) {
    heading(doc, "Not checked");
    bullets(doc, skipped.map((f) => `${f.name}: ${f.reason}`));
  }

  heading(doc, "Template: manager note for late or corrected records");
  bullets(doc, MANAGER_NOTE_TEMPLATE);
  return finish(doc, o.company);
}

export function workerPlanPdf(run: RunResult, worker: string, o: { company: string; date: Date; replyTo: string | null; deadline: Date }) {
  const mine = run.residents.filter((r) => r.worker === worker);
  const major = mine.some((r) => r.rating === "MAJOR");
  const doc = newDoc(o.company, `Action plan: ${worker}`);
  cover(doc, `Action plan for ${worker}`, `${mine.length} resident(s) · complete by ${o.deadline.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" })}`, { date: o.date, preparedFor: o.company }, major ? "MAJOR · ACTION REQUIRED" : "FILE ASSURANCE · ACTION PLAN");
  heading(doc, "Today's rules");
  bullets(doc, TODAYS_RULES);
  for (const r of mine) {
    heading(doc, `${r.initials} · ${r.rating}`);
    findingsList(doc, r.findings);
    if (r.findings.length) {
      doc.para("To do:", { size: 10, bold: true, color: C.navy });
      bullets(doc, [...new Set(r.findings.map((f) => actionFor(f.code)))].map((a) => `[  ]  ${a}`));
    }
  }
  heading(doc, "When you're done");
  doc.para(`Mark each action done in RoomsNow and add an explanation where asked.${o.replyTo ? ` Questions: reply to ${o.replyTo}.` : ""}`, { color: C.ink, size: 10.5 });
  return { pdf: finish(doc, o.company), fileName: `${major ? "MAJOR - " : ""}Action plan - ${worker}.pdf` };
}

export function residentPlanPdf(run: RunResult, ref: string, o: { company: string; date: Date; signedOff?: { by: string; at: Date } | null }) {
  const r = run.residents.find((x) => x.ref === ref);
  if (!r) return null;
  const doc = newDoc(o.company, `Resident ${r.initials}`);
  cover(doc, `Resident file check: ${r.initials}`, `Worker ${r.worker} · moved in ${r.movedIn ?? "unknown"} · rating ${r.rating}`, { date: o.date, preparedFor: o.company }, "FILE ASSURANCE · RESIDENT PLAN");
  heading(doc, "Document check");
  table(doc, [{ label: "Document", w: 220 }, { label: "", w: 30 }, { label: "Status", w: 245 }], DOC_CHECK_TYPES.map((k) => ({
    cells: [DOC_TYPE_LABEL[k], "", r.docCheck[k]],
    colour: r.docCheck[k] === "OK" ? RATING_COLOUR.OK : r.docCheck[k] === "Issues" ? RATING_COLOUR.HIGH : RATING_COLOUR.MAJOR,
  })));
  heading(doc, "Findings");
  findingsList(doc, r.findings);
  heading(doc, "What's working");
  bullets(doc, r.working.length ? r.working : ["Nothing confirmed yet."]);
  if (r.aiAnalysis) {
    heading(doc, "In-depth analysis of notes and risk assessments (AI)");
    aiSection(doc, r.aiAnalysis);
  }
  heading(doc, "Actions");
  table(doc, [{ label: "Action", w: 300 }, { label: "Owner", w: 110 }, { label: "Deadline", w: 85 }], [...new Set(r.findings.map((f) => actionFor(f.code)))].map((a, i) => ({
    cells: [a, /meeting|manager note|data breach/i.test(a) ? "Manager" : r.worker, new Date(o.date.getTime() + (i < 2 ? 1 : 5) * 86_400_000).toLocaleDateString("en-GB", { timeZone: "Europe/London" })],
  })));
  heading(doc, "Conversations to have");
  bullets(doc, [
    `A recorded fact-finding meeting with ${r.worker}: go through each finding and note their explanation.`,
    "A resident check by a different worker: confirm the support the resident has actually received.",
  ]);
  heading(doc, "Before anything is sent");
  bullets(doc, BEFORE_SENDING);
  heading(doc, "Manager sign-off");
  doc.para(o.signedOff ? `Signed off by ${o.signedOff.by} on ${o.signedOff.at.toLocaleDateString("en-GB", { timeZone: "Europe/London" })}.` : "Signed: ______________________   Name: ______________________   Date: ____________", { color: C.ink, size: 10.5 });
  return finish(doc, o.company);
}
