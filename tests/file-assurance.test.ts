import assert from "node:assert/strict";
import test from "node:test";
import { deflateRawSync } from "node:zlib";
import { extract, decodeText, docxText, xlsxSheets, pdfText } from "../src/lib/file-assurance/extract";
import { classify, parseDate, readDoc, readTable, residentFromFileName, formFields, signatureState, type Doc } from "../src/lib/file-assurance/records";
import { checkResident, copiedRecords, rate, DEFAULT_THRESHOLDS, type Finding } from "../src/lib/file-assurance/checks";
import { redact, hasCredentials } from "../src/lib/file-assurance/redact";
import { runAudit, compareRuns } from "../src/lib/file-assurance/run";
import { PdfDoc, hex } from "../src/lib/pdf";

/* ---------- Fixture builders (in memory, so no binary files in the repo) ---------- */

function zip(files: Record<string, string>) {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = deflateRawSync(Buffer.from(text, "utf8"));
    const n = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(data.length, 18); local.writeUInt16LE(n.length, 26);
    locals.push(local, n, data);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(data.length, 20); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    central.push(c, n);
    offset += 30 + n.length + data.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}

const cell = (t: string) => `<w:tc><w:p><w:r><w:t>${t}</w:t></w:r></w:p></w:tc>`;
const docx = (rows: [string, string][], para = "") =>
  zip({ "word/document.xml": `<w:document><w:body>${para ? `<w:p><w:r><w:t>${para}</w:t></w:r></w:p>` : ""}<w:tbl>${rows.map(([a, b]) => `<w:tr>${cell(a)}${cell(b)}</w:tr>`).join("")}</w:tbl></w:body></w:document>` });

const RMS_HEADER = "Support Date,Support Type,Mode,Duration,Created By,Created On,Assign To,Full Details";
const win1252 = (s: string) => Buffer.from([...s].map((ch) => (ch === "£" ? 0xa3 : ch === "’" ? 0x92 : ch.charCodeAt(0))));
const NOTE = "Met with resident at the property to review budgeting, discussed food shopping plans and the next steps for the college application this term.";

/* ---------- Formats ---------- */

test("reads a Windows-1252 RMS support log export", () => {
  const csv = win1252(`${RMS_HEADER}\r\n24-NOV-2026 15:00,Support,Face to Face,60,Amy Lee,24-NOV-2026 16:10,Amy Lee,"Resident’s rent £20 short, ${NOTE}"\r\n`);
  assert.match(decodeText(csv), /Resident’s rent £20/);
  const ex = extract("support_logs_John Smith_241126_1610.csv", csv);
  assert.equal(ex.kind, "table");
  const t = readTable((ex as { rows: string[][] }).rows, "x.csv");
  assert.equal(t.logs.length, 1);
  assert.equal(t.logs[0].sessionAt?.toISOString(), "2026-11-24T15:00:00.000Z");
  assert.equal(t.logs[0].createdBy, "Amy Lee");
  assert.equal(residentFromFileName("support_logs_John Smith_241126_1610.csv"), "John Smith");
  assert.equal(residentFromFileName("STAR_John_Smith_241126_1610.csv"), "John Smith");
});

test("reads a STAR export and a semicolon CSV", () => {
  const t = readTable([["Situation", "Trigger", "Assessment Level (1-5)", "Action", "Due Date", "Updated On", "Updated By"], ["Mental health", "x", "3", "y", "01-DEC-2026", "01-SEP-2026 10:00", "Amy Lee"]], "s.csv");
  assert.equal(t.star.length, 1);
  assert.equal(t.star[0].level, 3);
  const ex = extract("notes.csv", Buffer.from("Session date;Worker;Notes\n01/11/2026;Bo;Hello there\n"));
  assert.equal((ex as { rows: string[][] }).rows[1][2], "Hello there");
});

test("reads a Word form with tables and classifies it", () => {
  const buf = docx([["Date of Support Session", "12/11/2026"], ["Name of Support Worker", "Amy Lee"], ["Name of resident", "John Smith"]], "Support Session Record");
  const text = docxText(buf);
  assert.match(text, /Date of Support Session \| 12\/11\/2026/);
  const d = readDoc("note.docx", text);
  assert.equal(d.type, "SESSION_NOTE");
  assert.equal(d.resident, "John Smith");
  assert.equal(d.worker, "Amy Lee");
  assert.equal(d.date?.toISOString().slice(0, 10), "2026-11-12");
});

test("reads an xlsx sheet with shared strings and date serials", () => {
  const buf = zip({
    "xl/workbook.xml": '<workbook><sheets><sheet name="Logs" sheetId="1"/></sheets></workbook>',
    "xl/sharedStrings.xml": "<sst><si><t>Session Date</t></si><si><t>Notes</t></si><si><t>Visited</t></si></sst>",
    "xl/worksheets/sheet1.xml": '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2"><v>46338</v></c><c r="B2" t="s"><v>2</v></c></row></sheetData></worksheet>',
  });
  const sheets = xlsxSheets(buf);
  assert.equal(sheets[0].name, "Logs");
  const t = readTable(sheets[0].rows, "w.xlsx");
  assert.equal(t.logs[0].details, "Visited");
  assert.equal(t.logs[0].sessionAt?.toISOString().slice(0, 10), "2026-11-12");
});

test("reads text from a generated PDF and reports a scanned PDF as not checked", () => {
  const doc = new PdfDoc();
  doc.para("Risk Assessment for resident. Review date: 01/01/2027. Completed by Amy Lee.", { color: hex("#000000") });
  const text = pdfText(doc.toBuffer());
  assert.match(text, /Risk Assessment/);
  assert.equal(classify("ra.pdf", text), "RISK_ASSESSMENT");
  const scanned = Buffer.from("%PDF-1.4\n1 0 obj<</Type/XObject/Subtype/Image/Width 10/Height 10/Length 4>>stream\nabcd\nendstream endobj\n%%EOF");
  const ex = extract("scan.pdf", scanned);
  assert.equal(ex.kind, "skip");
  assert.match((ex as { reason: string }).reason, /no readable text/);
});

