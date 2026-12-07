import { LICENSING_STANDARDS } from "@/lib/licensing";
import { personalise, strip, type Person } from "./form-fill";

/**
 * The document tools under Tools & audit that read a few uploads and give back
 * a checked report (and sometimes a draft to copy): referral checker, support
 * evidence pack, incident report writer, move-on readiness and policy pack
 * checker. One engine, one config each. Like the other tools nothing is
 * stored: the resident's details are swapped for placeholders before the AI
 * sees the text and put back afterwards. The only record is a credit line
 * "doc_tool:<slug>".
 */

export type DocInput = { key: string; label: string; hint: string; required?: boolean; paste?: boolean };
export type DocTool = {
  slug: string;
  name: string;
  tag: string;
  blurb: string;
  price: number;
  /** Asks for the resident's name and address so they can be kept from the AI. */
  resident: boolean;
  inputs: DocInput[];
  notes: { label: string; placeholder: string };
  verdicts: [string, string, string];
  draftLabel?: string;
  task: string;
};

export type DocReport = {
  verdict: string;
  level: 0 | 1 | 2;
  headline: string;
  sections: { title: string; items: { status: "ok" | "gap" | "risk" | "info"; text: string }[] }[];
  draft: string;
};

const STANDARDS = LICENSING_STANDARDS.map((s) => `- ${s.title}: ${s.items.map((i) => i.label).join("; ")}`).join("\n");

