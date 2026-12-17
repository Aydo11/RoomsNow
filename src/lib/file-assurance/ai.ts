import { contactRecord } from "./contact";
import { redact } from "./redact";
import { ukDate, type Doc, type StarEntry, type SupportLog } from "./records";
import type { Finding } from "./checks";
import type { ResidentResult, RunResult } from "./run";
import { AREAS, type Scores } from "./score";

/**
 * Optional AI reading (Settings → "Read notes with AI"). After the rule
 * checks, each resident's notes, STAR and assessment documents are redacted
 * on our server (names to initials, NI/DOB/bank details removed) and sent to
 * Claude with the rule findings. Claude writes the parts a person would: a
 * plain summary of the concerns, what each document shows, specific
 * findings with dates and short quotes, a risk-by-risk review, what's
 * working, an action plan with owners, and the questions for the worker and
 * resident. The reports print it in the same layout as a manager's own
 * file review. Nothing is sent unless the provider switches it on.
 */

export type AiMaterial = { name: string; others: string[]; logs: SupportLog[]; star: StarEntry[]; docs: Doc[] };

export type AiDocStatus = "OK" | "Issues" | "Unreliable" | "Missing" | "N/A" | "Copied" | "Not done" | "Unresolved" | "Gap";
export type AiReview = {
  headline: string;
  documents: { doc: string; status: AiDocStatus; found: string }[];
  findings: { severity: "Critical" | "High" | "Medium"; text: string }[];
  /** verdict = what the notes show for that risk; link = whether the support matches it. */
  /** now / target: where the file shows the resident on the 1–10 journey scale, and a realistic target by the 3-month review. */
  riskReview: { area: string; score: string; verdict: string; link?: RiskLink; now?: number; target?: number; next?: string; proof?: string }[];
  working: string[];
  actions: { action: string; owner: string; by: string }[];
  conversations: { with: string; why: string; questions: string[]; record: string }[];
  /** 0–4 on each of the five areas (older reviews have none). */
  scores?: Partial<Scores>;
  autoRed?: string;
  /** One line of evidence for each area's score. */
  scoreReasons?: Partial<Record<keyof Scores, string>>;
  /** Claude's view of each quarter of the stay. */
  quarters?: { quarter: string; summary: string; results: string; reached?: number; rag: "RED" | "AMBER" | "GREEN" }[];
  /** How many notes Claude was given, of how many in the file. */
  read?: { notes: number; of: number };
  records?: string;
  conclusion?: string;
  /** Who the resident is, in a few plain sentences (initials only). */
  profile?: string;
  /** Weak notes from this file, and the same note written outcome-first ([placeholders] for facts not in the records). */
  rewrites?: { date: string; risk: string; before: string; after: string }[];
  /** Serious points a manager must decide on (advice, supervision, whether the file is sent). */
  decisions?: string[];
  /** The notes action plan: each note, form or period that needs fixing, what's wrong with it and what to do. */
  fixes?: Fix[];
};
/** where = the exact note, form or period ("SD-9, 22 Jun", "8 Aug – 16 Oct, 11 notes"). */
export type Fix = { where: string; problem: string; todo: string };
export type RiskLink = "Linked" | "Partly" | "GAP";


const CODES = {
  ai_vague_notes: { sev: "MEDIUM", title: "AI suggests: notes don't show what support was given" },
  ai_no_outcomes: { sev: "MEDIUM", title: "AI suggests: notes don't record outcomes or next steps" },
  ai_copy_paste: { sev: "MEDIUM", title: "AI suggests: notes look copied between sessions" },
  ai_risk_not_in_star: { sev: "HIGH", title: "AI suggests: a risk in the notes isn't in the risk assessment" },
  ai_missed_disclosure: { sev: "HIGH", title: "AI suggests: a disclosure may not have been acted on" },
  ai_risk_score: { sev: "MEDIUM", title: "AI suggests: a risk score or review doesn't match the notes" },
  ai_records_conflict: { sev: "HIGH", title: "AI suggests: documents contradict each other" },
} as const;
type Code = keyof typeof CODES;