test("refuses programs, macros, archives and old formats with a reason", () => {
  for (const name of ["a.exe", "b.xlsm", "c.docm", "d.zip"]) assert.equal(extract(name, Buffer.from("x")).kind, "skip");
  assert.match((extract("e.doc", Buffer.from("x")) as { reason: string }).reason, /docx/);
  assert.match((extract("photo.jpg", Buffer.from("x")) as { reason: string }).reason, /no readable text/);
  assert.equal(extract("renamed.pdf", Buffer.from("MZ\x90\x00")).kind, "skip");
});

test("parses the date formats records use", () => {
  assert.equal(parseDate("24-NOV-2026 15:00")?.toISOString(), "2026-11-24T15:00:00.000Z");
  assert.equal(parseDate("3/2/26 9:05 pm")?.toISOString(), "2026-02-03T21:05:00.000Z");
  assert.equal(parseDate("5 March 2026")?.toISOString().slice(0, 10), "2026-03-05");
  assert.equal(parseDate("nonsense"), null);
  assert.equal(formFields("Primary support need:\nPhone: 07700 900123")["primary support need"], "");
});

test("redacts identifiers and spots login details", () => {
  const out = redact("NI AB123456C, DOB: 01/02/1990, sort 12-34-56, password: hunter2. John Smith said hi", ["John Smith"]);
  assert.doesNotMatch(out, /AB123456C|1990|12-34-56|hunter2|John Smith/);
  assert.match(out, /JS said hi/);
  assert.ok(hasCredentials("Login details - username: jsmith password: abc123"));
});

/* ---------- Checks ---------- */

const d = (s: string) => parseDate(s)!;
const now = d("01-DEC-2026 12:00");
const log = (session: string, created: string, extra: Partial<{ details: string; createdBy: string; assignedTo: string | null; mode: string; type: string }> = {}) => ({
  sessionAt: d(session), createdAt: d(created), type: extra.type ?? "Support", mode: extra.mode ?? "Face to Face", createdBy: extra.createdBy ?? "Amy Lee", assignedTo: extra.assignedTo === undefined ? "Amy Lee" : extra.assignedTo, details: extra.details ?? NOTE, file: "logs.csv",
});
const goodStar = [{ area: "Mental health", level: 3, dueAt: d("01-FEB-2027"), updatedAt: d("05-NOV-2026"), updatedBy: "Amy Lee", file: "star.csv" }];
const weekly = ["03-NOV-2026", "10-NOV-2026", "17-NOV-2026", "24-NOV-2026"].map((s) => log(`${s} 10:00`, `${s} 15:00`));
const codes = (f: Finding[]) => f.map((x) => x.code);
const check = (over: Partial<Parameters<typeof checkResident>[0]>, ctx: Partial<Parameters<typeof checkResident>[1]> = {}) =>
  checkResident({ name: "John Smith", logs: weekly, star: goodStar, docs: [], others: [], ...over }, { now, fileModified: {}, ...ctx }, DEFAULT_THRESHOLDS);

test("a clean file has no findings and rates OK", () => {
  const f = check({}, { now: d("26-NOV-2026 12:00") });
  assert.deepEqual(codes(f), []);
  assert.equal(rate(f), "OK");
});

test("critical: note created before its session", () => {
  assert.ok(codes(check({ logs: [...weekly, log("20-NOV-2026 15:00", "20-NOV-2026 14:00")] })).includes("created_before_session"));
});

test("critical: records created after the request date for earlier sessions, and edited documents", () => {
  const f = check({ logs: [...weekly, log("05-NOV-2026 10:00", "28-NOV-2026 09:00")], docs: [{ type: "SUPPORT_PLAN", text: "Support plan signed", fields: {}, file: "plan.docx", worker: null, date: null }] }, { requestDate: d("27-NOV-2026"), fileModified: { "plan.docx": d("29-NOV-2026") } });
  assert.ok(codes(f).includes("backdated_after_request"));
  assert.ok(codes(f).includes("edited_after_request"));
  assert.equal(rate(f), "MAJOR");
});

test("critical: another resident's name, AI links, claim gaps and credentials", () => {
  const logs = [...weekly, log("25-NOV-2026 10:00", "25-NOV-2026 11:00", { details: `${NOTE} Mary Jones was also present. See https://chatgpt.com/share/x password: abc12` })];
  const f = codes(check({ logs, others: ["Mary Jones"] }, { claimStart: d("01-SEP-2026"), claimEnd: d("30-NOV-2026") }));
  for (const c of ["other_resident", "ai_link", "claim_gap", "credentials"]) assert.ok(f.includes(c), c);
});

test("high: STAR missing, late, overdue and blank", () => {
  assert.ok(codes(check({ star: [] })).includes("star_missing"));
  const late = codes(check({ logs: [log("01-JUL-2026 10:00", "01-JUL-2026 11:00"), ...weekly] }));
  assert.ok(late.includes("star_late"));
  const f = codes(check({ star: [{ ...goodStar[0], dueAt: d("01-OCT-2026") }, { ...goodStar[0], area: "Money", level: null }] }));
  assert.ok(f.includes("star_overdue"));
  assert.ok(f.includes("star_blank"));
});

test("high: late notes, bulk same-day entries and no in-person sessions", () => {
  const bulk = ["01", "02", "03", "04"].map((x) => log(`${x}-NOV-2026 10:00`, "20-NOV-2026 09:00"));
  const f = codes(check({ logs: bulk }));
  assert.ok(f.includes("late_notes"));
  assert.ok(f.includes("bulk_same_day"));
  const phone = codes(check({ logs: weekly.map((l) => ({ ...l, mode: "Phone" })) }));
  assert.ok(phone.includes("no_in_person"));
  const gap = codes(check({ logs: [log("01-OCT-2026 10:00", "01-OCT-2026 11:00"), ...weekly] }));
  assert.ok(gap.includes("no_in_person"));
});

test("high: disclosure with no follow-up, but not when a referral is recorded", () => {
  const disclosed = [...weekly, log("20-NOV-2026 10:00", "20-NOV-2026 11:00", { details: `${NOTE} Resident said they have been going without food this week.` })];
  assert.ok(codes(check({ logs: disclosed, star: [{ ...goodStar[0], updatedAt: d("01-OCT-2026") }] })).includes("disclosure_no_action"));
  const referred = [...disclosed, log("21-NOV-2026 10:00", "21-NOV-2026 11:00", { details: `${NOTE} Referred to the food bank today.` })];
  assert.ok(!codes(check({ logs: referred, star: [{ ...goodStar[0], updatedAt: d("01-OCT-2026") }] })).includes("disclosure_no_action"));
});

