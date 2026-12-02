import { redact } from "./redact";
import { ukDate, type Doc, type StarEntry, type SupportLog } from "./records";
import type { Finding } from "./checks";
import type { RunResult } from "./run";

/**
 * Optional AI reading (Settings → "Read notes with AI"). After the rule
 * checks, each resident's recent notes are redacted on our server (names to
 * initials, NI/DOB/bank details removed) and sent to Claude, which looks for
 * what rules can't: vague notes, risks missing from the STAR, missed
 * disclosures. Its findings are labelled "AI suggests" and never rated
 * critical. Nothing is sent unless the provider switches it on.
 */

export type AiMaterial = { name: string; others: string[]; logs: SupportLog[]; star: StarEntry[]; docs: Doc[] };

const CODES = {
  ai_vague_notes: { sev: "MEDIUM", title: "AI suggests: notes don't show what support was given" },
  ai_no_outcomes: { sev: "MEDIUM", title: "AI suggests: notes don't record outcomes or next steps" },
  ai_copy_paste: { sev: "MEDIUM", title: "AI suggests: notes look copied between sessions" },
  ai_risk_not_in_star: { sev: "HIGH", title: "AI suggests: a risk in the notes isn't in the risk assessment" },
  ai_missed_disclosure: { sev: "HIGH", title: "AI suggests: a disclosure may not have been acted on" },
  ai_risk_score: { sev: "MEDIUM", title: "AI suggests: a risk score or review doesn't match the notes" },
} as const;
type Code = keyof typeof CODES;

export const AI_SYSTEM = `You are a senior supported-housing compliance reviewer in the UK. You read one resident's full support record before it goes to a council for Housing Benefit evidence (supported exempt accommodation: more than minimal care, support or supervision must be evidenced).
You get every support note (already redacted: names are initials), the STAR / risk assessment entries, and the text of any risk assessments, support plans and needs assessments.

Write an in-depth analysis in UK English, in the same style as the provider's File Assurance resident plans, with exactly these headings, each on its own line, and short "- " lines under each:
Bottom line
What's working
Support actually given
Quality of the notes
Risk assessment review
Risks not covered
Timeline and gaps
Housing Benefit evidence
Actions
Conversations to have
"Bottom line" is one or two lines a manager can act on today. In "Risk assessment review" go through each risk area: is the score justified by the notes, is it current, are actions and review dates realistic, and is there evidence the actions happened. In "Actions" give each line as: action — owner (worker or manager) — by when (today, 3 days, 5 days).
Quote short phrases from the notes where useful (under 15 words). Use dates. Be specific, fair and calm. Follow these rules in everything you suggest: never edit, delete or change the date of an existing record; anything late is a new note starting "LATE ENTRY"; staff use their own login only; gaps are explained in a dated manager note. Don't invent anything that isn't in the records.

Then on a new line write exactly ===FINDINGS=== followed by JSON only: {"findings":[{"code":"...","date":"dd/mm/yyyy or empty","why":"one plain sentence, no names"}]} using only these codes, for clear problems, at most 6:
- ai_vague_notes: notes don't say what support was actually given
- ai_no_outcomes: notes don't record outcomes or agreed next steps
- ai_copy_paste: notes are near-identical across different sessions
- ai_risk_not_in_star: a risk in the notes has no matching risk assessment area
- ai_missed_disclosure: the resident disclosed harm, risk or crisis and no later note shows action
- ai_risk_score: a risk score or review doesn't match what the notes describe`;

const day = (d: Date | null) => (d ? ukDate(d) : "no date");

/** The redacted record sent for one resident: all notes, the STAR and the assessment documents. */
export function aiPrompt(m: AiMaterial, maxChars = 60_000) {
  const names = [m.name, ...m.others];
  const star = m.star.map((s) => `- ${s.area || "unnamed area"}: score ${s.level ?? "blank"}, review due ${day(s.dueAt)}, updated ${day(s.updatedAt)}${s.updatedBy ? ` by ${redact(s.updatedBy, names)}` : ""}`);
  const notes = [...m.logs]
    .sort((a, b) => (a.sessionAt?.getTime() ?? 0) - (b.sessionAt?.getTime() ?? 0))
    .map((l) => `[${day(l.sessionAt)} · written ${day(l.createdAt)} · ${l.mode || l.type || "note"} · ${redact(l.createdBy || "", names)}] ${redact(l.details, names)}`);
  const docs = m.docs.map((d) => `--- ${d.type.replace(/_/g, " ").toLowerCase()} (${day(d.date)}) ---\n${redact(d.text, names).slice(0, 6000)}`);
  const cap = (t: string, n: number) => (t.length > n ? `${t.slice(0, n)}\n[cut short]` : t);
  return [
    `STAR / risk assessment entries:\n${star.join("\n") || "none recorded"}`,
    `Assessments, plans and forms:\n${cap(docs.join("\n\n"), Math.floor(maxChars * 0.35)) || "none"}`,
    // Keep the newest notes if the record is very long.
    `Support notes, oldest first (${notes.length}):\n${notes.join("\n").slice(-Math.floor(maxChars * 0.65)) || "(no notes)"}`,
  ].join("\n\n");
}