export const DOC_TOOLS: DocTool[] = [
  {
    slug: "referral",
    name: "Referral Checker",
    tag: "Referral machine",
    blurb: "Check a referral against your own acceptance criteria before you assess. See what's missing, the risks to clarify, and get an email back to the referrer asking for the gaps.",
    price: 2,
    resident: true,
    inputs: [
      { key: "referral", label: "The referral form and anything sent with it", hint: "Referral form, risk information, previous support plans", required: true, paste: true },
      { key: "criteria", label: "Your acceptance criteria (optional)", hint: "Eligibility policy, exclusions, the needs your scheme supports. Without it we check against good practice.", paste: true },
    ],
    notes: { label: "About the vacancy (optional)", placeholder: "e.g. Male-only shared house, 5 beds, no lift, staffed 9-5, nearest GP 10 min walk" },
    verdicts: ["Ready to assess", "Needs more information", "Doesn't meet your criteria"],
    draftLabel: "Email to the referrer",
    task: `Check one referral for a supported accommodation place before the provider assesses it.
Sections, in this order:
1. "Against your criteria": each acceptance criterion (or, if none were given, standard ones: local connection, age/gender fit, support needs the scheme can meet, housing benefit eligibility, ID, income) as ok / gap / risk.
2. "Missing information": what a safe assessment needs and isn't there: ID, income and benefits, current address and housing history, GP and health, medication, substance use, offending history and licence conditions, MAPPA/MARAC, safeguarding, previous tenancies and arrears, consent to share, referrer's contact details.
3. "Risks to clarify": each risk the documents mention, or hint at, that needs a question before accepting (to the resident, other residents, staff or neighbours). Mark as risk.
4. "Fit with the vacancy": only if the worker gave vacancy details.
The draft is a short, polite email to the referrer asking for exactly the missing information and the risk questions, signed by the worker.`,
  },
  {
    slug: "evidence",
    name: "Support Evidence Pack",
    tag: "Housing Benefit machine",
    blurb: "Show a council's Housing Benefit team the more than minimal care, support or supervision a resident gets. Upload the plan, notes and timetable; get the evidence mapped, the weak spots, and a written statement.",
    price: 4,
    resident: true,
    inputs: [
      { key: "plan", label: "Support plan and needs assessment", hint: "And the risk assessment if you have it", required: true },
      { key: "notes", label: "Support notes or logs", hint: "Recent months of session notes, contact logs, STAR or Outcomes Star", required: true },
      { key: "service", label: "How the service runs (optional)", hint: "Support timetable, staffing rota, service description, support agreement" },
    ],
    notes: { label: "Anything the council asked for (optional)", placeholder: "e.g. Council letter of 2 Dec asks for evidence of support hours and who provides them" },
    verdicts: ["Strong evidence", "Partly evidenced", "Weak evidence"],
    draftLabel: "Statement of support for the council",
    task: `Build the evidence a council Housing Benefit team looks for when deciding whether a resident in exempt accommodation receives more than minimal care, support or supervision from (or on behalf of) the landlord.
Sections, in this order:
1. "Support given": each kind of support the records actually show (e.g. tenancy sustainment, budgeting, benefits, health appointments, substance use, mental health, safety checks, supervision, ESOL, training), with how often, who gives it and where the evidence is (document and date). ok when well evidenced.
2. "Time and frequency": hours or sessions a week shown by the notes against what the plan promises. gap where they don't match.
3. "Weak or missing evidence": what a reviewer would challenge: generic or copied notes, support that is only housing management, gaps between sessions, plans not reviewed, unsigned documents, support provided by a third party with no agreement.
4. "Before you send": specific actions. Never suggest editing or re-dating records; late information goes in a new note headed LATE ENTRY.
The draft is a factual statement (300-500 words) from the provider to the council describing the resident's needs and the care, support or supervision provided, only from what the records show, with dates and frequencies. No legal argument and no case law.`,
  },
  {
    slug: "incident",
    name: "Incident Report Writer",
    tag: "Incident machine",
    blurb: "Turn rough notes about an incident into a clear, factual report. Get a safeguarding check, who to tell, what's missing from the record, and what to update in the risk assessment.",
    price: 2,
    resident: true,
    inputs: [
      { key: "account", label: "What happened: your rough notes", hint: "Type it as it comes, or upload notes, messages and statements", required: true, paste: true },
      { key: "context", label: "Their risk assessment or support plan (optional)", hint: "So the report can say which risks this links to" },
    ],
    notes: { label: "When and where (optional)", placeholder: "e.g. Sat 6 Dec, about 22:30, kitchen at 14 Elm Rd. Police attended, ref 123." },
    verdicts: ["Record and monitor", "Tell your manager today", "Safeguarding referral likely"],
    draftLabel: "Incident report",
    task: `Turn a support worker's rough notes into an incident report for a UK supported accommodation provider.
Sections, in this order:
1. "Safeguarding check": is anyone at risk of abuse or neglect, is there a child involved, a risk to life, a crime. Say who should be told and how fast: the manager / designated safeguarding lead, the local authority adult or children's safeguarding team, police (999 emergency, 101 otherwise), probation or the referrer, the landlord or council if a licence or tenancy condition may be broken. risk for anything urgent.
2. "Missing from the record": facts a reviewer will look for that the notes don't give: exact time, location, who was present, who said what, injuries, first aid, who was informed and when, reference numbers, the resident's own view.
3. "Risk assessment updates": which risk areas this changes, and the new controls to consider.
4. "Follow-up": actions with who and when.
The draft is the report itself under the headings: Date, time and place; People involved; What happened (facts in time order, what was seen and heard, quotes in single quotes); Action taken; Who was informed; Follow-up. Facts only, no opinions or diagnoses; anything that is an opinion is labelled as the worker's view. Write [TIME?] or [WHO?] where a fact is missing instead of guessing.`,
  },
  {
    slug: "move-on",
    name: "Move-on Readiness",
    tag: "Move-on machine",
    blurb: "See whether a resident is ready to move on, what's left to work on, and the steps to get there. Includes a move-on summary for a housing application or nomination.",
    price: 3,
    resident: true,
    inputs: [
      { key: "plan", label: "Support plan, needs and risk assessment", hint: "The latest versions", required: true },
      { key: "notes", label: "Recent support notes and outcomes", hint: "Session notes, Outcomes Star or STAR, rent account", required: true },
    ],
    notes: { label: "Move-on options already in play (optional)", placeholder: "e.g. On the housing register, band C. Wants to stay near family in Erdington." },
    verdicts: ["Ready to move on", "Nearly ready", "Not ready yet"],
    draftLabel: "Move-on summary",
    task: `Judge whether one resident of supported accommodation is ready to move on to more independent housing, from the records only.
Sections, in this order:
1. "Independent living skills": managing money and paying rent (arrears, repayment plans), benefits in place, cooking and keeping a home, managing health and medication, appointments, substance use, staying safe, relationships and neighbours, engagement with support. ok / gap / risk, each with the evidence and date.
2. "Risks to a new tenancy": what could make a tenancy fail, and the controls that need to be in place first.
3. "Steps to move on": specific actions in order (e.g. housing register application and banding, ID, bank account, tenancy training, furniture and white goods grants, floating support referral, GP transfer), with who and by when.
4. "Housing options": options the records suggest fit (social housing, private rented with a deposit scheme, Housing First, a lower-support scheme), with why.
The draft is a move-on summary (250-400 words) for a housing application or nomination: the resident's progress, their support needs after moving, and the support that will continue. Positive and factual.`,
  },
  {
    slug: "policies",
    name: "Policy Pack Checker",
    tag: "Policy machine",
    blurb: "Check your policies against the National Supported Housing Standards and the draft licensing rules, or your council's own standards. Get what's covered, what's missing or out of date, and an action list.",
    price: 4,
    resident: false,
    inputs: [
      { key: "policies", label: "Your policies and procedures", hint: "Safeguarding, complaints, referrals, lone working, data protection, statement of purpose... up to 10 files", required: true },
      { key: "council", label: "Your council's standards or charter (optional)", hint: "Without it we check against the national standards" },
    ],
    notes: { label: "About your service (optional)", placeholder: "e.g. 4 shared houses in Birmingham, 22 beds, single homeless adults, exempt accommodation" },
    verdicts: ["In good shape", "Some gaps", "Major gaps"],
    task: `Check a supported housing provider's policy pack against the six National Supported Housing Standards and the licensing regime coming under the Supported Housing (Regulatory Oversight) Act 2023 (licensing regulations are still in draft, so say "draft" or "expected" for anything from them), and against any council standards uploaded. The standards and items:
${STANDARDS}
Sections, in this order:
1. One section per standard, titled with the standard's name: each item as ok (a policy covers it, name the policy), gap (missing or too thin) or risk (out of date: no review date or reviewed over 12 months ago, names old legislation, contradicts another policy).
2. "Council standards": only if council standards were uploaded.
3. "Actions": the most important fixes first, specific (which policy, what to add).
There is no draft for this tool: leave it empty. Policies are about the service, not a resident: don't flag staff names as a problem.`,
  },
];