test("high: exit form without a leaving date or Housing Benefit cancellation", () => {
  const f = codes(check({ docs: [{ type: "EXIT_FORM", text: "Exit form", fields: {}, file: "exit.docx", worker: null, date: null }] }));
  assert.ok(f.includes("exit_no_date"));
  assert.ok(f.includes("exit_no_hb"));
});

test("medium: shared logins, blank assigned to, repeated one-liners, short notes", () => {
  const welfare = Array.from({ length: 5 }, (_, i) => log(`${10 + i}-NOV-2026 10:00`, `${10 + i}-NOV-2026 11:00`, { details: "Welfare check, all fine.", createdBy: "Office", assignedTo: "" }));
  const f = codes(check({ logs: [...weekly, ...welfare] }));
  for (const c of ["shared_login", "unassigned", "repeated_note", "short_notes"]) assert.ok(f.includes(c), c);
});

test("medium: unsigned plans, licence dates, phone and primary need", () => {
  const f = codes(check({
    docs: [
      { type: "LICENCE", text: "Licence agreement", fields: { "start date": "01/10/2026", "licence start date": "03/10/2026", signature: "" }, file: "lic.docx", worker: null, date: null },
      { type: "NEEDS_ASSESSMENT", text: "Needs assessment", fields: { "primary support need": "" }, file: "na.docx", worker: null, date: null },
    ],
  }));
  for (const c of ["unsigned", "licence_dates", "no_phone", "no_primary_need"]) assert.ok(f.includes(c), c);
});

test("signatures: a picture, a typed name in the next box or line, an e-signature; blank lines and dots are not", () => {
  const picture = zip({ "word/document.xml": `<w:document><w:body><w:p><w:r><w:t>Support plan</w:t></w:r></w:p><w:tbl><w:tr>${cell("Resident signature")}<w:tc><w:p><w:r><w:drawing><pic:pic><a:blip r:embed="rId5"/></pic:pic></w:drawing></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>` });
  const pictureText = docxText(picture);
  assert.match(pictureText, /Resident signature \| \[image\]/);
  assert.equal(signatureState(pictureText), "signed");
  assert.equal(signatureState("Signature:\nAmy Lee\nDate: 01/12/2026"), "signed");
  assert.equal(signatureState("Tenant Name | Signature | Date\nJohn Smith | J Smith | 01/12/2026"), "signed");
  assert.equal(signatureState("Envelope ID 123\nDocuSigned by:\nRisk assessment"), "signed");
  assert.equal(signatureState("Resident signature: ____________________ Date: 07/12/2026"), "unsigned");
  assert.equal(signatureState("Applicant Signature:……………….. ………Date…………………………."), "unsigned");
  assert.equal(signatureState("Signed: | Date:"), "unsigned");
  assert.equal(signatureState("Date Completed: | | Resident Signature:\nSupport Worker Name: | | Support Worker Signature:"), "unsigned");
  assert.equal(signatureState("Complete and sign the SD-1 at sign-up."), "no_box");
  // PDFs: a picture placed beside the label, and a digital signature field.
  const pdf = (body: string) => Buffer.from(`%PDF-1.4\n${body}\n%%EOF`);
  const content = "BT /F1 12 Tf 72 700 Td (Resident signature:) Tj ET q 100 0 0 30 200 695 cm /Im1 Do Q";
  const withImage = pdf(`1 0 obj<</Type/Page/Resources<</XObject<</Im1 2 0 R>>>>/Contents 3 0 R>>endobj\n2 0 obj<</Type/XObject/Subtype/Image/Width 1/Height 1/Length 1>>stream\nx\nendstream endobj\n3 0 obj<</Length ${content.length}>>stream\n${content}\nendstream endobj`);
  assert.match(pdfText(withImage), /Resident signature: \[image\]/);
  assert.equal(signatureState(pdfText(withImage)), "signed");
  const blank = "BT /F1 12 Tf 72 700 Td (Resident signature: ________) Tj ET";
  const digital = pdf(`1 0 obj<</Length ${blank.length}>>stream\n${blank}\nendstream endobj\n2 0 obj<</FT/Sig/T(Sig1)/V 3 0 R>>endobj\n3 0 obj<</Type/Sig>>endobj`);
  assert.equal(signatureState(pdfText(digital)), "signed");
  assert.equal(signatureState(pdfText(pdf(`1 0 obj<</Length ${blank.length}>>stream\n${blank}\nendstream endobj`))), "unsigned");
  // The rule check: signed forms pass, a scan that can't show a handwritten signature isn't flagged.
  const plan = (text: string, signature?: Doc["signature"]) => ({ type: "SUPPORT_PLAN" as const, text, fields: {}, file: "plan.docx", worker: null, date: null, signature });
  assert.ok(!codes(check({ docs: [plan(pictureText)] })).includes("unsigned"));
  assert.ok(codes(check({ docs: [plan("Resident signature: ______")] })).includes("unsigned"));
  assert.ok(!codes(check({ docs: [plan("Resident signature: ______", "unknown")] })).includes("unsigned"));
});

/* ---------- Whole runs ---------- */

test("a run groups files by resident, stores initials only and lists unreadable files", () => {
  const logs = win1252(`${RMS_HEADER}\r\n${["03", "10", "17", "24"].map((x) => `${x}-NOV-2026 10:00,Support,Face to Face,60,Amy Lee,${x}-NOV-2026 15:00,Amy Lee,"${NOTE}"`).join("\r\n")}\r\n`);
  const result = runAudit("company-a", [
    { name: "support_logs_John Smith_241126_1610.csv", data: logs },
    { name: "STAR_John Smith_241126_1610.csv", data: Buffer.from("Situation,Assessment Level (1-5),Due Date,Updated On,Updated By\nMental health,3,01-FEB-2027,05-NOV-2026 10:00,Amy Lee\n") },
    { name: "photo.jpg", data: Buffer.from("x") },
  ], { thresholds: DEFAULT_THRESHOLDS, now: d("26-NOV-2026 12:00") });
  assert.equal(result.residents.length, 1);
  assert.equal(result.residents[0].initials, "JS");
  assert.equal(result.residents[0].worker, "Amy Lee");
  assert.equal(result.work?.residents, 1);
  assert.ok(result.work!.notes > 0 && result.work!.words > 0, "the batch is weighed for pricing");
  assert.equal(result.files.find((f) => f.name.endsWith(".jpg"))?.status, "NOT_CHECKED");
  const stored = JSON.stringify(result);
  assert.doesNotMatch(stored, /John|Smith/);
  assert.doesNotMatch(stored, /college application/);
  assert.equal(result.files[0].sha256.length, 64);
});