export const AI_SYSTEM = `You are the support manager of a UK supported exempt accommodation provider, reviewing one resident's file before it goes to the council (Housing Benefit review) or a managing agent. You must show more than minimal care, support or supervision, and the records must be genuine and made at the time.
You get: the automatic rule findings (already checked, with counts and dates), the STAR / risk assessment entries, the text of assessments, plans and forms ("[image]" marks a picture such as a drawn or pasted signature; each form's header says whether it is signed), and every support note with its session date, the date it was written, the mode and the login. Names are redacted to initials; the support worker's name is given.

Write the review the way an experienced manager would for their own team: specific, factual, calm and direct. Use counts ("15 of 18 notes"), dates ("6 Aug"), times where given, logins, and short quotes from the notes in single quotes (under 15 words each). Compare documents with each other and with the notes: dates, scores, health, substances, signatures, who is named. Never invent anything that isn't in the records. Never suggest editing, deleting or re-dating records: anything late is a new note headed LATE ENTRY, and gaps are explained in a dated manager note.

Reply with JSON only, no other text:
{
 "headline": "2-4 sentences: the main concerns with numbers and dates, then what can and can't be relied on.",
 "profile": "2-4 plain sentences on who the resident is, from the records only: age, where they're from, health and diagnoses, what has happened to them, their goals and income. Initials only.",
 "documents": [{"doc": "each document, and each specific record or fact that is a problem, e.g. 'Risk assessment 2 (10 Feb 2026)', '23 Nov 2026 note', 'Savings', 'Signatures', 'Latest contact'", "status": "OK|Issues|Unreliable|Missing|N/A|Copied|Not done|Unresolved|Gap", "found": "1-3 sentences of what it shows, with dates. Say where documents contradict each other (e.g. 'no savings' on the risk assessment, £16,000 in a note), where a review or assessment repeats an earlier one, dates in the future, and scores that change with no reason"}],
 "findings": [{"severity": "Critical|High|Medium", "text": "one specific finding with the evidence"}],
 "scores": {"assessed": 0-4, "personCentred": 0-4, "delivered": 0-4, "outcomes": 0-4, "honest": 0-4},
 "scoreReasons": {"assessed": "one sentence of evidence for that score, with dates or counts", "personCentred": "...", "delivered": "...", "outcomes": "...", "honest": "..."},
 "autoRed": "empty, or the serious issue that makes this file RED whatever the score: no contact for weeks, notes made after the records were requested, notes pre-filled before the session, AI-written notes, or another person's records in the file",
 "riskReview": [{"area": "risk area as named on the risk assessment", "score": "its score; if it was scored more than once, every score oldest first, e.g. '8, 9, 8, 7'", "verdict": "what the notes actually show for this risk: sessions, dates, referrals, results (1-2 sentences)", "link": "Linked (support matches the risk and shows a result) | Partly (talked about, no result) | GAP (no support for that risk)", "now": "1-10 on the journey scale, where the notes show the resident now", "target": "1-10, a realistic target by the 3-month review", "next": "the next outcome step for this risk, concrete and done with the resident, e.g. 'Pension Credit claim made together' or 'referral to the local drug and alcohol service made' (not 'discuss' or 'signpost')", "proof": "what to save in the file to prove it, e.g. 'claim reference' or 'referral confirmation'"}],
 "quarters": [{"quarter": "Q1, Q2, ... as listed under 'Quarters of this stay'", "summary": "2-3 sentences: how often they were seen, what the support worked on, and how the records were made that quarter, with counts and dates", "results": "what changed for the resident that quarter, with the proof on file, or 'none recorded'", "reached": "how many of that quarter's notes record an output (e.g. a referral or claim made, with proof) or an outcome (a change for the resident), as a number", "rag": "RED | AMBER | GREEN for that quarter"}],
 "records": "1-3 sentences on how the records were made: created dates against session dates, batches typed in one sitting with dates and times, blank or pre-filled notes, signatures",
 "conclusion": "1-2 sentences: the overall judgement a council reviewer would reach, and the biggest gap",
 "working": ["specific things that are good, e.g. weekly in-person contact on topics relevant to the goals"],
 "actions": [{"action": "specific action, with who to contact and what proof to save", "owner": "Manager | the worker's name | Allocated worker | a different worker", "by": "Today | Within 3 days | Within 5 days | On request"}],
 "decisions": ["serious points a manager must decide on that the worker can't fix: e.g. benefits or legal advice, overpayments, safeguarding, supervision of the worker, checking the worker's other files, whether this file is sent as it is"],
 "fixes": [{"where": "exactly which record or period: a form and its date ('SD-9, 22 Jun', 'Risk assessment, 4 Aug'), a note ('23 Oct note'), a run of notes ('8 Aug – 16 Oct, 11 notes'), a gap ('22 Jun – 7 Aug, first 6 weeks') or 'This week'", "problem": "what doesn't add up in it, with the facts: dates, names, quotes, scores, what's missing", "todo": "what the worker must do about it: a LATE ENTRY saying what, a form redone with the resident and signed today, a referral with the reference saved, a welfare visit, proof to save"}],
 "rewrites": [{"date": "date of a weak note in this file", "risk": "the risk it should have worked on, with its score", "before": "a short quote from that note (under 50 words)", "after": "the same session written outcome-first: need and score, what was done, the output with proof, what changed in the resident's words, next step and date. Use [square brackets] for every fact the records don't give; never invent one"}],
 "conversations": [{"with": "e.g. the worker's name – fact-finding (recorded)", "why": "one line", "questions": ["specific questions"], "record": "what to keep on file"}],
 "flags": [{"code": "one of: ai_vague_notes, ai_no_outcomes, ai_copy_paste, ai_risk_not_in_star, ai_missed_disclosure, ai_risk_score, ai_records_conflict", "why": "one sentence"}]
}
Score each area 0-4 (whole numbers):
${AREAS.map((a) => `- ${a.key} (${a.label}): 0 = ${a.zero}; 2 = ${a.two}; 4 = ${a.four}.`).join("\n")}
Journey scale (based on the Outcomes Star): 1-2 stuck, not accepting help; 3-4 accepting help; 5-6 believing things can change, taking part; 7-8 learning to do it themselves; 9-10 self-reliant.
Review every quarter listed under 'Quarters of this stay', reading all the notes in it: this is the 3-monthly breakdown of the support from the start of the stay.
Score from the evidence only, and be strict: a council reviewer will be. List every risk on the risk assessment in riskReview, highest score first (up to 10).
Your findings list replaces the rule findings in the report, so include every rule finding that matters (reworded with the specific dates, counts and quotes the records show) plus anything else you find. Order findings from most to least serious; give at most 12. Give 4-10 actions. Give 3-10 fixes, oldest record first, one for each note, form or period that needs putting right (copied text, wrong name, unsigned, no interpreter recorded, no proof of a result, a gap in contact, a risk with no referral); never suggest writing notes for sessions that didn't happen. Give 1-2 rewrites, picking the weakest notes on the highest risks, and up to 5 decisions (none if nothing needs a manager). Always include a conversation with the worker, and one with the resident by a different worker if anything is doubtful. Only flag problems the rule findings don't already cover.`;

