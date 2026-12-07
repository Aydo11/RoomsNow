import { redact } from "./redact";

/**
 * Support Roadmap: turns a resident's risk assessment and support plan into
 * practical weekly session guides for the support worker. Nothing is stored:
 * documents are read in memory, the resident's name and address are taken
 * out before the AI sees the text (the name becomes [R]), and the roadmap
 * lives in the worker's page until they download it. Billing keeps one
 * credit line with no resident details.
 */

/** Credits by plan length; an update costs half (rounded up). */
export const ROADMAP_PRICE = { 4: 6, 6: 8, 8: 10, 12: 14 } as const;
export type RoadmapWeeks = keyof typeof ROADMAP_PRICE;
export const roadmapPrice = (weeks: number, update = false) => {
  const full = ROADMAP_PRICE[weeks as RoadmapWeeks] ?? ROADMAP_PRICE[6];
  return update ? Math.ceil(full / 2) : full;
};
export const RESIDENT = "[R]";

export type Source = { text: string; source: string };
export type FlagType = "Review required" | "Gap" | "Contradiction" | "Out of date" | "Safeguarding";
/** A risk from the risk assessment, with where it is now and the measurable change the route aims for. */
export type RiskTarget = { risk: string; score: string; now: string; target: string; byWeek: number; evidence: string; weeks: number[]; source: string };
export type Session = {
  week: number;
  title: string;
  /** The risk this session works on, with its score, e.g. "Cannabis (7)". */
  risk: string;
  change: "" | "New" | "Changed";
  changeNote: string;
  outcome: string;
  outcomeSource: string;
  prepare: string[];
  checkFirst: string[];
  advice: string[];
  start: string;
  main: string[];
  minutes: string;
  finish: string;
  planB: string;
  opening: string;
  choice: string;
  encourage: string;
  avoid: string[];
  ifTheySay: { they: string; reply: string }[];
  controls: Source[];
  watchFor: { sign: string; action: string }[];
  progressQuestion: string;
  residentAction: string;
  workerAction: string;
  tell: string;
};
export type Roadmap = {
  goals: Source[];
  nextFocus: string;
  nextFocusWhy: string;
  beforeYouGo: string[];
  flags: { type: FlagType; text: string; source: string; weeks: number[] }[];
  risks: RiskTarget[];
  safeguarding: boolean;
  sessions: Session[];
};

export type RoadmapInput = {
  name: string;
  address: string;
  risk: string;
  plan: string;
  other: string;
  changes: string;
  preferences: string;
  previous: string;
  frequency: string;
  length: string;
  mode: string;
  weeks: number;
};

const RULES = `You help a support worker at a UK supported accommodation provider plan practical support sessions for one resident, using the resident's own risk assessment and support plan. The resident is called ${RESIDENT}; their name and address have been removed.

Write for a support worker to use in conversation: plain English, short sentences, warm and respectful, strengths-based (start from what ${RESIDENT} can already do) and trauma-informed (offer choices, never pressure, explain why you're asking). Match any communication needs in the documents.

Rules:
- Use only the supplied documents and the worker's notes. Never invent a risk, a control, a diagnosis, a service name or a phone number. If something isn't in the documents, write "Not in the documents".
- Every risk control must come from the risk assessment, quoted or closely paraphrased, with its source (document and section or page heading). If none apply to a session, give an empty list.
- Be outcome-based and risk-led. Start from the risks on the risk assessment with the highest scores: they get the most sessions, and the earliest. For each, say where things are now (as the documents describe it, e.g. "uses cannabis daily") and set a realistic, measurable target with a week to reach it (e.g. "down to 3 days a week by week 6, and a referral to the local drug and alcohol service made"), plus the proof to keep on file (referral date and reference, letter, budget sheet, appointment card). Name a service only if the documents name it; otherwise describe the type of service.
- Every session outcome is a concrete change or result, not "talk about" or "discuss". Link it to a risk or a need or goal in the support plan, with its source.
- No medical, medication, legal or benefits-entitlement advice: say which professional or service to speak to instead. Practical advice (how to do a task, what to bring, how long it takes) is welcome.
- Every activity is a suggestion to agree with ${RESIDENT}, not an instruction.
- If the documents or notes mention self-harm, suicide, abuse, exploitation or any safeguarding concern, set "safeguarding": true and keep sessions within the agreed controls.
- If anything newly reported could affect a risk or a control, add a "Review required" flag naming the relevant section of the risk assessment and what to check. Never change a risk rating yourself.
- Flag gaps (a goal with no matching control, or a risk with no support action), contradictions between documents (quote both) and documents past their review date.
- If a previous roadmap is supplied, keep sessions already done out of the plan, keep unchanged upcoming sessions as they were (change ""), and mark sessions you add "New" or alter "Changed" with a one-line changeNote saying what changed and why.

`;

