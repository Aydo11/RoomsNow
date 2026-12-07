import { managerSummaryPdf, residentPlanPdf, workerPlanPdf } from "./report-pdf";
import type { ResidentResult, RunResult } from "./run";

/** Made-up residents, workers and company for the public sample reports. No real data. */
const dc = (o: Partial<ResidentResult["docCheck"]> = {}) => ({ SESSION_NOTE: "OK", RISK_ASSESSMENT: "OK", SUPPORT_PLAN: "OK", NEEDS_ASSESSMENT: "OK", LICENCE: "OK", ...o }) as ResidentResult["docCheck"];
const residents: ResidentResult[] = [
  { ref: "s1", initials: "A.B.", worker: "Sam Taylor", movedIn: "04/08/2026", rating: "MAJOR", notes: 14, working: [], docCheck: dc({ SESSION_NOTE: "Unreliable", RISK_ASSESSMENT: "Issues" }),
    findings: [
      { sev: "CRITICAL", code: "backdated_after_request", title: "Notes typed up after the request for earlier sessions", detail: "6 notes covering 1 Sep to 6 Oct were created after the 20/11 request, 5 of them on 21/11. Up to 51 days late." },
      { sev: "HIGH", code: "star_overdue", title: "Risk assessment reviews overdue", detail: "3 of 8 STAR areas are past their review date: Mental health (level 4) due 01/10, Money due 15/10, Substances due 15/10." },
    ],
    ai: { headline: "Six notes were written up in one sitting after the council's request.", documents: [{ doc: "Support notes", status: "Unreliable", found: "Six notes for September and October were created on 20–21 November." }, { doc: "Risk assessment (STAR)", status: "Issues", found: "Mental health scored 4 with no review since August." }, { doc: "Support plan", status: "OK", found: "Signed and in date." }],
      findings: [{ severity: "Critical", text: "Notes created after the request are presented without a late-entry label." }, { severity: "High", text: "No risk review after a recorded low-mood disclosure on 12 Oct." }],
      riskReview: [{ area: "Mental health – low mood", score: "7", verdict: "Low mood recorded on 12 Oct. Mind signposted but no GP appointment or referral made.", link: "Partly", now: 3, target: 6 }, { area: "Money – rent arrears", score: "6", verdict: "Arrears mentioned in three notes. No budget written and no benefits check.", link: "GAP", now: 2, target: 5 }, { area: "Physical health", score: "4", verdict: "Registered with a GP on 19 Aug; surgery named in the note.", link: "Linked", now: 6, target: 8 }],
      scores: { assessed: 2, personCentred: 2, delivered: 2, outcomes: 1, honest: 0 },
      autoRed: "Notes created after the council asked for them",
      records: "Six Sep–Oct notes were created on 20–21 Nov, five of them between 09:10 and 10:02 on 21 Nov, after the request. Nothing is signed.",
      conclusion: "Contact happened, but the highest risks have no result and the council will see notes created after it asked for them.",
      working: ["Weekly face-to-face contact in August", "GP registration completed"],
      actions: [{ action: "Fact-finding meeting with Sam about notes created on 21 Nov", owner: "Manager", by: "Today" }, { action: "Review the STAR mental health and money areas", owner: "Sam Taylor", by: "Within 2 days" }, { action: "Add a dated manager note explaining the late entries", owner: "Manager", by: "Before sending" }],
      conversations: [{ with: "Sam Taylor – fact-finding", why: "Establish when the September and October notes were written", questions: ["When did each session take place?", "Why were the notes entered on 21 Nov?"], record: "Signed meeting record on file" }] } },
  { ref: "s2", initials: "C.D.", worker: "Sam Taylor", movedIn: "18/06/2026", rating: "HIGH", notes: 22, working: ["Regular in-person sessions"], docCheck: dc({ RISK_ASSESSMENT: "Issues" }),
    findings: [{ sev: "HIGH", code: "late_notes", title: "Notes entered more than 7 days late", detail: "5 of 22 notes were entered more than 7 days after the session. The latest was 19 days after." }, { sev: "MEDIUM", code: "short_notes", title: "Notes under 25 words", detail: "4 of 22 notes are under 25 words, e.g. 03/10." }] },
  { ref: "s3", initials: "E.F.", worker: "Priya Shah", movedIn: "02/03/2026", rating: "MEDIUM", notes: 31, working: ["Support plan reviewed monthly"], docCheck: dc(),
    findings: [{ sev: "MEDIUM", code: "shared_login", title: "Notes entered under a shared login", detail: "3 of 31 notes were entered under the shared login \"office\", while Priya Shah is named as the worker." }] },
  { ref: "s4", initials: "G.H.", worker: "Priya Shah", movedIn: "11/01/2026", rating: "OK", notes: 40, working: ["Weekly face-to-face support", "Risk assessment reviewed on time"], docCheck: dc(), findings: [] },
];
const run: RunResult = { residents, files: Array.from({ length: 12 }, (_, i) => ({ name: `sample-file-${i + 1}.pdf`, type: "pdf", size: 1000, sha256: "x", modifiedSource: "file", status: "CHECKED" as const })), context: { requestedBy: "Example City Council", requestDate: "20/11/2026", dueBy: "27/12/2026" } };
const date = new Date("2026-12-07T10:00:00Z");
const company = "Sample Housing Ltd (example)";

export const SAMPLE_PDFS: Record<string, () => Buffer> = {
  "file-audit-sample-summary.pdf": () => managerSummaryPdf(run, { company, date }),
  "file-audit-sample-resident-plan.pdf": () => residentPlanPdf(run, "s1", { company, date })!,
  "file-audit-sample-worker-plan.pdf": () => workerPlanPdf(run, "Sam Taylor", { company, date, replyTo: "manager@example.co.uk", deadline: new Date("2026-12-11T17:00:00Z") }).pdf,
};