const day = (d: Date | null) => (d ? ukDate(d) : "no date");
const time = (d: Date | null) => (d && (d.getUTCHours() || d.getUTCMinutes()) ? ` ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}` : "");

/** How many of the newest whole notes fit in the notes' share of the prompt. */
export function fitNotes(m: AiMaterial, maxChars: number) {
  const budget = Math.floor(maxChars * 0.6);
  const lens = [...m.logs].sort((a, b) => (b.sessionAt?.getTime() ?? 0) - (a.sessionAt?.getTime() ?? 0)).map((l) => l.details.length + 110);
  let used = 0, kept = 0;
  for (const n of lens) { if (used + n > budget) break; used += n; kept++; }
  return { kept, total: m.logs.length };
}

/** The redacted record sent for one resident: rule findings, STAR, documents and every note. */
export function aiPrompt(m: AiMaterial, worker = "the worker", ruleFindings: Finding[] = [], maxChars = 80_000) {
  const names = [m.name, ...m.others];
  const rules = ruleFindings.map((f) => `- [${f.sev}] ${f.title}: ${f.detail}`);
  const star = m.star.map((s) => `- ${s.area || "unnamed area"}: score ${s.level ?? "blank"}, review due ${day(s.dueAt)}, updated ${day(s.updatedAt)}${time(s.updatedAt)}${s.updatedBy ? ` by ${redact(s.updatedBy, names)}` : ""}`);
  const notes = [...m.logs]
    .sort((a, b) => (a.sessionAt?.getTime() ?? 0) - (b.sessionAt?.getTime() ?? 0))
    .map((l) => `[session ${day(l.sessionAt)}${time(l.sessionAt)} · written ${day(l.createdAt)}${time(l.createdAt)} · ${l.mode || l.type || "note"} · login ${redact(l.createdBy || "?", names)}${l.assignedTo !== null ? ` · assigned ${redact(l.assignedTo || "blank", names)}` : ""}] ${redact(l.details, names)}`);
  const { kept, total } = fitNotes(m, maxChars);
  const quarters = contactRecord(m.logs, new Date())?.quarters ?? [];
  const docs = m.docs.map((d) => `--- ${d.type.replace(/_/g, " ").toLowerCase()} · file ${redact(d.file, names)} · dated ${day(d.date)}${d.signature && d.signature !== "no_box" ? ` · signature: ${({ signed: "signed", unsigned: "signature boxes left blank", unknown: "scan, check by hand" } as const)[d.signature]}` : ""} ---\n${redact(d.text, names).slice(0, 8000)}`);
  const cap = (t: string, n: number) => (t.length > n ? `${t.slice(0, n)}\n[cut short]` : t);
  return [
    `Support worker: ${worker}`,
    `Automatic rule findings:\n${rules.join("\n") || "none"}`,
    `STAR / risk assessment entries:\n${star.join("\n") || "none recorded"}`,
    `Assessments, plans and forms:\n${cap(docs.join("\n\n"), Math.floor(maxChars * 0.35)) || "none uploaded"}`,
    `Quarters of this stay:\n${quarters.map((q) => `- ${q.label}: ${q.from} to ${q.to} (${q.sessions} notes)`).join("\n") || "none"}`,
    // Keep the newest whole notes if the record is very long.
    `Support notes, oldest first (${kept === total ? `all ${total}` : `the newest ${kept} of ${total}; older notes are left out, so don't judge the quarters before them from the notes`}):\n${notes.slice(total - kept).join("\n") || "(no notes)"}`,
  ].join("\n\n");
}

