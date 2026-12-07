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
      { sev: "CRITICAL", code: "backdated_after_request", title: "Notes typed up after the request for earlier sessions", detail: "6 notes covering 1 Sep to 6 Oct were created after the 20/11 request, 5 of them on 21/11. Up to 51 days late." },
      { sev: "HIGH", code: "star_overdue", title: "Risk assessment reviews overdue", detail: "3 of 8 STAR areas are past their review date: Mental health (level 4) due 01/10, Money due 15/10, Substances due 15/10." },
    ],
    ai: { headline: "Six notes were written up in one sitting after the council's request.", documents: [{ doc: "Support notes", status: "Unreliable", found: "Six notes for September and October were created on 20–21 November." }, { doc: "Risk assessment (STAR)", status: "Issues", found: "Mental health scored 4 with no review since August." }, { doc: "Support plan", status: "OK", found: "Signed and in date." }],
      findings: [{ severity: "Critical", text: "Notes created after the request are presented without a late-entry label." }, { severity: "High", text: "No risk review after a recorded low-mood disclosure on 12 Oct." }],
      riskReview: [{ area: "Mental health – low mood", score: "7", verdict: "Low mood recorded on 12 Oct. Mind signposted but no GP appointment or referral made.", link: "Partly", now: 3, target: 6 }, { area: "Money – rent arrears", score: "6", verdict: "Arrears mentioned in three notes. No budget written and no benefits check.", link: "GAP", now: 2, target: 5 }, { area: "Physical health", score: "4", verdict: "Registered with a GP on 19 Aug; surgery named in the note.", link: "Linked", now: 6, target: 8 }],
      scores: { assessed: 2, personCentred: 2, delivered: 2, outcomes: 1, honest: 0 },
      scoreReasons: { assessed: "STAR scored on 4 Aug, but mental health (4) has had no review since then, despite low mood recorded on 12 Oct.", personCentred: "Notes use A.B.'s own words about wanting to see their daughter, but the support plan goals are generic.", delivered: "Weekly in August, then 2-week gaps in September and none in the weeks of 13 and 20 Oct.", outcomes: "One result in four months: GP registration on 19 Aug. No referral, claim or budget on the two highest risks.", honest: "Six Sep–Oct notes were created on 20–21 Nov, after the council's request, with no LATE ENTRY label." },
      sessions: [
        { date: "01/09/2026", written: "21/11/2026", mode: "Face to face", risk: "Money – rent arrears", step: "Activity", quote: "Discussed rent arrears and budgeting, A.B. to think about it", comment: "Written 81 days later. No amount, no plan, no next step." },
        { date: "15/09/2026", written: "21/11/2026", mode: "Face to face", risk: "Mental health", step: "Need", quote: "A.B. said they feel low most days", comment: "States the problem only. Typed in the same sitting as four others." },
        { date: "12/10/2026", written: "20/11/2026", mode: "Face to face", risk: "Mental health", step: "Activity", quote: "Signposted to Mind, gave leaflet", comment: "No GP appointment or referral made; no follow-up recorded." },
        { date: "03/11/2026", written: "03/11/2026", mode: "Face to face", risk: "Money – rent arrears", step: "Activity", quote: "Looked at UC statement together, arrears now £412", comment: "Good detail and same day. Needs the action taken: claim, DHP or budget." },
        { date: "17/11/2026", written: "18/11/2026", mode: "Face to face", risk: "Physical health", step: "Outcome", quote: "Attended GP with A.B., inhaler prescribed, breathing better", comment: "A real outcome with proof. This is the standard for every risk." },
        { date: "01/12/2026", written: "01/12/2026", mode: "Phone", risk: "none", step: "Need", quote: "Welfare call, A.B. is fine", comment: "Says nothing about what was discussed. Welfare checks need content." },
      ],
      autoRed: "Notes created after the council asked for them",
      records: "Six Sep–Oct notes were created on 20–21 Nov, five of them between 09:10 and 10:02 on 21 Nov, after the request. Nothing is signed.",
      conclusion: "Contact happened, but the highest risks have no result and the council will see notes created after it asked for them.",
      working: ["Weekly face-to-face contact in August", "GP registration completed"],
      actions: [{ action: "Fact-finding meeting with Sam about notes created on 21 Nov", owner: "Manager", by: "Today" }, { action: "Review the STAR mental health and money areas", owner: "Sam Taylor", by: "Within 2 days" }, { action: "Add a dated manager note explaining the late entries", owner: "Manager", by: "Before sending" }],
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
