import type { ResidentResult } from "./run";

/**
 * The support-quality score in the reports: each resident is scored 0–4 on
 * five areas (out of 20) and given a RAG. A serious issue makes it RED
 * whatever the score. Claude's scores are used when the AI read the file;
 * otherwise the score is estimated from the rule checks.
 */

export const AREAS = [
  { key: "assessed", label: "Risk assessed", zero: "No assessment, or not about this person", two: "Scored, but plans generic or 5+ risks missed", four: "Every risk scored and described; specific plan for every 5+; reviewed at 3 months" },
  { key: "personCentred", label: "Person-centred", zero: "Template or copied text", two: "Some personal detail, mostly generic teaching", four: "Clearly about this person: their goals, words and circumstances" },
  { key: "delivered", label: "Support delivered", zero: "No sessions recorded", two: "Sessions with gaps, or not on the highest risks", four: "Weekly, on the highest risks, no gaps" },
  { key: "outcomes", label: "Outcome-based", zero: "Talk only", two: "Some results (e.g. one application)", four: "Referrals, registrations and applications with proof on file" },
  { key: "honest", label: "Honest records", zero: "Backfilled, pre-filled, AI or copied", two: "Typed up later in batches", four: "Written on the day and signed" },
] as const;
export type AreaKey = (typeof AREAS)[number]["key"];
export type Scores = Record<AreaKey, number>;
export type Rag = "GREEN" | "AMBER" | "RED";
export type Score = { areas: Scores; total: number; rag: Rag; autoRed: string | null; estimated: boolean };

export const RAG_RULE = "RAG: 15–20 GREEN · 10–14 AMBER · 0–9 RED. A serious issue (no contact for weeks, notes made after the records were asked for, pre-filled or copied notes, AI or another person's records) makes it RED whatever the score.";

/** Rule findings that make a file RED whatever it scores. */
const AUTO_RED: Record<string, string> = {
  backdated_after_request: "Notes created after the records were requested",
  created_before_session: "Notes written before the session took place",
  ai_link: "AI-written text in the notes",
  other_resident: "Another person's records in this file",
  claim_gap: "No contact for weeks",
  copied_notes: "Notes copied word for word from earlier notes",
  copied_document: "Assessment or plan copied from an earlier one",
};

/** Points off an area for each rule finding (rules-only estimate), and caps that hold even when Claude scored. */
const PENALTY: Record<string, [AreaKey, number]> = {
  star_missing: ["assessed", 4], star_blank: ["assessed", 2], star_overdue: ["assessed", 1], star_late: ["assessed", 1], review_early: ["assessed", 1], ai_risk_not_in_star: ["assessed", 1], ai_risk_score: ["assessed", 1], no_primary_need: ["assessed", 1], copied_document: ["assessed", 2], ra_stale: ["assessed", 1], score_jump: ["assessed", 1],
  repeated_note: ["personCentred", 1], ai_copy_paste: ["personCentred", 2], ai_vague_notes: ["personCentred", 1], short_notes: ["personCentred", 1], copied_notes: ["personCentred", 2],
  claim_gap: ["delivered", 2], no_in_person: ["delivered", 1], disclosure_no_action: ["delivered", 1], ai_missed_disclosure: ["delivered", 1],
  ai_no_outcomes: ["outcomes", 1],
  late_notes: ["honest", 2], bulk_same_day: ["honest", 2], shared_login: ["honest", 1], worker_not_named: ["honest", 1], unsigned: ["honest", 1], dates_out_of_order: ["honest", 1], future_date: ["honest", 1],
};
/** Which of the five areas a rule finding counts against. */
export const areaOf = (code: string): AreaKey | undefined => PENALTY[code]?.[0];
const HONEST_CAP: Record<string, number> = { backdated_after_request: 0, created_before_session: 0, ai_link: 0, other_resident: 0, copied_notes: 0, copied_document: 1, late_notes: 2, bulk_same_day: 2 };

const clamp = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.min(4, Math.round(n))) : null);

export const ragOf = (total: number, autoRed: string | null = null): Rag => (autoRed || total < 10 ? "RED" : total < 15 ? "AMBER" : "GREEN");
export const RAG_ORDER: Record<Rag, number> = { RED: 0, AMBER: 1, GREEN: 2 };

export function scoreOf(r: ResidentResult): Score {
  const codes = new Set(r.findings.map((f) => f.code));
  const ai = r.ai?.scores;
  const estimated = !ai;
  const areas: Scores = { assessed: 4, personCentred: 3, delivered: 4, outcomes: 2, honest: 4 };
  if (ai) for (const a of AREAS) areas[a.key] = clamp(ai[a.key]) ?? areas[a.key];
  else {
    for (const c of codes) if (PENALTY[c]) areas[PENALTY[c][0]] -= PENALTY[c][1];
    if (!r.notes) Object.assign(areas, { delivered: 0, outcomes: 0, personCentred: 0 });
  }
  // Facts the rule checks found hold whatever was scored.
  for (const c of codes) if (c in HONEST_CAP) areas.honest = Math.min(areas.honest, HONEST_CAP[c]);
  if (codes.has("star_missing")) areas.assessed = 0;
  for (const a of AREAS) areas[a.key] = clamp(areas[a.key]) ?? 0;
  const total = AREAS.reduce((n, a) => n + areas[a.key], 0);
  const ruleRed = [...codes].map((c) => AUTO_RED[c]).filter(Boolean);
  // Claude's wording when it gave one (it names the same issue the rules found, with the dates).
  const autoRed = r.ai?.autoRed?.trim() || [...new Set(ruleRed)].slice(0, 2).join("; ") || null;
  return { areas, total, rag: ragOf(total, autoRed), autoRed, estimated };
}

/** A worker's files together: average score, and the worst RAG among them. */
export function workerScore(rs: ResidentResult[]) {
  const s = rs.map(scoreOf);
  const average = s.length ? s.reduce((n, x) => n + x.total, 0) / s.length : 0;
  const rag = s.reduce<Rag>((worst, x) => (RAG_ORDER[x.rag] < RAG_ORDER[worst] ? x.rag : worst), "GREEN");
  return { average, rag, scores: s };
}