/** Step 1: the route only (short reply). */
const OUTLINE_SYSTEM = `${RULES}
This step plans the route only. The session guides are written separately, so keep this reply short.

Reply with JSON only:
{
 "goals": [{"text": "${RESIDENT}'s goal, in their own words where the plan quotes them", "source": "Support plan, section"}],
 "nextFocus": "suggested focus for the next session",
 "nextFocusWhy": "one line",
 "beforeYouGo": ["what to bring, what to read first, who to tell where you are"],
 "flags": [{"type": "Review required|Gap|Contradiction|Out of date|Safeguarding", "text": "what to check", "source": "document and section", "weeks": [1]}],
 "safeguarding": false,
 "risks": [{"risk": "risk as named on the risk assessment", "score": "its score, e.g. 7", "now": "where things are now, from the documents", "target": "measurable target", "byWeek": 6, "evidence": "proof to keep on file", "weeks": [1, 3, 6], "source": "Risk assessment, section"}],
 "sessions": [{"week": 1, "title": "short title", "risk": "the risk it works on, with its score, e.g. Cannabis (7)", "change": "", "changeNote": "", "outcome": "the result for ${RESIDENT} by the end of the session", "outcomeSource": "Risk assessment or support plan, section"}]
}
List risks highest score first (up to 6). Each session has only those seven fields.`;

/** Step 2: one week's full guide. */
const WEEK_SYSTEM = `${RULES}
This step writes ONE week's session guide. Keep every item short and practical: one or two sentences.

Reply with JSON only:
{"session": {
  "week": 1, "title": "short title", "risk": "the risk it works on, with its score", "outcome": "the change for ${RESIDENT}", "outcomeSource": "Support plan, section",
  "prepare": ["what to bring or prepare"], "checkFirst": ["what to read in the risk assessment first, with the section"], "advice": ["practical tips for this topic"],
  "start": "5 min check-in: what to cover", "main": ["3-5 small steps done together"], "minutes": "about 40 min", "finish": "5 min recap and next booking", "planB": "a lighter alternative",
  "opening": "natural opening question", "choice": "follow-up that gives a choice", "encourage": "what to say when it goes well", "avoid": ["words or phrases to avoid, and why"],
  "ifTheySay": [{"they": "a likely response", "reply": "a suggested reply and what to do"}],
  "controls": [{"text": "agreed control", "source": "Risk assessment, section"}],
  "watchFor": [{"sign": "early warning sign from the risk assessment", "action": "what to do"}],
  "progressQuestion": "one question to ask for their feedback",
  "residentAction": "one small specific action with a day", "workerAction": "one action for the worker", "tell": "who else to tell and why, or empty"
}}
Give 3 or 4 ifTheySay items, including what to do if ${RESIDENT} discloses something.`;

const cap = (t: string, n: number) => (t.length > n ? `${t.slice(0, n)}\n[cut short]` : t);