const str = (v: unknown, max = 600) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const arr = <T>(v: unknown, max: number, map: (x: Record<string, unknown>) => T | null): T[] =>
  Array.isArray(v) ? v.slice(0, max).map((x) => (x && typeof x === "object" ? map(x as Record<string, unknown>) : typeof x === "string" ? map({ text: x }) : null)).filter((x): x is T => x !== null) : [];
const step = (v: unknown) => {
  const n = typeof v === "string" && v.trim() ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? Math.max(1, Math.min(10, Math.round(n))) : null;
};
const journey = (r: Record<string, unknown>) => {
  const now = step(r.now), target = step(r.target);
  return now && target ? { now, target: Math.max(now, target) } : {};
};
const LINKS: RiskLink[] = ["Linked", "Partly", "GAP"];
const STATUSES: AiDocStatus[] = ["OK", "Issues", "Unreliable", "Missing", "N/A", "Copied", "Not done", "Unresolved", "Gap"];

/** Turns Claude's reply into a review and "AI suggests" findings. Malformed replies give null. */
export function parseAiReply(reply: string): { review: AiReview | null; findings: Finding[] } {
  let p: Record<string, unknown>;
  try {
    p = JSON.parse(reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1));
  } catch {
    return { review: null, findings: [] };
  }
  const review: AiReview = {
    headline: str(p.headline, 900),
    documents: arr(p.documents, 16, (d) => (str(d.doc) ? { doc: str(d.doc, 80), status: STATUSES.includes(d.status as AiDocStatus) ? (d.status as AiDocStatus) : "Issues", found: str(d.found, 700) } : null)),
    findings: arr(p.findings, 12, (f) => (str(f.text) ? { severity: (["Critical", "High", "Medium"].includes(String(f.severity)) ? f.severity : "Medium") as AiReview["findings"][number]["severity"], text: str(f.text, 900) } : null)),
    riskReview: arr(p.riskReview, 12, (r) => (str(r.area) ? { area: str(r.area, 60), score: str(r.score, 80), verdict: str(r.verdict, 500), ...(LINKS.includes(r.link as RiskLink) && { link: r.link as RiskLink }), ...journey(r), ...(str(r.next) && { next: str(r.next, 200) }), ...(str(r.proof) && { proof: str(r.proof, 120) }) } : null)),
    working: arr(p.working, 8, (w) => str(w.text ?? w, 400) || null),
    actions: arr(p.actions, 12, (a) => (str(a.action) ? { action: str(a.action, 400), owner: str(a.owner, 60) || "Manager", by: str(a.by, 40) || "Within 5 days" } : null)),
    conversations: arr(p.conversations, 3, (c) => (str(c.with) ? { with: str(c.with, 80), why: str(c.why, 200), questions: arr(c.questions, 8, (q) => str(q.text ?? q, 300) || null), record: str(c.record, 200) } : null)),
  };
  const sc = p.scores && typeof p.scores === "object" ? (p.scores as Record<string, unknown>) : null;
  const scores = Object.fromEntries(AREAS.flatMap((a) => (typeof sc?.[a.key] === "number" ? [[a.key, Math.max(0, Math.min(4, Math.round(sc[a.key] as number)))]] : [])));
  if (Object.keys(scores).length === AREAS.length) review.scores = scores;
  for (const k of ["autoRed", "records", "conclusion", "profile"] as const) if (str(p[k])) review[k] = str(p[k], k === "profile" ? 900 : 600);
  const rewrites = arr(p.rewrites, 2, (x) => (str(x.before) && str(x.after) ? { date: str(x.date, 30), risk: str(x.risk, 80), before: str(x.before, 500), after: str(x.after, 900) } : null));
  if (rewrites.length) review.rewrites = rewrites;
  const decisions = arr(p.decisions, 5, (d) => str(d.text ?? d, 400) || null);
  if (decisions.length) review.decisions = decisions;
  const fixes = arr(p.fixes, 12, (f) => (str(f.where) && str(f.problem) ? { where: str(f.where, 60), problem: str(f.problem, 500), todo: str(f.todo, 400) } : null));
  if (fixes.length) review.fixes = fixes;
  const sr = p.scoreReasons && typeof p.scoreReasons === "object" ? (p.scoreReasons as Record<string, unknown>) : null;
  const reasons = Object.fromEntries(AREAS.flatMap((a) => (str(sr?.[a.key]) ? [[a.key, str(sr![a.key], 300)]] : [])));
  if (Object.keys(reasons).length) review.scoreReasons = reasons;
  const quarters = arr(p.quarters, 40, (x) => (str(x.quarter) && str(x.summary) ? { quarter: str(x.quarter, 6), summary: str(x.summary, 500), results: str(x.results, 300), ...(Number.isFinite(Number(x.reached)) && x.reached !== "" && x.reached !== null && { reached: Math.max(0, Math.round(Number(x.reached))) }), rag: (["RED", "AMBER", "GREEN"].includes(str(x.rag).toUpperCase()) ? str(x.rag).toUpperCase() : "AMBER") as "RED" | "AMBER" | "GREEN" } : null));
  if (quarters.length) review.quarters = quarters;
  const seen = new Set<string>();
  const findings = arr(p.flags, 6, (f) => {
    const code = str(f.code, 40) as Code;
    if (!(code in CODES) || seen.has(code)) return null;
    seen.add(code);
    return { sev: CODES[code].sev, code, title: CODES[code].title, detail: `${str(f.why, 300)} Suggested by AI: check the records before acting.` } as Finding;
  });
  return { review: review.headline || review.findings.length ? review : null, findings };
}