test("re-check shows what changed since the last run", () => {
  const before = { residents: [{ ref: "r1", initials: "JS", rating: "MAJOR", findings: [{ code: "ai_link" }, { code: "late_notes" }] }], files: [] } as never;
  const after = { residents: [{ ref: "r1", initials: "JS", rating: "HIGH", findings: [{ code: "late_notes" }] }], files: [] } as never;
  assert.deepEqual(compareRuns(before, after)[0], { ref: "r1", initials: "JS", was: "MAJOR", now: "HIGH", fixed: 1, added: 0 });
});

/* ---------- Safety, OCR helpers, AI parsing, cloud tokens ---------- */

import { activeContent } from "../src/lib/file-assurance/safety";
import { needsOcr, pdfJpegs } from "../src/lib/file-assurance/extract";
import { aiPrompt, overviewPrompt, parseAiReply, parseOverview, readOverview } from "../src/lib/file-assurance/ai";
import { managerSummaryPdf, residentPlanPdf, workerPlanPdf } from "../src/lib/file-assurance/report-pdf";
import { openToken, sealToken } from "../src/lib/file-assurance/cloud";

test("refuses macros, embedded objects and scripted PDFs, allows plain documents", () => {
  const plain = docx([["Name of resident", "John Smith"]]);
  assert.equal(activeContent("a.docx", plain), null);
  assert.match(activeContent("a.docx", zip({ "word/document.xml": "<w:document/>", "word/vbaProject.bin": "x" }))!, /macros/);
  assert.match(activeContent("a.xlsx", zip({ "xl/workbook.xml": "<workbook/>", "xl/embeddings/oleObject1.bin": "x" }))!, /embedded/);
  assert.match(activeContent("a.pdf", Buffer.from("%PDF-1.4 << /OpenAction << /S /J#61vaScript /JS (app.alert(1)) >> >>"))!, /scripts/);
  assert.match(activeContent("a.rtf", Buffer.from("{\\rtf1 {\\object\\objemb {\\objdata 0105}}}"))!, /embedded/);
  assert.equal(extract("a.docm", Buffer.from("x")).kind, "skip");
  assert.equal(extract("macro.docx", zip({ "word/document.xml": "<w:document/>", "word/vbaProject.bin": "x" })).kind, "skip");
});

test("finds the JPEG pages inside a scanned PDF and only tries OCR on scans", () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);
  const pdf = Buffer.concat([Buffer.from("%PDF-1.4\n1 0 obj<</Type/XObject/Subtype/Image/Width 10/Height 10/Filter/DCTDecode/Length 9>>stream\n"), jpeg, Buffer.from("\nendstream endobj\n%%EOF")]);
  assert.deepEqual(pdfJpegs(pdf)[0].subarray(0, 9), jpeg);
  assert.ok(needsOcr("scan.pdf", pdf));
  assert.ok(needsOcr("photo.JPG", Buffer.from("x")));
  assert.ok(!needsOcr("photo.heic", Buffer.from("x")));
  assert.ok(!needsOcr("notes.docx", docx([["a", "b"]])));
});

test("scan text from OCR is checked like any document and labelled", () => {
  const result = runAudit("company-a", [{ name: "scan.jpg", data: Buffer.from("x"), text: "Risk Assessment\nName of resident: John Smith\nReview date: 01/01/2027" }], { thresholds: DEFAULT_THRESHOLDS, now });
  assert.equal(result.files[0].status, "CHECKED");
  assert.equal(result.files[0].readBy, "OCR");
  assert.equal(result.residents[0].initials, "JS");
});

test("AI prompt is redacted and carries the rule findings, STAR and every note", () => {
  const prompt = aiPrompt({ name: "John Smith", others: ["Mary Jones"], logs: [...weekly, log("20-NOV-2026 10:00", "20-NOV-2026 11:00", { details: "John Smith and Mary Jones talked. NI AB123456C" })], star: goodStar, docs: [{ type: "RISK_ASSESSMENT", text: "Risk assessment for John Smith: debt risk 3", fields: {}, file: "ra.docx", worker: null, date: null }] }, "Amy Lee", [{ sev: "HIGH", code: "late_notes", title: "Late", detail: "3 of 5 late" }]);
  assert.doesNotMatch(prompt, /John|Smith|Mary|AB123456C/);
  assert.match(prompt, /Support worker: Amy Lee/);
  assert.match(prompt, /\[HIGH\] Late: 3 of 5 late/);
  assert.match(prompt, /Mental health: score 3, review due 01\/02\/2027/);
  assert.match(prompt, /session 03\/11\/2026 10:00 · written 03\/11\/2026 15:00 · Face to Face · login Amy Lee/);
  assert.match(prompt, /Support notes, oldest first \(all 5\)/);
});

test("Claude's JSON review is parsed, cleaned and flags become labelled findings", () => {
  const reply = 'Here you go: {"headline":"15 of 18 notes were written before the session.","documents":[{"doc":"Risk assessment (STAR)","status":"Unreliable","found":"Scored 1 for substances but notes record daily use."},{"doc":"x","status":"weird","found":"y"}],"findings":[{"severity":"Critical","text":"Notes for 6-27 Aug all written on 4 Aug."},{"severity":"Bogus","text":"z"}],"riskReview":[{"area":"Substances","score":"1, due 01/12","verdict":"Too low"}],"working":["Weekly in-person contact"],"actions":[{"action":"Fact-finding meeting","owner":"Manager","by":"Today"}],"conversations":[{"with":"Bash – fact-finding","why":"Establish what happened","questions":["Why were the Aug notes written on 4 Aug?"],"record":"Signed meeting record"}],"flags":[{"code":"ai_records_conflict","why":"Needs assessment says no drugs."},{"code":"made_up","why":"x"}]}';
  const { review, findings } = parseAiReply(reply);
  assert.ok(review);
  assert.equal(review.documents[1].status, "Issues");
  assert.equal(review.findings[1].severity, "Medium");
  assert.equal(review.actions[0].owner, "Manager");
  assert.equal(findings.length, 1);
  assert.equal(findings[0].sev, "HIGH");
  assert.match(findings[0].title, /^AI suggests/);
  assert.deepEqual(parseAiReply("not json"), { review: null, findings: [] });
});