/** The text sent to the AI: name and address removed, personal identifiers redacted. */
export function roadmapPrompt(i: RoadmapInput) {
  const strip = (t: string) => {
    let out = redact(t, []);
    const name = i.name.trim();
    const parts = [name, ...name.split(/\s+/).filter((w) => w.length >= 3)];
    for (const p of parts.filter(Boolean)) out = out.replace(new RegExp(`\\b${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")}\\b`, "gi"), RESIDENT);
    for (const line of i.address.split(/[\n,]+/).map((l) => l.trim()).filter((l) => l.length >= 4)) out = out.split(line).join("[address]");
    return out.replace(/\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/gi, "[postcode]");
  };
  return [
    `Plan ${i.weeks} sessions, ${i.frequency}, about ${i.length} each, ${i.mode}.`,
    i.preferences.trim() && `Resident preferences and communication needs (from the worker):\n${strip(i.preferences)}`,
    i.changes.trim() && `What has changed recently (from the worker):\n${strip(i.changes)}`,
    `--- RISK ASSESSMENT ---\n${cap(strip(i.risk), 30_000) || "Not supplied. Give no risk controls; add a Gap flag saying the risk assessment wasn't supplied."}`,
    `--- SUPPORT PLAN ---\n${cap(strip(i.plan), 30_000) || "Not supplied."}`,
    i.other.trim() && `--- OTHER DOCUMENTS ---\n${cap(strip(i.other), 15_000)}`,
    i.previous.trim() && `--- PREVIOUS ROADMAP (update it) ---\n${cap(strip(i.previous), 20_000)}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

const s = (v: unknown, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "");
const list = (v: unknown, max = 8, len = 300) => (Array.isArray(v) ? v.map((x) => s(typeof x === "object" && x ? (x as { text?: unknown }).text : x, len)).filter(Boolean).slice(0, max) : []);
const objs = <T>(v: unknown, max: number, map: (o: Record<string, unknown>) => T | null) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object").map((x) => map(x as Record<string, unknown>)).filter((x): x is T => x !== null).slice(0, max) : []);
const FLAGS: FlagType[] = ["Review required", "Gap", "Contradiction", "Out of date", "Safeguarding"];

const json = (reply: string): Record<string, unknown> | null => {
  try {
    const v = JSON.parse(reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1));
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
};

type Ask = (user: string, system: string, maxTokens: number, effort?: "low") => Promise<string | null>;
const WEEK_STEP = (route: string, week: number) =>
  `\n\nTHE AGREED ROUTE AND RISK TARGETS (keep each week's title, risk and outcome, and work towards the targets):\n${route}\n\nWrite the session guide for week ${week} only.`;

/**
 * Writes the roadmap in steps so long plans (up to 12 weeks) never outgrow one
 * AI reply: the route first, then each week's full guide in its own call,
 * all at once, each tried twice. Weeks whose guide still fails keep their outline
 * and are listed in `missing`.
 */
export async function writeRoadmap(input: RoadmapInput, ask: Ask): Promise<{ roadmap: Roadmap; missing: number[] } | null> {
  const base = roadmapPrompt(input);
  const outline = json((await ask(base, OUTLINE_SYSTEM, 32000, "low")) ?? "");
  if (!outline || !Array.isArray(outline.sessions)) return null;
  const weeks = (outline.sessions as unknown[]).filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object")).slice(0, 12).map((w, n): Record<string, unknown> & { week: number } => ({ ...w, week: n + 1 }));
  if (!weeks.length) return null;
  const route = JSON.stringify({ risks: outline.risks, weeks: weeks.map((w) => ({ week: w.week, title: w.title, risk: w.risk, outcome: w.outcome })) });
  // One week per call, all weeks at once. Low effort: the model's thinking counts against max_tokens
  // and was using it all up before the JSON was written.
  const queue = [...weeks];
  const written: Record<string, unknown>[] = [];
  await Promise.all(
    Array.from({ length: 12 }, async () => {
      for (let w = queue.shift(); w; w = queue.shift()) {
        for (let attempt = 0; attempt < 2; attempt++) {
          const got = json((await ask(base + WEEK_STEP(route, w.week), WEEK_SYSTEM, 32000, "low")) ?? "");
          const one = got?.session && typeof got.session === "object" ? (got.session as Record<string, unknown>) : null;
          if (one) {
            written.push({ ...one, week: w.week });
            break;
          }
        }
      }
    }),
  );
  const byWeek = new Map(written.map((x) => [Number(x.week), x]));
  const missing = weeks.filter((w) => !byWeek.has(w.week)).map((w) => w.week);
  const sessions = weeks.map((w) => ({ ...byWeek.get(w.week), title: w.title, risk: w.risk, outcome: byWeek.get(w.week)?.outcome || w.outcome, outcomeSource: byWeek.get(w.week)?.outcomeSource || w.outcomeSource, week: w.week, change: w.change, changeNote: w.changeNote }));
  const roadmap = parseRoadmap(JSON.stringify({ ...outline, sessions }));
  return roadmap ? { roadmap, missing } : null;
}

/** Reads the AI's JSON into a roadmap. Null when it's unusable. */
export function parseRoadmap(reply: string): Roadmap | null {
  const p = json(reply);
  if (!p) return null;
  const sessions = objs(p.sessions, 12, (x): Session | null => {
    const title = s(x.title, 120);
    if (!title) return null;
    return {
      week: Number(x.week) || 0,
      title,
      risk: s(x.risk, 120),
      change: x.change === "New" || x.change === "Changed" ? x.change : "",
      changeNote: s(x.changeNote, 300),
      outcome: s(x.outcome, 400),
      outcomeSource: s(x.outcomeSource, 120),
      prepare: list(x.prepare),
      checkFirst: list(x.checkFirst),
      advice: list(x.advice),
      start: s(x.start, 400),
      main: list(x.main, 6),
      minutes: s(x.minutes, 40),
      finish: s(x.finish, 400),
      planB: s(x.planB, 400),
      opening: s(x.opening, 300),
      choice: s(x.choice, 300),
      encourage: s(x.encourage, 300),
      avoid: list(x.avoid, 6),
      ifTheySay: objs(x.ifTheySay, 5, (o) => (s(o.they) ? { they: s(o.they, 200), reply: s(o.reply, 500) } : null)),
      controls: objs(x.controls, 8, (o) => (s(o.text) ? { text: s(o.text, 400), source: s(o.source, 120) || "Source not given: check the risk assessment" } : null)),
      watchFor: objs(x.watchFor, 6, (o) => (s(o.sign) ? { sign: s(o.sign, 300), action: s(o.action, 300) } : null)),
      progressQuestion: s(x.progressQuestion, 300),
      residentAction: s(x.residentAction, 300),
      workerAction: s(x.workerAction, 300),
      tell: s(x.tell, 300),
    };
  });
  sessions.forEach((x, n) => (x.week ||= n + 1));
  if (!sessions.length) return null;
  return {
    goals: objs(p.goals, 8, (o) => (s(o.text) ? { text: s(o.text, 300), source: s(o.source, 120) } : null)),
    nextFocus: s(p.nextFocus, 300) || sessions[0].title,
    nextFocusWhy: s(p.nextFocusWhy, 300),
    beforeYouGo: list(p.beforeYouGo),
    flags: objs(p.flags, 12, (o) => (s(o.text) ? { type: FLAGS.includes(o.type as FlagType) ? (o.type as FlagType) : "Review required", text: s(o.text, 500), source: s(o.source, 120), weeks: Array.isArray(o.weeks) ? o.weeks.map(Number).filter(Number.isFinite).slice(0, 12) : [] } : null)),
    risks: objs(p.risks, 6, (o) => (s(o.risk) ? { risk: s(o.risk, 120), score: s(o.score, 20), now: s(o.now, 300), target: s(o.target, 300), byWeek: Math.min(12, Math.max(0, Number(o.byWeek) || 0)), evidence: s(o.evidence, 300), weeks: Array.isArray(o.weeks) ? o.weeks.map(Number).filter(Number.isFinite).slice(0, 12) : [], source: s(o.source, 120) } : null)),
    safeguarding: p.safeguarding === true,
    sessions,
  };
}

/** Puts the resident's first name back for display and the PDF. Deep-maps every string. */
export function personalise<T>(v: T, firstName: string): T {
  const name = firstName.trim() || "the resident";
  const walk = (x: unknown): unknown => (typeof x === "string" ? x.split(RESIDENT).join(name) : Array.isArray(x) ? x.map(walk) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, val]) => [k, walk(val)])) : x);
  return walk(v) as T;
}