export const aiEnabled = () => Boolean(process.env.ANTHROPIC_API_KEY);

/** `effort` caps how long the model thinks first; thinking counts against maxTokens. */
export async function askClaude(user: string, system: string, maxTokens: number, effort?: "low" | "medium" | "high"): Promise<string | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 300_000);
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY!, "anthropic-version": "2023-06-01" },
      // Sonnet 5.5 rejects temperature/top_p/top_k with a 400, so none are sent. Override with FA_AI_MODEL.
      body: JSON.stringify({ model: process.env.FA_AI_MODEL || "claude-sonnet-5-5", max_tokens: maxTokens, system, messages: [{ role: "user", content: user }], ...(effort && { output_config: { effort } }) }),
      signal: controller.signal,
    });
    if (!res.ok) {
      // Anthropic's error message says what was wrong with the request; it never echoes the notes.
      const err = (await res.json().catch(() => null)) as { error?: { type?: string; message?: string } } | null;
      console.error("[file-assurance] AI reading", res.status, err?.error?.type ?? "", (err?.error?.message ?? "").slice(0, 300));
      return null;
    }
    const data = (await res.json()) as { content?: { type: string; text?: string }[]; stop_reason?: string };
    if (data.stop_reason === "max_tokens") console.error("[file-assurance] AI reply cut off at", maxTokens, "tokens; block types:", (data.content ?? []).map((p) => p.type).join(","));
    return data.content?.filter((p) => p.type === "text").map((p) => p.text ?? "").join("") ?? null;
  } catch (err) {
    console.error("[file-assurance] AI reading failed:", err instanceof Error ? err.name : "unknown");
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/** A full review per resident ref. Up to 60 residents, five at a time; failures just mean no AI section. */
const MILD_NOTE = "\n\nThis is a MILD audit: keep it short. Headline, documents, scores, autoRed, records, conclusion, the 3-6 most important findings and up to 6 risk areas. Leave working, actions and conversations as empty lists.";

/** Intense reads up to 80k characters per resident and writes the full review; mild reads 25k and writes a short one. */
/** Prompt sizes: Intense reads about 400 typical notes in full, Mild about 100. */
const INTENSE_CHARS = 300_000, MILD_CHARS = 80_000;
export async function aiReview(material: Map<string, AiMaterial>, residents: ResidentResult[], depth: "MILD" | "INTENSE" = "INTENSE"): Promise<Map<string, { review: AiReview | null; findings: Finding[] }>> {
  const out = new Map<string, { review: AiReview | null; findings: Finding[] }>();
  if (!aiEnabled()) return out;
  const queue = [...material.entries()].filter(([, m]) => m.logs.length || m.docs.length || m.star.length).slice(0, 60);
  await Promise.all(
    Array.from({ length: 5 }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const r = residents.find((x) => x.ref === next![0]);
        const reply = depth === "MILD" ? await askClaude(aiPrompt(next[1], r?.worker, r?.findings, MILD_CHARS) + MILD_NOTE, AI_SYSTEM, 10000) : await askClaude(aiPrompt(next[1], r?.worker, r?.findings, INTENSE_CHARS), AI_SYSTEM, 20000);
        if (reply) {
          const got = parseAiReply(reply);
          const { kept, total } = fitNotes(next[1], depth === "MILD" ? MILD_CHARS : INTENSE_CHARS);
          if (got.review) got.review.read = { notes: kept, of: total };
          out.set(next[0], got);
        }
      }
    }),
  );
  return out;
}