test("whole-check summary: prompt, parsing and older plain-text summaries", () => {
  const b = overviewPrompt({ residents: [{ ref: "r", initials: "JS", worker: "Amy Lee", movedIn: null, rating: "HIGH", findings: [], docCheck: {} as never, notes: 4, working: [], ai: { headline: "Good file", documents: [], findings: [], riskReview: [], working: [], actions: [], conversations: [] } }], files: [], context: { requestedBy: "BCC", requestDate: "27/11/2026" } });
  assert.match(b, /Requested by BCC on 27\/11\/2026/);
  assert.match(b, /Review: Good file/);
  assert.equal(parseOverview('{"summary":"S","issues":[{"issue":"I","residents":"JS","fix":"F"}]}')?.issues[0].fix, "F");
  assert.equal(readOverview("old text")?.summary, "old text");
});

test("PDFs build in the review layout, with and without the AI review", () => {
  const result = runAudit("company-a", [{ name: "support_logs_John Smith_241126_1610.csv", data: win1252(`${RMS_HEADER}\r\n03-NOV-2026 10:00,Support,Phone,15,Office,02-NOV-2026 09:00,,"Fine."\r\n`) }], { thresholds: DEFAULT_THRESHOLDS, now });
  result.context = { requestedBy: "Dawson Housing CSS", requestDate: "27/11/2026", dueBy: "02/12/2026" };
  const date = new Date("2026-12-02T10:00:00Z");
  for (const withAi of [false, true]) {
    if (withAi) result.residents[0].ai = { headline: "Critical – 2 Dec – ≥3 ½ issues", documents: [{ doc: "Support notes", status: "Unreliable", found: "x" }], findings: [{ severity: "Critical", text: "y" }], riskReview: [{ area: "Money", score: "2", verdict: "ok" }], working: ["w"], actions: [{ action: "a", owner: "Manager", by: "Today" }], conversations: [{ with: "Bash", why: "w", questions: ["q"], record: "r" }] };
    const ref = result.residents[0].ref;
    for (const pdf of [managerSummaryPdf(result, { company: "Test Ltd", date, aiSummary: withAi ? '{"summary":"S","issues":[]}' : null }), residentPlanPdf(result, ref, { company: "Test Ltd", date })!, workerPlanPdf(result, result.residents[0].worker, { company: "Test Ltd", date, replyTo: null, deadline: date }).pdf]) {
      assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
      assert.ok(pdf.length > 2000);
    }
  }
});

test("cloud refresh tokens are encrypted and tamper-evident", () => {
  const sealed = sealToken("1//refresh-token");
  assert.doesNotMatch(sealed, /refresh-token/);
  assert.equal(openToken(sealed), "1//refresh-token");
  const [iv, tag, body] = sealed.split(".");
  assert.throws(() => openToken([iv, tag, body.slice(0, -2) + (body.endsWith("A") ? "B" : "A")].join(".")));
});

test("credits: priced by workload with a cap, free daily audits, unlock prices and old runs", async () => {
  const { price, EXAMPLES, MAX_PRICE, freeEligible, unlockQuote, accessOf } = await import("../src/lib/file-assurance/credits");
  const twoYears = EXAMPLES[2].work;
  assert.deepEqual([price("OVERSIGHT", false, twoYears), price("MILD", false, twoYears), price("INTENSE", false, twoYears), price("INTENSE", true, twoYears)], [8, 26, 65, 81]);
  // The cap is per resident: years of one person's file stop at MAX_PRICE, a house costs per person.
  const longFile = { residents: 1, notes: 1000, risks: 200, docs: 40, words: 400_000 };
  assert.equal(price("INTENSE", true, longFile), MAX_PRICE);
  assert.equal(price("INTENSE", false, longFile), 80);
  assert.equal(price("INTENSE", true, { ...longFile, residents: 3, notes: 3000, words: 1_200_000 }), 3 * MAX_PRICE);
  assert.equal(price("OVERSIGHT", false, { residents: 0, notes: 0, risks: 0, docs: 0, words: 0 }), 1);
  assert.ok(freeEligible(false, 3));
  assert.ok(!freeEligible(true, 1) && !freeEligible(false, 4));
  // Older runs only know their resident count.
  const locked = { tier: "INTENSE" as const, plan: true, locked: true, cost: 48 };
  assert.equal(unlockQuote(locked, false, 4), 3);
  assert.equal(unlockQuote({ ...locked, work: twoYears }, true, 1), price("OVERSIGHT", true, twoYears));
  assert.equal(unlockQuote({ tier: "MILD", plan: true, locked: false, cost: 0 }, true, 4), 0);
  assert.equal(unlockQuote({ tier: "MILD", plan: false, locked: false, cost: 0 }, true, 4), 1);
  assert.deepEqual(accessOf({}), { tier: "INTENSE", plan: true, locked: false, cost: 0 });
});