export const docTool = (slug: string) => DOC_TOOLS.find((t) => t.slug === slug);

const SYSTEM = `You work for a UK supported exempt accommodation provider and help its staff with their records. Use only the documents and notes given: never invent facts, dates, names, services or phone numbers. Be specific: cite the document and date for each point, and short quotes in single quotes (under 15 words). Plain, calm, practical English. Nothing you write is medical, legal or benefits advice.
The resident's details were taken out before you saw the documents. Write them with these placeholders exactly: [NAME], [FIRST NAME], [ADDRESS] (one line), [ADDRESS LINE 1], [ADDRESS LINE 2], [ADDRESS LINE 3], [POSTCODE]. Names of other people are kept as initials.`;

export const docSystem = (t: DocTool) =>
  `${SYSTEM}

${t.task}

Reply with JSON only:
{"level": 0, 1 or 2 (0 = "${t.verdicts[0]}", 1 = "${t.verdicts[1]}", 2 = "${t.verdicts[2]}"), "headline": "2-3 sentences: the overall picture with numbers and dates", "sections": [{"title": "section title", "items": [{"status": "ok|gap|risk|info", "text": "one specific point with its evidence"}]}], "draft": "${t.draftLabel ? `the ${t.draftLabel.toLowerCase()}, plain text with line breaks` : ""}"}
At most 12 items a section.`;

const cap = (t: string, n: number) => (t.length > n ? `${t.slice(0, n)}\n[cut short]` : t);

export function docPrompt(t: DocTool, texts: Record<string, string>, notes: string, p: Person, ctx: { worker: string; company: string; today: string }) {
  const room = Math.floor(90_000 / Math.max(1, t.inputs.length));
  return [
    `Today's date: ${ctx.today}. Staff member: ${ctx.worker} at ${ctx.company}.`,
    notes.trim() && `--- ${t.notes.label.replace(/ \(optional\)$/, "").toUpperCase()} ---\n${cap(strip(notes, p), 6000)}`,
    ...t.inputs.map((i) => `--- ${i.label.replace(/ \(optional\)$/, "").toUpperCase()} ---\n${cap(strip(texts[i.key] ?? "", p), room) || "None given."}`),
  ]
    .filter(Boolean)
    .join("\n\n");
}

const STATUS = new Set(["ok", "gap", "risk", "info"]);

/** Reads the AI's reply into a report, with the resident's details put back. Null when unusable. */
export function parseDoc(reply: string, t: DocTool, p: Person): DocReport | null {
  let v: unknown;
  try {
    v = JSON.parse(reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1));
  } catch {
    return null;
  }
  const o = v as { level?: unknown; headline?: unknown; sections?: unknown; draft?: unknown };
  if (!o || !Array.isArray(o.sections)) return null;
  const str = (x: unknown, n: number) => (typeof x === "string" ? personalise(x, p).slice(0, n) : "");
  const level = o.level === 1 || o.level === 2 ? o.level : 0;
  const sections = o.sections
    .filter((s): s is { title: unknown; items: unknown[] } => Boolean(s) && Array.isArray((s as { items?: unknown }).items))
    .slice(0, 12)
    .map((s) => ({
      title: str(s.title, 120) || "Findings",
      items: s.items
        .filter((i): i is { status: string; text: string } => Boolean(i) && typeof (i as { text?: unknown }).text === "string")
        .slice(0, 12)
        .map((i) => ({ status: (STATUS.has(i.status) ? i.status : "info") as DocReport["sections"][number]["items"][number]["status"], text: str(i.text, 800) })),
    }))
    .filter((s) => s.items.length);
  if (!sections.length) return null;
  return { verdict: t.verdicts[level], level, headline: str(o.headline, 1200), sections, draft: t.draftLabel ? str(o.draft, 12_000) : "" };
}
