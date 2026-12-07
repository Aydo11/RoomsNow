/**
 * What each Tools & audit tool is for, its animated demo (what goes in, what
 * comes out) and its how-to guide. Shown on the Tools page and on each tool.
 */

export type DemoLine = { text: string; tone: "ok" | "gap" | "risk" };
export type ToolGuide = {
  overview: string;
  demo: { inputs: string[]; machine: string; title: string; lines: [DemoLine, DemoLine, DemoLine]; verdict: string };
  steps: { title: string; text: string }[];
  tips: string[];
  time: string;
};

export const TOOL_GUIDES: Record<string, ToolGuide> = {
  "file-audit": {
    overview: "Checks every resident's file the way a council or Housing Benefit reviewer would: scores it out of 20, sets each risk against what the notes show, and gives each worker a dated action plan.",
    demo: { inputs: ["Support notes.xlsx", "Risk assessment.pdf", "Support plan.docx"], machine: "Auditing", title: "J.D. · 11/20 AMBER", lines: [{ text: "Housing / GP: Linked", tone: "ok" }, { text: "Money (9): Partly, no budget", tone: "gap" }, { text: "Cannabis (7): GAP, no referral", tone: "risk" }], verdict: "AMBER: 3 dated actions" },
    steps: [
      { title: "Export your records", text: "Download support notes, STAR or risk scores and plans from your system, or connect OneDrive." },
      { title: "Upload and choose the period", text: "Drop the files in, add who asked for them and when they're due." },
      { title: "Read the scores", text: "Each resident is scored 0–4 on five areas, out of 20, with a RAG. Serious issues make it RED whatever the score." },
      { title: "Send the packs", text: "Download the master pack, then each worker's own pack: their scores, a timeline to the deadline and every action dated." },
    ],
    tips: ["Run it monthly, not just before a review.", "Late notes go in as a new note headed LATE ENTRY. Never edit or re-date records.", "Turn on the AI read for the risk-by-risk table: without it, scores are estimated from the automatic checks."],
    time: "About 2 minutes",
  },
  roadmap: {
    overview: "Turns a resident's risk assessment and support plan into a dated, outcome-based route: the highest risks first, each with a measurable target, a route map, a timeline and a session guide for every stop.",
    demo: { inputs: ["Risk assessment.pdf", "Support plan.docx"], machine: "Planning", title: "6-week route from Tue 8 Dec", lines: [{ text: "Money (9): budget by 29 Dec", tone: "ok" }, { text: "Cannabis (7): 3 days a week by 12 Jan", tone: "gap" }, { text: "Check: no GP named", tone: "risk" }], verdict: "6 dated sessions ready" },
    steps: [
      { title: "Add the documents", text: "Upload or paste the risk assessment and support plan. Add anything else useful." },
      { title: "Tell it how you work", text: "Pick the first session date, weekly or fortnightly, session length, face to face or phone, and how many weeks." },
      { title: "Read the route map", text: "Each stop is dated. Risk targets, manager checks and reviews are marked on the map and the timeline. Click a stop to open it." },
      { title: "Download and use it", text: "Take the PDF into sessions. Each week has a note template that passes File Audit." },
    ],
    tips: ["Update the roadmap when something changes, for 3 credits instead of 6.", "Agree the goals with the resident: it's a plan to discuss, not a script."],
    time: "About a minute",
  },
  forms: {
    overview: "Fills in your own blank Word forms from a resident's documents, keeping your logo and layout. Save your whole pack once and fill several forms in one go.",
    demo: { inputs: ["SD01 Licence.docx", "Referral.pdf", "Risk assessment.pdf"], machine: "Filling", title: "SD01 Licence: filled", lines: [{ text: "Name, DOB, room: from your details", tone: "ok" }, { text: "Support needs: from the referral", tone: "ok" }, { text: "Next of kin phone: not found", tone: "gap" }], verdict: "18 of 19 filled" },
    steps: [
      { title: "Upload your blank form", text: "Any .docx form. Tick Save to My forms and the team can pick it next time." },
      { title: "Type their details once", text: "Name, address, room, dates. They go exactly into every form that asks, and never to the AI." },
      { title: "Add their documents", text: "Referral, risk assessment, support plan, notes. These answer the other questions." },
      { title: "Check and download", text: "Change any answer, then download the same Word form filled in, ready to sign." },
    ],
    tips: ["Tick several forms to do a whole sign-up pack at once.", "Signatures are always left for signing by hand."],
    time: "Under a minute a form",
  },
  referral: {
    overview: "Checks a referral against your own acceptance criteria before you assess, and writes the email back asking for what's missing.",
    demo: { inputs: ["Referral form.pdf", "Our criteria.docx"], machine: "Checking", title: "Referral check", lines: [{ text: "Local connection: confirmed", tone: "ok" }, { text: "No GP or medication details", tone: "gap" }, { text: "Arson history: ask the referrer", tone: "risk" }], verdict: "Needs more information" },
    steps: [
      { title: "Add the referral", text: "Upload the form and anything sent with it, or paste it." },
      { title: "Add your criteria", text: "Your eligibility policy or exclusions. Without them it checks against good practice." },
      { title: "Read the gaps and risks", text: "See what fits, what's missing and which risks need a question." },
      { title: "Send the email", text: "Edit the ready-made email to the referrer and copy it into your mail." },
    ],
    tips: ["Add vacancy details (shared house, stairs, staffing) to check the fit.", "Save your criteria as a file and reuse it every time."],
    time: "About 30 seconds",
  },
  evidence: {
    overview: "Builds the evidence a council's Housing Benefit team looks for: the care, support or supervision a resident actually gets, and where it's weak.",
    demo: { inputs: ["Support plan.docx", "Session notes.xlsx", "Timetable.pdf"], machine: "Mapping", title: "Support evidence", lines: [{ text: "Weekly budgeting: 11 sessions", tone: "ok" }, { text: "Plan promises 4h, notes show 2h", tone: "gap" }, { text: "3 weeks with no contact", tone: "risk" }], verdict: "Partly evidenced" },
    steps: [
      { title: "Add the plan and notes", text: "Support plan, needs assessment and a few months of session notes." },
      { title: "Add how the service runs", text: "Timetable, rota or service description, if you have them." },
      { title: "Fix the weak spots", text: "See what a reviewer would challenge, and the actions before you send." },
      { title: "Use the statement", text: "Edit the factual statement of support and send it with your evidence." },
    ],
    tips: ["Paste the council's letter into the notes box so the pack answers it.", "Never edit or re-date old notes; add a LATE ENTRY note instead."],
    time: "About a minute",
  },
  incident: {
    overview: "Turns rough notes about an incident into a clear, factual report, with a safeguarding check and who to tell.",
    demo: { inputs: ["My notes.txt", "Risk assessment.pdf"], machine: "Writing", title: "Incident report", lines: [{ text: "Facts in time order", tone: "ok" }, { text: "Missing: who was told and when", tone: "gap" }, { text: "Tell safeguarding lead today", tone: "risk" }], verdict: "Safeguarding referral likely" },
    steps: [
      { title: "Type what happened", text: "As it comes, in your own words, or upload notes and messages." },
      { title: "Add when and where", text: "Time, place and any reference numbers, if you have them." },
      { title: "Read the safeguarding check", text: "See who should be told, how fast, and what's missing from the record." },
      { title: "Copy the report", text: "Edit it, then copy it into your incident form, or fill it with Form Filler." },
    ],
    tips: ["Write it the same day while it's fresh.", "Anything unknown is marked [TIME?] or [WHO?]: fill those in, don't guess."],
    time: "About 30 seconds",
  },
  "move-on": {
    overview: "Shows whether a resident is ready to move on, what's left to work on, and writes a move-on summary for a housing application.",
    demo: { inputs: ["Support plan.docx", "Outcomes Star.pdf", "Rent account.xlsx"], machine: "Assessing", title: "Move-on check", lines: [{ text: "Rent paid on time for 6 months", tone: "ok" }, { text: "No bank account yet", tone: "gap" }, { text: "Arrears risk in a new tenancy", tone: "risk" }], verdict: "Nearly ready" },
    steps: [
      { title: "Add their plans", text: "Latest support plan, needs and risk assessment." },
      { title: "Add progress", text: "Recent notes, Outcomes Star or STAR, rent account." },
      { title: "Plan the next steps", text: "See skills, risks, steps in order and housing options." },
      { title: "Use the summary", text: "Edit the move-on summary for a housing register application or nomination." },
    ],
    tips: ["Run it every few months to show progress.", "Add any housing register band in the notes box."],
    time: "About a minute",
  },
  policies: {
    overview: "Checks your policies against the National Supported Housing Standards and the draft licensing rules, or your council's own standards.",
    demo: { inputs: ["Safeguarding policy.docx", "Complaints.pdf", "Statement of purpose.docx"], machine: "Reviewing", title: "Policy pack check", lines: [{ text: "Complaints procedure: covered", tone: "ok" }, { text: "No lone working policy", tone: "gap" }, { text: "Safeguarding last reviewed 2023", tone: "risk" }], verdict: "Some gaps" },
    steps: [
      { title: "Upload your policies", text: "Up to 10 files: safeguarding, complaints, referrals, lone working and the rest." },
      { title: "Add council standards", text: "Your council's charter or standards, if it has one." },
      { title: "Read it standard by standard", text: "Each item shows covered, missing or out of date, with the policy named." },
      { title: "Work the actions", text: "The most important fixes come first." },
    ],
    tips: ["The licensing rules are still in draft: re-check when they're final.", "Put a review date on every policy."],
    time: "About a minute",
  },
};