/** Plain text of a roadmap, for "Copy as text" and for feeding back in as the previous roadmap. */
export function roadmapText(r: Roadmap, head = "") {
  const out: (string | null)[] = [head, "GOALS", ...r.goals.map((g) => `- ${g.text}${g.source ? ` (${g.source})` : ""}`), "", `NEXT FOCUS: ${r.nextFocus}${r.nextFocusWhy ? `: ${r.nextFocusWhy}` : ""}`];
  if (r.risks?.length) out.push("", "RISK TARGETS", ...r.risks.map((x) => `- ${x.risk}${x.score ? ` (${x.score})` : ""}: now ${x.now || "not recorded"} → ${x.target}${x.byWeek ? ` by week ${x.byWeek}` : ""}${x.evidence ? `. Keep: ${x.evidence}` : ""}`));
  if (r.flags.length) out.push("", "TO CHECK", ...r.flags.map((f) => `- ${f.type}: ${f.text}${f.source ? ` (${f.source})` : ""}`));
  for (const x of r.sessions) {
    out.push(
      "",
      `WEEK ${x.week}: ${x.title.toUpperCase()}`,
      x.risk ? `Works on: ${x.risk}` : null,
      `Outcome: ${x.outcome}${x.outcomeSource ? ` (${x.outcomeSource})` : ""}`,
      ...x.prepare.map((p) => `Bring/prepare: ${p}`),
      ...x.checkFirst.map((p) => `Check first: ${p}`),
      ...x.advice.map((p) => `Tip: ${p}`),
      `Start: ${x.start}`,
      ...x.main.map((m, n) => `${n + 1}. ${m}`),
      `Finish: ${x.finish}`,
      `Plan B: ${x.planB}`,
      `Say: "${x.opening}" / "${x.choice}" / Encourage: "${x.encourage}"`,
      ...x.avoid.map((a) => `Avoid: ${a}`),
      ...x.ifTheySay.map((t) => `If they say "${t.they}": ${t.reply}`),
      ...x.controls.map((c) => `Control: ${c.text} (${c.source})`),
      ...x.watchFor.map((w) => `Watch for: ${w.sign}: ${w.action}`),
      `Ask: ${x.progressQuestion}`,
      `Resident action: ${x.residentAction}`,
      `Worker action: ${x.workerAction}`,
      x.tell ? `Tell: ${x.tell}` : null,
    );
  }
  return out.filter((l) => l !== null).join("\n").trim();
}