/* ---------- Whole-check summary ---------- */

export type AiOverview = { summary: string; issues: { issue: string; residents: string; fix: string }[] };

export const OVERVIEW_SYSTEM = `You are the support manager of a UK supported exempt accommodation provider writing the cover summary of a file review for management.
You get each resident (initials), their worker, rating, rule findings and the per-resident review headline.
Reply with JSON only:
{"summary": "4-7 sentences: what the review found overall with numbers, what will be noticed by the council or managing agent, the recommendation, and the quick fixes to do today (name residents by initials)",
 "issues": [{"issue": "a problem seen in more than one file", "residents": "initials, with counts where useful", "fix": "what to do before anything is sent"}]}
Give 3-8 issues. Be specific and calm. Never suggest editing or re-dating records: late items are LATE ENTRY notes and gaps are explained in dated manager notes.`;

export function overviewPrompt(r: RunResult) {
  const notChecked = r.files.filter((f) => f.status === "NOT_CHECKED").length;
  const lines = r.residents.map((x) => `${x.initials} | worker ${x.worker} | moved in ${x.movedIn ?? "unknown"} | ${x.rating}${x.ai?.headline ? `\n  Review: ${x.ai.headline}` : ""}${x.findings.length ? `\n${x.findings.map((f) => `  - [${f.sev}] ${f.title}: ${f.detail}`).join("\n")}` : "\n  no issues"}`);
  const ctx = r.context?.requestedBy ? `Requested by ${r.context.requestedBy}${r.context.requestDate ? ` on ${r.context.requestDate}` : ""}${r.context.dueBy ? `, due ${r.context.dueBy}` : ""}.\n` : "";
  return `${ctx}${r.residents.length} residents, ${r.files.length} files (${notChecked} not checked).\n\n${lines.join("\n").slice(0, 60_000)}`;
}

