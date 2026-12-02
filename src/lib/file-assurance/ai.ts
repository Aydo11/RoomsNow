import { redact } from "./redact";
import { ukDate, type Doc, type StarEntry, type SupportLog } from "./records";
import type { Finding } from "./checks";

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
} as const;
type Code = keyof typeof CODES;

export const AI_SYSTEM = `You audit UK supported-housing support records before they go to a council for Housing Benefit evidence.
You are given one resident's recent support notes (already redacted) and their risk assessment areas.
Report only clear problems of these kinds:
- ai_vague_notes: notes don't say what support was actually given
- ai_no_outcomes: notes don't record outcomes or agreed next steps
- ai_copy_paste: notes are near-identical across different sessions
- ai_risk_not_in_star: a risk described in the notes (e.g. self-harm, debt, substance use, exploitation, health) has no matching risk assessment area
- ai_missed_disclosure: the resident disclosed harm, risk or crisis and no later note shows action
Reply with JSON only: {"findings":[{"code":"...","date":"dd/mm/yyyy or empty","why":"one plain sentence, no names"}]}. At most 5 findings. If the records are fine, reply {"findings":[]}.`;

/** The redacted text sent for one resident. */
export function aiPrompt(m: AiMaterial, maxChars = 12_000) {
  const names = [m.name, ...m.others];
  const areas = [...new Set(m.star.map((s) => s.area).filter(Boolean))];
  const notes = [...m.logs]
    .sort((a, b) => (b.sessionAt?.getTime() ?? 0) - (a.sessionAt?.getTime() ?? 0))
    .slice(0, 40)
    .map((l) => `[${l.sessionAt ? ukDate(l.sessionAt) : "no date"} · ${l.mode || l.type || "note"}] ${redact(l.details, names)}`);
  const docs = m.docs.filter((d) => d.type === "SESSION_NOTE").slice(0, 10).map((d) => `[${d.date ? ukDate(d.date) : "no date"} · session note] ${redact(d.text, names).slice(0, 1500)}`);
  let body = [...notes, ...docs].join("\n");
  if (body.length > maxChars) body = body.slice(0, maxChars);
  return `Risk assessment areas: ${areas.length ? areas.join(", ") : "none recorded"}\n\nSupport notes, newest first:\n${body || "(no notes)"}`;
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
    .slice(0, 5)
    .map((f) => ({
      sev: CODES[f.code].sev,
      code: f.code,
      title: CODES[f.code].title,
      detail: `${String(f.why ?? "").slice(0, 300)}${f.date ? ` (around ${String(f.date).slice(0, 12)})` : ""} Suggested by AI: check the records before acting.`,
    }));
}

export const aiEnabled = () => Boolean(process.env.ANTHROPIC_API_KEY);

async function askClaude(user: string): Promise<string | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY!, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: process.env.FA_AI_MODEL || "claude-sonnet-4-5", max_tokens: 800, temperature: 0, system: AI_SYSTEM, messages: [{ role: "user", content: user }] }),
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

/** AI findings per resident ref. Up to 50 residents, four at a time; failures just mean no AI findings. */
export async function aiReview(material: Map<string, AiMaterial>): Promise<Map<string, Finding[]>> {
  const out = new Map<string, Finding[]>();
  if (!aiEnabled()) return out;
  const queue = [...material.entries()].filter(([, m]) => m.logs.length || m.docs.length).slice(0, 50);
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const reply = await askClaude(aiPrompt(next[1]));
        if (reply) out.set(next[0], parseAiFindings(reply));
      }
    }),
  );
  return out;
}