/* ---------- The route on a calendar ---------- */

export type Stop = { week: number; date: Date; title: string; risk: string; notes: { kind: "flag" | "review" | "target" | "goal"; text: string }[] };

/** "2026-12-08" → that day at midday UTC; anything else → null. */
export function parseStart(s: unknown): Date | null {
  const m = typeof s === "string" ? s.match(/^(\d{4})-(\d{2})-(\d{2})$/) : null;
  const d = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12)) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
}

/**
 * One dated stop per session (weekly or fortnightly from the first session),
 * annotated with the manager checks that fall on it, a progress review
 * halfway and at the end, and the goals at the last stop.
 */
export function routeStops(r: Roadmap, start: Date, frequency: string): Stop[] {
  const step = (frequency === "fortnightly" ? 14 : 7) * 86_400_000;
  const n = r.sessions.length;
  return r.sessions.map((s, i) => ({
    week: s.week,
    date: new Date(start.getTime() + i * step),
    title: s.title,
    risk: s.risk ?? "",
    notes: [
      ...(r.risks ?? []).filter((x) => x.byWeek === s.week || (!x.byWeek && i === n - 1)).map((x) => ({ kind: "target" as const, text: `Target: ${x.risk}${x.score ? ` (${x.score})` : ""}: ${x.target}${x.evidence ? `. Keep: ${x.evidence}` : ""}` })),
      ...r.flags.filter((f) => f.weeks.includes(s.week)).map((f) => ({ kind: "flag" as const, text: `${f.type}: ${f.text}` })),
      ...(n >= 4 && i === Math.floor(n / 2) - 1 ? [{ kind: "review" as const, text: "Halfway: review progress with the resident and your manager" }] : []),
      ...(i === n - 1 ? [{ kind: "review" as const, text: n * step >= 84 * 86_400_000 ? "3-month review: re-score the risk assessment together and sign it" : "Review the roadmap and plan what comes next" }, { kind: "goal" as const, text: r.goals[0]?.text ?? "Goals reached" }] : []),
    ],
  }));
}

export const stopDate = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/London" });