export function parseOverview(reply: string): AiOverview | null {
  try {
    const p = JSON.parse(reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1)) as Record<string, unknown>;
    const summary = str(p.summary, 2000);
    const issues = arr(p.issues, 10, (i) => (str(i.issue) ? { issue: str(i.issue, 200), residents: str(i.residents, 200), fix: str(i.fix, 300) } : null));
    return summary ? { summary, issues } : null;
  } catch {
    return null;
  }
}

/** The management summary of a whole check, stored as JSON text on the run. */
export async function aiBreakdown(r: RunResult) {
  if (!aiEnabled() || !r.residents.length) return null;
  const reply = await askClaude(overviewPrompt(r), OVERVIEW_SYSTEM, 6000);
  const o = reply ? parseOverview(reply) : null;
  return o ? JSON.stringify(o) : null;
}

/** Reads a stored summary (JSON, or plain text from older checks). */
export function readOverview(stored: string | null | undefined): AiOverview | null {
  if (!stored) return null;
  try {
    const o = JSON.parse(stored) as AiOverview;
    if (o && typeof o.summary === "string") return { summary: o.summary, issues: Array.isArray(o.issues) ? o.issues : [] };
  } catch {
    /* older plain-text summary */
  }
  return { summary: stored, issues: [] };
}