test("zip uploads unpack into their files, keeping folder names and dropping clutter", async () => {
  const { unzipUploads } = await import("../src/lib/file-assurance/zip");
  const z = zip({ "Jane Doe/support log.csv": "a,b", "Jane Doe/.DS_Store": "x", "__MACOSX/Jane Doe/._log": "x", "inner.zip": "x", "Jane Doe/": "" });
  const out = unzipUploads([{ name: "December.zip", data: z }, { name: "star.csv", data: Buffer.from("c") }]);
  assert.deepEqual(out.map((f) => f.name), ["Jane Doe - support log.csv", "star.csv"]);
  assert.throws(() => unzipUploads([{ name: "bad.zip", data: Buffer.from("not a zip at all, honestly") }]), /couldn't be opened/);
});

test("public sample reports build from fictional data", async () => {
  const { SAMPLE_PDFS } = await import("../src/lib/file-assurance/sample");
  for (const make of Object.values(SAMPLE_PDFS)) assert.equal(make().subarray(0, 5).toString(), "%PDF-");
});

test("a quote is sealed to the company and the exact files", async () => {
  const { batchHash, sealQuote, openQuote } = await import("../src/lib/file-assurance/quote");
  const files = [{ name: "a.csv", data: Buffer.from("x") }, { name: "b.csv", data: Buffer.from("y") }];
  const work = { residents: 1, notes: 2, risks: 0, docs: 0, words: 10 };
  const token = sealQuote("company-a", batchHash(files), work);
  assert.deepEqual(openQuote(token, "company-a", batchHash([...files].reverse())), work);
  assert.equal(openQuote(token, "company-b", batchHash(files)), null);
  assert.equal(openQuote(token, "company-a", batchHash([files[0]])), null);
  assert.equal(openQuote("junk", "company-a", batchHash(files)), null);
});

test("files without a name are placed by file name, folder and the folders' other files", () => {
  const txt = (name: string, text: string) => ({ name, data: Buffer.from(text) });
  let roster: import("../src/lib/file-assurance/run").Roster | undefined;
  const r = runAudit("company-a", [
    txt("82 Cherry Orchard - Room 1 - plan.txt", "Support plan\nName of resident: John Smith"),
    txt("82 Cherry Orchard - Room 2 - plan.txt", "Support plan\nName of resident: Mary Jones"),
    txt("82 Cherry Orchard - John Smith risk assessment.txt", "Risk assessment\nScore 3"),
    txt("82 Cherry Orchard - Room 2 - needs.txt", "Needs assessment\nHousing"),
    txt("Ann Lee - intro.txt", "Welcome pack"),
    txt("misc.txt", "Some notes"),
  ], { thresholds: DEFAULT_THRESHOLDS, now, onRoster: (x) => (roster = x) });
  const files = (n: string) => roster!.residents.find((x) => x.name === n)?.files;
  assert.equal(files("John Smith"), 2);
  assert.equal(files("Mary Jones"), 2);
  assert.equal(files("Ann Lee"), 1);
  assert.ok(!roster!.residents.some((x) => /cherry/i.test(x.name)), "a house folder is not a resident");
  assert.deepEqual(roster!.unplaced, ["misc.txt"]);
  assert.equal(r.residents.length, 3);
  assert.doesNotMatch(JSON.stringify(r), /John Smith|Mary Jones|Ann Lee/, "names are not stored");
});

test("a lone file is placed by the name in its file name", async () => {
  const { nameFromFile } = await import("../src/lib/file-assurance/run");
  assert.equal(nameFromFile("Audit Naima Bint Islam .PDF"), "Naima Bint Islam");
  assert.equal(nameFromFile("Houses - John_Smith_risk_assessment_2026.docx"), "John Smith");
  assert.equal(nameFromFile("Weekly review.pdf"), null);
  assert.equal(nameFromFile("support plan.docx"), null);
  let roster: import("../src/lib/file-assurance/run").Roster | undefined;
  runAudit("company-a", [{ name: "Audit Naima Bint Islam .PDF.txt", data: Buffer.from("Weekly support session notes for the resident") }], { thresholds: DEFAULT_THRESHOLDS, now, onRoster: (x) => (roster = x) });
  assert.deepEqual(roster!.residents.map((x) => x.name), ["Naima Bint Islam"]);
  assert.deepEqual(roster!.unplaced, []);
});

test("a document of dated sessions is read as support notes", async () => {
  const { narrativeLogs } = await import("../src/lib/file-assurance/records");
  const text = "21/09/26\nI met with the resident for her support session and completed the Risk Assessment together.\n28/09/2026\nPhoned the resident to check how the week went, she said it was fine and nothing else.\nMon 5 October 2026\nVisited the resident at the property and talked through her budget for the month.";
  const logs = narrativeLogs(text, "notes.pdf");
  assert.equal(logs.length, 3);
  assert.equal(logs[0].sessionAt?.toISOString().slice(0, 10), "2026-09-21");
  assert.equal(logs[1].mode, "Telephone");
  assert.equal(logs[2].mode, "");
  assert.deepEqual(narrativeLogs("Risk assessment\nScore 3", "ra.pdf"), []);
  let roster: import("../src/lib/file-assurance/run").Roster | undefined;
  const r = runAudit("company-a", [{ name: "Audit Jane Doe.txt", data: Buffer.from(text) }], { thresholds: DEFAULT_THRESHOLDS, now, onRoster: (x) => (roster = x) });
  assert.equal(roster!.residents[0].name, "Jane Doe");
  assert.equal(r.residents[0].notes, 3);
  assert.match(r.files[0].docType ?? "", /Support notes \(3 sessions\)/);
});

test("typed notes: low mood with no follow-up, dates out of order and no worker named", () => {
  const text = "05/10/2026\nMet the resident, she said she is feeling low and struggling to maintain her personal hygiene.\n26/11/2026\nMet the resident and helped her change her bedding and tidy her room.\n02/11/2026\nMet the resident to go through her budget and plan food shopping.";
  const r = runAudit("company-a", [{ name: "Jane Doe notes.txt", data: Buffer.from(text) }], { thresholds: DEFAULT_THRESHOLDS, now });
  const codes = r.residents[0].findings.map((f) => f.code);
  assert.ok(codes.includes("disclosure_no_action"), codes.join());
  assert.ok(codes.includes("dates_out_of_order"), codes.join());
  assert.ok(codes.includes("worker_not_named"), codes.join());
  assert.doesNotMatch(JSON.stringify(r), /Jane Doe/);
});

test("no risk assessment in the upload is a note, not a HIGH rating", () => {
  const text = "05/10/2026\nMet the resident to go through her budget and plan food shopping for the week ahead together.\n12/10/2026\nMet the resident and helped her change her bedding and tidy her room. Signed: A Worker";
  const r = runAudit("company-a", [{ name: "Jane Doe notes.txt", data: Buffer.from(text) }], { thresholds: DEFAULT_THRESHOLDS, now });
  const f = r.residents[0].findings;
  assert.equal(f.find((x) => x.code === "star_missing")?.sev, "NOTE");
  assert.equal(f[f.length - 1].code, "star_missing", "notes about the upload come last");
  assert.equal(rate([f.find((x) => x.code === "star_missing")!]), "OK", "a note alone never lowers the rating");
});

test("support quality score: out of 20, RAG and automatic RED", async () => {
  const { scoreOf, workerScore, ragOf } = await import("../src/lib/file-assurance/score");
  const base = { ref: "r", initials: "JS", worker: "Amy", movedIn: null, rating: "OK" as const, docCheck: {} as never, notes: 20, working: [] };
  assert.equal(ragOf(15), "GREEN");
  assert.equal(ragOf(14), "AMBER");
  assert.equal(ragOf(9), "RED");
  assert.equal(ragOf(20, "AI notes"), "RED");
  const clean = scoreOf({ ...base, findings: [] });
  assert.equal(clean.estimated, true);
  assert.equal(clean.total, 17);
  assert.equal(clean.rag, "GREEN");
  const late = scoreOf({ ...base, findings: [{ sev: "CRITICAL", code: "backdated_after_request", title: "t", detail: "d" }] });
  assert.equal(late.areas.honest, 0);
  assert.equal(late.rag, "RED");
  assert.match(late.autoRed!, /requested/);
  const ai = { headline: "h", documents: [], findings: [], riskReview: [], working: [], actions: [], conversations: [], scores: { assessed: 2, personCentred: 2, delivered: 3, outcomes: 2, honest: 2 } };
  const s = scoreOf({ ...base, findings: [], ai });
  assert.deepEqual([s.total, s.rag, s.estimated], [11, "AMBER", false]);
  assert.equal(workerScore([{ ...base, findings: [], ai }, { ...base, findings: [] }]).average, 14);
});

test("Claude's scores, risk links, records and conclusion are parsed", () => {
  const { review } = parseAiReply('{"headline":"h","scores":{"assessed":2,"personCentred":9,"delivered":3,"outcomes":0,"honest":1},"autoRed":"Notes made after the request","riskReview":[{"area":"Money","score":"9","verdict":"No budget","link":"GAP"},{"area":"GP","score":"5","verdict":"x","link":"maybe"}],"records":"Typed on 4 Dec","conclusion":"Weak"}');
  assert.ok(review);
  assert.deepEqual(review.scores, { assessed: 2, personCentred: 4, delivered: 3, outcomes: 0, honest: 1 });
  assert.equal(review.riskReview[0].link, "GAP");
  assert.equal(review.riskReview[1].link, undefined);
  assert.equal(review.autoRed, "Notes made after the request");
  assert.equal(review.conclusion, "Weak");
  assert.equal(parseAiReply('{"headline":"h","scores":{"assessed":2}}').review?.scores, undefined);
});

test("roadmap stops are dated and annotated", async () => {
  const { routeStops, parseStart } = await import("../src/lib/file-assurance/roadmap");
  const s = (week: number) => ({ week, title: `W${week}` }) as never;
  const r = { goals: [{ text: "Own tenancy", source: "" }], nextFocus: "", nextFocusWhy: "", beforeYouGo: [], safeguarding: false, flags: [{ type: "Gap" as const, text: "No GP", source: "", weeks: [2] }], risks: [{ risk: "Cannabis", score: "7", now: "daily", target: "3 days a week", byWeek: 4, evidence: "referral date", weeks: [1, 4], source: "" }], sessions: [1, 2, 3, 4, 5, 6].map(s) };
  const start = parseStart("2026-12-08")!;
  assert.equal(parseStart("8/12/2026"), null);
  const stops = routeStops(r, start, "fortnightly");
  assert.equal(stops[1].date.toISOString().slice(0, 10), "2026-12-22");
  assert.match(stops[1].notes[0].text, /Gap: No GP/);
  assert.equal(stops[2].notes[0].kind, "review");
  assert.match(stops[3].notes[0].text, /Target: Cannabis \(7\): 3 days a week. Keep: referral date/);
  assert.equal(stops[5].notes.at(-1)!.text, "Own tenancy");
  assert.match(routeStops({ ...r, sessions: Array.from({ length: 12 }, (_, i) => s(i + 1)) }, start, "weekly")[11].notes[0].text, /3-month/);
});

test("audit plan dates follow the Concept timeline: fix, deliver, manager checks, submit", async () => {
  const { auditPlan } = await import("../src/lib/file-assurance/report-pdf");
  const d = (s: string) => new Date(`${s}T12:00:00Z`);
  const p = auditPlan(d("2026-12-07"), d("2026-12-11"), d("2026-12-27"), "Craig", "BCC");
  const day = (n: number) => new Date(n * 86_400_000).toISOString().slice(5, 10);
  assert.deepEqual(p.phases.map((x) => [x.label, day(x.a), day(x.b)]), [["Fix & explain", "12-08", "12-11"], ["Deliver & refer", "12-14", "12-18"], ["Craig checks", "12-21", "12-23"], ["Submit", "12-24", "12-27"]]);
  assert.deepEqual(p.marks.map((m) => [day(m[0]), m[1]]), [["12-09", "welfare checks done"], ["12-11", "answers to Craig"], ["12-21", "Craig signs off files"], ["12-27", "BCC deadline"]]);
  const { parseAiReply } = await import("../src/lib/file-assurance/ai");
  const { review } = parseAiReply('{"headline":"h","riskReview":[{"area":"Money","score":"7","verdict":"v","now":"3","target":9},{"area":"Health","score":"4","verdict":"v","now":12}]}');
  assert.deepEqual([review!.riskReview[0].now, review!.riskReview[0].target, review!.riskReview[1].now], [3, 9, undefined]);
});

test("outcome steps put gaps and the highest risks first, with a concrete step and proof", async () => {
  const { outcomeSteps } = await import("../src/lib/file-assurance/report-pdf");
  const r = { ai: { riskReview: [
    { area: "Physical health", score: "4", verdict: "v", link: "Linked" },
    { area: "Mental health", score: "7", verdict: "v", link: "Partly" },
    { area: "Money – rent arrears", score: "6", verdict: "v", link: "GAP" },
    { area: "Cannabis use", score: "5", verdict: "v", link: "GAP", next: "Referral to CGL made", proof: "CGL reference" },
  ] } } as never;
  const s = outcomeSteps(r);
  assert.deepEqual(s.map((x) => x.area), ["Money – rent arrears", "Cannabis use", "Mental health", "Physical health"]);
  assert.match(s[0].next, /benefit/);
  assert.equal(s[0].by, "Within 3 days");
  assert.equal(s[1].next, "Referral to CGL made");
  assert.match(s[2].proof, /referral confirmation/);
});

test("contact record counts sessions by week, gaps and same-day notes", async () => {
  const { contactRecord } = await import("../src/lib/file-assurance/contact");
  const log = (d: string, late: number, mode = "Face to Face") => ({ sessionAt: new Date(`${d}T10:00:00Z`), createdAt: new Date(Date.parse(`${d}T10:00:00Z`) + late * 86_400_000), type: "Support", mode, createdBy: "", assignedTo: null, details: "", file: "" });
  const c = contactRecord([log("2026-11-02", 0), log("2026-11-04", 3, "Phone"), log("2026-11-23", 0)], new Date("2026-11-30T12:00:00Z"))!;
  assert.deepEqual(c.weeks.map((w) => [w.start, w.f2f, w.other]), [["02/11", 1, 1], ["09/11", 0, 0], ["16/11", 0, 0], ["23/11", 1, 0], ["30/11", 0, 0]]);
  assert.deepEqual([c.sessions, c.f2f, c.longestGap, c.gapFrom, c.sameDay, c.dated], [3, 2, 19, "04/11/2026", 2, 3]);
  assert.equal(contactRecord([], new Date()), undefined);
});

test("quarters of the stay run from the first session, and long files keep the newest whole notes", async () => {
  const { contactRecord } = await import("../src/lib/file-assurance/contact");
  const { fitNotes } = await import("../src/lib/file-assurance/ai");
  const log = (d: string) => ({ sessionAt: new Date(`${d}T10:00:00Z`), createdAt: new Date(`${d}T10:00:00Z`), type: "Support", mode: "Face to Face", createdBy: "", assignedTo: null, details: "x".repeat(390), file: "" });
  const c = contactRecord([log("2026-01-15"), log("2026-02-01"), log("2026-05-20"), log("2026-11-01")], new Date("2026-11-20T12:00:00Z"))!;
  assert.deepEqual(c.quarters.map((q) => [q.label, q.from, q.to, q.sessions]), [["Q1", "15/01/2026", "14/04/2026", 2], ["Q2", "15/04/2026", "14/07/2026", 1], ["Q3", "15/07/2026", "14/10/2026", 0], ["Q4", "15/10/2026", "20/11/2026", 1]]);
  const logs = Array.from({ length: 500 }, () => log("2026-03-01"));
  assert.deepEqual(fitNotes({ name: "A", others: [], logs, star: [], docs: [] }, 300_000), { kept: 360, total: 500 });
  assert.deepEqual(fitNotes({ name: "A", others: [], logs: logs.slice(0, 100), star: [], docs: [] }, 300_000), { kept: 100, total: 100 });
});

test("copied notes and documents are found word for word, and make the file RED", () => {
  const body = "We watched a video on ten ways to improve your mental health and talked about going for short daily walks, eating regular meals, keeping a sleep routine and contacting Mind if things get harder before our next session together next week";
  const at = (d: string) => new Date(`${d}T10:00:00Z`);
  const note = (d: string, details: string) => ({ sessionAt: at(d), createdAt: at(d), type: "Support", mode: "Face to Face", createdBy: "", assignedTo: null, details, file: "notes.docx" });
  const logs = [note("2026-03-02", body), note("2026-05-04", "Completely different session about his bank statement and a council tax letter, we phoned the council together and agreed a payment plan of ten pounds a month starting in June with reference number saved"), note("2026-11-23", body)];
  const ra = "Risk assessment. ".concat(Array.from({ length: 90 }, (_, i) => `risk${i} scored ${i % 9}`).join(" "));
  const docs = [{ type: "RISK_ASSESSMENT" as const, text: ra, fields: {}, file: "RA 2025.docx", worker: null, date: at("2025-02-10") }, { type: "RISK_ASSESSMENT" as const, text: ra, fields: {}, file: "RA 2026.docx", worker: null, date: at("2026-02-10") }];
  const copies = copiedRecords(logs, docs);
  assert.deepEqual(copies.map((c) => [c.kind, c.copy, c.of]), [["note", "23/11/2026 note", "02/03/2026 note"], ["document", "RA 2026.docx", "RA 2025.docx"]]);
  const f = checkResident({ name: "Kurt Test", logs, star: [], docs, others: [] }, { now: at("2026-12-08"), fileModified: {} });
  assert.ok(f.some((x) => x.code === "copied_notes" && /word for word/.test(x.detail)));
  assert.ok(f.some((x) => x.code === "copied_document"));
  assert.equal(rate(f), "MAJOR");
});

test("dates in the future are flagged, review dates are not", () => {
  const at = (d: string) => new Date(`${d}T10:00:00Z`);
  const doc = (text: string) => ({ type: "SUPPORT_PLAN" as const, text, fields: {}, file: "plan.docx", worker: null, date: null });
  const ctx = { now: at("2026-12-08"), fileModified: {} };
  const flagged = (text: string) => checkResident({ name: "A B", logs: [], star: [], docs: [doc(text)], others: [] }, ctx).some((x) => x.code === "future_date");
  assert.equal(flagged("Goals chosen with the resident on 17/02/2027."), true);
  assert.equal(flagged("Next review date: 17/02/2027."), false);
  assert.equal(flagged("Goals chosen on 17/02/2026."), false);
});

test("AI reply keeps the profile, before/after rewrites, decisions and new verdicts", () => {
  const { review } = parseAiReply(JSON.stringify({ headline: "h", profile: "K.H. is 34.", documents: [{ doc: "23 Nov 2026 note", status: "Copied", found: "Same as 2 Mar." }], rewrites: [{ date: "2 Nov", risk: "Mental health (6)", before: "We watched a video.", after: "Risk: mental health (6). [his words]" }, { before: "" , after: "x" }], decisions: ["Get welfare-rights advice on his savings."] }));
  assert.equal(review?.profile, "K.H. is 34.");
  assert.equal(review?.documents[0].status, "Copied");
  assert.equal(review?.rewrites?.length, 1);
  assert.deepEqual(review?.decisions, ["Get welfare-rights advice on his savings."]);
});

test("reads the notes action plan rows and drops ones with no place or problem", () => {
  const { review } = parseAiReply(JSON.stringify({ headline: "h", fixes: [{ where: "SD-9, 22 Jun", problem: "Copied from another resident.", todo: "Redo it with an interpreter." }, { where: "", problem: "x" }, { where: "23 Oct note" }] }));
  assert.deepEqual(review?.fixes, [{ where: "SD-9, 22 Jun", problem: "Copied from another resident.", todo: "Redo it with an interpreter." }]);
});
