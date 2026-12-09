import { managerSummaryPdf, residentPlanPdf, workerPlanPdf } from "./report-pdf";
import type { ResidentResult, RunResult } from "./run";
import { contactRecord } from "./contact";
import type { SupportLog } from "./records";

/** Made-up residents, workers and company for the public sample reports. No real data. */
const dc = (o: Partial<ResidentResult["docCheck"]> = {}) => ({ SESSION_NOTE: "OK", RISK_ASSESSMENT: "OK", SUPPORT_PLAN: "OK", NEEDS_ASSESSMENT: "OK", LICENCE: "OK", ...o }) as ResidentResult["docCheck"];
const now = new Date("2026-12-07T10:00:00Z");
const DAY = 86_400_000;
/** Made-up session dates: [session, days late, phone?]. */
const logs = (rows: [string, number, boolean?][]): SupportLog[] => rows.map(([d, late, phone]) => { const at = new Date(`${d}T10:00:00Z`); return { sessionAt: at, createdAt: new Date(at.getTime() + late * DAY), type: "Support", mode: phone ? "Phone" : "Face to Face", createdBy: "", assignedTo: null, details: "", file: "" }; });
const weekly = (from: string, n: number, late: (i: number) => number, phone: (i: number) => boolean = () => false) => logs(Array.from({ length: n }, (_, i) => [new Date(new Date(`${from}T10:00:00Z`).getTime() + i * 7 * DAY).toISOString().slice(0, 10), late(i), phone(i)]));
const contact = (l: SupportLog[]) => contactRecord(l, now);
const residents: ResidentResult[] = [
  { ref: "s1", initials: "A.B.", worker: "Sam Taylor", movedIn: "04/08/2026", rating: "MAJOR", notes: 14, working: [],
    contact: contact(logs([["2026-08-04", 0], ["2026-08-11", 0], ["2026-08-19", 0], ["2026-08-26", 0], ["2026-09-01", 81], ["2026-09-15", 67], ["2026-09-29", 53], ["2026-10-06", 46, true], ["2026-10-12", 39], ["2026-10-27", 0, true], ["2026-11-03", 0], ["2026-11-17", 1], ["2026-11-24", 0], ["2026-12-01", 0, true]])), docCheck: dc({ SESSION_NOTE: "Unreliable", RISK_ASSESSMENT: "Issues" }),
    findings: [
      { sev: "CRITICAL", code: "copied_notes", title: "Notes copied word for word from earlier notes", detail: "2 notes repeat an earlier note: the 17/11/2026 note is word for word the 01/09/2026 note and the 24/11/2026 note is 91% the same as the 15/09/2026 note." },
      { sev: "CRITICAL", code: "backdated_after_request", title: "Notes typed up after the request for earlier sessions", detail: "6 notes covering 1 Sep to 6 Oct were created after the 20/11 request, 5 of them on 21/11. Up to 51 days late." },
      { sev: "HIGH", code: "star_overdue", title: "Risk assessment reviews overdue", detail: "3 of 8 STAR areas are past their review date: Mental health (level 4) due 01/10, Money due 15/10, Substances due 15/10." },
    ],
    ai: { headline: "Six notes were written up in one sitting after the council's request, and two November notes are copies of September ones.",
      profile: "A.B. is 41 and moved in on 4 Aug 2026 after a hospital stay. They have asthma and low mood, receive Universal Credit, and want to rebuild contact with their daughter and move on to their own flat within a year.",
      documents: [{ doc: "17 Nov 2026 note", status: "Copied", found: "Word for word the 1 Sep 2026 note: the same 'budgeting video', the same 'no concerns'." }, { doc: "Support notes", status: "Unreliable", found: "Six notes for September and October were created on 20–21 November." }, { doc: "Rent arrears", status: "Unresolved", found: "The needs assessment says 'no debts'; the 3 Nov note records arrears of £412. Nothing has been done about it." }, { doc: "Risk assessment (STAR)", status: "Issues", found: "Mental health scored 4 with no review since August." }, { doc: "Support plan", status: "OK", found: "Signed and in date." }],
      findings: [{ severity: "Critical", text: "Notes created after the request are presented without a late-entry label." }, { severity: "High", text: "No risk review after a recorded low-mood disclosure on 12 Oct." }],
      riskReview: [{ area: "Mental health – low mood", score: "5, 7", verdict: "Low mood recorded on 12 Oct. Mind signposted but no GP appointment or referral made.", link: "Partly", now: 3, target: 6 }, { area: "Money – rent arrears", score: "4, 6", verdict: "Arrears mentioned in three notes. No budget written and no benefits check.", link: "GAP", now: 2, target: 5 }, { area: "Physical health", score: "4", verdict: "Registered with a GP on 19 Aug; surgery named in the note.", link: "Linked", now: 6, target: 8 }],
      scores: { assessed: 2, personCentred: 2, delivered: 2, outcomes: 1, honest: 0 },
      scoreReasons: { assessed: "STAR scored on 4 Aug, but mental health (4) has had no review since then, despite low mood recorded on 12 Oct.", personCentred: "Notes use A.B.'s own words about wanting to see their daughter, but the support plan goals are generic.", delivered: "Weekly in August, then 2-week gaps in September and none in the weeks of 13 and 20 Oct.", outcomes: "One result in four months: GP registration on 19 Aug. No referral, claim or budget on the two highest risks.", honest: "Six Sep–Oct notes were created on 20–21 Nov, after the council's request, with no LATE ENTRY label." },
      read: { notes: 14, of: 14 },
      quarters: [
        { quarter: "Q1", summary: "Weekly face-to-face in August, then every two weeks. Five of the Sep–Oct notes were typed up on 20–21 Nov. Work focused on settling in, health and arrears.", results: "GP registration on 19 Aug (surgery named). Nothing on money or mental health.", reached: 1, rag: "RED" },
        { quarter: "Q2", summary: "Contact picked up in November: 4 sessions, all written on the day, with better detail on the UC statement and arrears of £412.", results: "GP visit on 17 Nov, inhaler prescribed. Arrears still open; no claim or budget yet.", reached: 1, rag: "AMBER" },
      ],
      autoRed: "Notes created after the council asked for them",
      records: "Six Sep–Oct notes were created on 20–21 Nov, five of them between 09:10 and 10:02 on 21 Nov, after the request. Nothing is signed.",
      conclusion: "Contact happened, but the highest risks have no result and the council will see notes created after it asked for them.",
      working: ["Weekly face-to-face contact in August, and A.B. says they feel listened to", "GP registration completed on 19 Aug, with the surgery named in the note"],
      rewrites: [{ date: "12 Oct 2026", risk: "Mental health – low mood (7)", before: "A.B. said they were feeling low. We talked about ways to feel better and I signposted to Mind.", after: "Risk: mental health (7). A.B. said they have been sleeping about [x] hours and feel 'low most days'. I asked about thoughts of self-harm: they said [their words]. We rang the GP together and booked [date] with Dr [name]; confirmation saved in the file. They chose to try a short walk each morning and will tell me next week how many days they managed. Next: [date], check the GP visit." }],
      decisions: ["Copied and backdated notes: decide how this is explained to the council and how Sam's notes are checked from now on.", "Rent arrears of £412 against 'no debts' on the needs assessment: confirm the true position before anything is sent."],
      actions: [{ action: "Fact-finding meeting with Sam about notes created on 21 Nov", owner: "Manager", by: "Today" }, { action: "Review the STAR mental health and money areas", owner: "Sam Taylor", by: "Within 2 days" }, { action: "Add a dated manager note explaining the late entries", owner: "Manager", by: "Before sending" }],
      fixes: [
        { where: "4 Aug – 18 Aug, first 2 weeks", problem: "Two weekly notes, but no needs assessment until 26 Aug. The licence (4 Aug) and STAR (4 Aug) show A.B. was seen at move-in.", todo: "LATE ENTRY: what was assessed at move-in and why the needs assessment was done late. Don't write notes for past sessions." },
        { where: "Needs assessment, 26 Aug", problem: "Says 'no debts'. The 3 Nov note records rent arrears of £412, and the arrears letter is dated 10 Aug.", todo: "LATE ENTRY correcting the debt section. Money session with an income check and a repayment plan agreed with A.B." },
        { where: "1 Sep – 6 Oct, 6 notes", problem: "All six were created on 20–21 Nov, after the council's request, five of them between 09:10 and 10:02 on 21 Nov. None is headed LATE ENTRY.", todo: "One LATE ENTRY covering when these notes were written and why, and what records they were written from. Leave the notes as they are." },
        { where: "12 Oct note", problem: "A.B. says they feel 'low most days'. Mind signposted, but no GP contact, no risk review and nothing in the next two notes.", todo: "Book a GP appointment with A.B. by Fri 11 Dec and save the confirmation. Review the STAR mental health area with them, signed and dated today." },
        { where: "17 Nov note", problem: "Word for word the 1 Sep note: the same 'budgeting video', the same 'no concerns'.", todo: "LATE ENTRY saying the 17 Nov text was copied in error and what actually happened in that session." },
        { where: "24 Nov note", problem: "91% the same as the 15 Sep note. Names the GP visit but gives no surgery, date or proof.", todo: "LATE ENTRY with what was different this time. Save proof of the GP visit: appointment letter or screenshot." },
        { where: "STAR, 4 Aug", problem: "Mental health scored 4 with no review since 4 Aug, despite the 12 Oct note. Money and substances reviews overdue since 15 Oct.", todo: "Review those three areas with A.B., signed by both of you and dated the day you do it." },
      ],
      conversations: [{ with: "Sam Taylor – fact-finding", why: "Establish when the September and October notes were written", questions: ["When did each session take place?", "Why were the notes entered on 21 Nov?"], record: "Signed meeting record on file" }] } },
  { ref: "s2", initials: "C.D.", worker: "Sam Taylor", movedIn: "18/06/2026", rating: "HIGH", notes: 22, working: ["Regular in-person sessions"],
    contact: contact(weekly("2026-07-06", 22, (i) => (i % 4 === 1 ? 9 + i % 11 : 0), (i) => i % 5 === 3)), docCheck: dc({ RISK_ASSESSMENT: "Issues" }),
    findings: [{ sev: "HIGH", code: "late_notes", title: "Notes entered more than 7 days late", detail: "5 of 22 notes were entered more than 7 days after the session. The latest was 19 days after." }, { sev: "MEDIUM", code: "short_notes", title: "Notes under 25 words", detail: "4 of 22 notes are under 25 words, e.g. 03/10." }] },
  { ref: "s3", initials: "E.F.", worker: "Priya Shah", movedIn: "02/03/2026", rating: "MEDIUM", notes: 31, working: ["Support plan reviewed monthly"],
    contact: contact(weekly("2026-05-04", 31, () => 0, (i) => i % 6 === 2)), docCheck: dc(),
    findings: [{ sev: "MEDIUM", code: "shared_login", title: "Notes entered under a shared login", detail: "3 of 31 notes were entered under the shared login \"office\", while Priya Shah is named as the worker." }] },
  { ref: "s4", initials: "G.H.", worker: "Priya Shah", movedIn: "11/01/2026", rating: "OK", notes: 40,
    contact: contact(weekly("2026-03-02", 40, () => 0)), working: ["Weekly face-to-face support", "Risk assessment reviewed on time"], docCheck: dc(), findings: [] },
];
const run: RunResult = { residents, files: Array.from({ length: 12 }, (_, i) => ({ name: `sample-file-${i + 1}.pdf`, type: "pdf", size: 1000, sha256: "x", modifiedSource: "file", status: "CHECKED" as const })), context: { requestedBy: "Example City Council", requestDate: "20/11/2026", dueBy: "27/12/2026" } };
const date = new Date("2026-12-07T10:00:00Z");
const company = "Sample Housing Ltd (example)";

export const SAMPLE_PDFS: Record<string, () => Buffer> = {
  "file-audit-sample-summary.pdf": () => managerSummaryPdf(run, { company, date }),
  "file-audit-sample-resident-plan.pdf": () => residentPlanPdf(run, "s1", { company, date })!,
  "file-audit-sample-worker-plan.pdf": () => workerPlanPdf(run, "Sam Taylor", { company, date, replyTo: "manager@example.co.uk", deadline: new Date("2026-12-11T17:00:00Z") }).pdf,
};