/** Splits Claude's reply into the written analysis and the findings. */
export function parseAiReply(reply: string): { analysis: string; findings: Finding[] } {
  const [analysis, json = ""] = reply.split("===FINDINGS===");
  return { analysis: analysis.trim().slice(0, 12_000), findings: parseAiFindings(json || reply) };
}

/** Turns Claude's reply into findings. Unknown codes and malformed replies are dropped. */
export function parseAiFindings(reply: string): Finding[] {
  const json = reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1);
  let parsed: { findings?: { code?: string; date?: string; why?: string }[] };
  try {
    parsed = JSON.parse(json);
  } catch {
    return [];
  }
  const seen = new Set<string>();
  return (parsed.findings ?? [])
    .filter((f): f is { code: Code; date?: string; why?: string } => typeof f.code === "string" && f.code in CODES && !seen.has(f.code) && Boolean(seen.add(f.code)))
    .slice(0, 6)
    .map((f) => ({
      sev: CODES[f.code].sev,
      code: f.code,
      title: CODES[f.code].title,
      detail: `${String(f.why ?? "").slice(0, 300)}${f.date ? ` (around ${String(f.date).slice(0, 12)})` : ""} Suggested by AI: check the records before acting.`,
    }));
}

export const aiEnabled = () => Boolean(process.env.ANTHROPIC_API_KEY);

async function askClaude(user: string, system = AI_SYSTEM, maxTokens = 800): Promise<string | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 120_000);
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY!, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: process.env.FA_AI_MODEL || "claude-sonnet-5-5", max_tokens: maxTokens, temperature: 0, system, messages: [{ role: "user", content: user }] }),
      signal: controller.signal,
    });
    if (!res.ok) {
      console.error("[file-assurance] AI reading", res.status);
      return null;
    }
    const data = (await res.json()) as { content?: { type: string; text?: string }[] };
    return data.content?.filter((p) => p.type === "text").map((p) => p.text ?? "").join("") ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/** In-depth analysis and findings per resident ref. Up to 60 residents, five at a time; failures just mean no AI section. */
export async function aiReview(material: Map<string, AiMaterial>): Promise<Map<string, { analysis: string; findings: Finding[] }>> {
  const out = new Map<string, { analysis: string; findings: Finding[] }>();
  if (!aiEnabled()) return out;
  const queue = [...material.entries()].filter(([, m]) => m.logs.length || m.docs.length || m.star.length).slice(0, 60);
  await Promise.all(
    Array.from({ length: 5 }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const reply = await askClaude(aiPrompt(next[1]), AI_SYSTEM, 4000);
        if (reply) out.set(next[0], parseAiReply(reply));
      }
    }),
  );
  return out;
}

export const BREAKDOWN_SYSTEM = `You are a supported-housing compliance lead writing for the manager of a UK supported exempt accommodation provider.
You get the results of an automatic check of support records: residents by initials, their worker, rating and findings.
Write a plain-English breakdown in UK English, under 450 words, with exactly these headings on their own lines:
Overall
Fix first
Patterns
By worker
Before sending to the council
Under each heading write short lines starting with "- ". Be specific (use initials and worker names as given), practical and calm.
Never tell anyone to change dates or edit old records: late items are added as new notes marked LATE ENTRY.
Don't invent facts that aren't in the results.`;

/** What the breakdown is written from: results only (initials, ratings, findings). No notes or names. */
export function breakdownPrompt(r: RunResult) {
  const notChecked = r.files.filter((f) => f.status === "NOT_CHECKED").length;
  const lines = r.residents.map((x) => `${x.initials} | worker: ${x.worker} | ${x.rating}${x.findings.length ? `\n${x.findings.map((f) => `  - [${f.sev}] ${f.title}: ${f.detail}`).join("\n")}` : " | no issues"}${x.aiAnalysis ? `\n  In-depth read (excerpt): ${x.aiAnalysis.slice(0, 1200)}` : ""}`);
  return `${r.residents.length} residents, ${r.files.length} files (${notChecked} not checked).\n\n${lines.join("\n").slice(0, 40_000)}`;
}

/** A written breakdown of a whole check, or null if AI isn't set up or the call failed. */
export async function aiBreakdown(r: RunResult) {
  if (!aiEnabled() || !r.residents.length) return null;
  const text = await askClaude(breakdownPrompt(r), BREAKDOWN_SYSTEM, 1200);
  return text?.trim().slice(0, 6000) || null;
}
