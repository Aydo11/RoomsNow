import { DAY, FIELD_LABELS, dayKey, field, parseDate, ukDate, type Doc, type StarEntry, type SupportLog } from "./records";
import { hasCredentials, snippet } from "./redact";

/**
 * The checks. Pure functions over one resident's records; every finding
 * carries a severity, a plain explanation, short redacted evidence and the
 * file it came from. Thresholds come from the provider's settings.
 */

export type Severity = "CRITICAL" | "HIGH" | "MEDIUM";
export type Rating = "MAJOR" | "HIGH" | "MEDIUM" | "OK";
export type Finding = { sev: Severity; code: string; title: string; detail: string; evidence?: string; file?: string };

export type Thresholds = {
  lateNoteDays: number;
  sameDayNotes: number;
  noInPersonDays: number;
  starWithinDays: number;
  gapDays: number;
  repeatedOneLiners: number;
  minWords: number;
  disclosureFollowUpDays: number;
  sharedLogins: string[];
};

export const DEFAULT_THRESHOLDS: Thresholds = {
  lateNoteDays: 14,
  sameDayNotes: 4,
  noInPersonDays: 14,
  starWithinDays: 42,
  gapDays: 14,
  repeatedOneLiners: 5,
  minWords: 20,
  disclosureFollowUpDays: 7,
  sharedLogins: ["admin", "office", "manager", "reception", "staff", "support"],
};

export type ResidentInput = {
  name: string;
  logs: SupportLog[];
  star: StarEntry[];
  docs: Doc[];
  /** Full names of every other resident in this run, for copied-name checks. */
  others: string[];
};
export type RunContext = { now: Date; requestDate?: Date | null; claimStart?: Date | null; claimEnd?: Date | null; fileModified: Record<string, Date | undefined> };

const AI_LINK = /(chatgpt|chat\.openai\.com|openai\.com|utm_source=chatgpt|gemini\.google|bard\.google|claude\.ai|copilot\.microsoft|perplexity\.ai)/i;
const DISCLOSURE = /\b(low mood|depress\w*|suicid\w*|self[- ]harm\w*|not eating|no food|hungry|going without|skipp\w* meals|abus\w*|assault\w*|domestic violence|exploit\w*|self[- ]neglect\w*|not washing|hoard\w*|overdos\w*)\b/i;
const FOLLOW_UP = /\b(referr\w*|safeguarding|gp|mental health team|crisis|food bank|foodbank|risk assessment updated|updated (the )?risk|star updated|mash)\b/i;
const IN_PERSON = /(face|person|visit|home|office|f2f|on site|onsite)/i;
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const days = (a: Date, b: Date) => Math.floor((a.getTime() - b.getTime()) / DAY);

export function checkResident(r: ResidentInput, ctx: RunContext, t: Thresholds = DEFAULT_THRESHOLDS): Finding[] {
  const out: Finding[] = [];
  const names = [r.name, ...r.others];
  const add = (f: Finding) => out.push(f);
  const logs = r.logs.filter((l) => l.sessionAt).sort((a, b) => a.sessionAt!.getTime() - b.sessionAt!.getTime());
  const riskDocs = r.docs.filter((d) => d.type === "RISK_ASSESSMENT");
  const moveIn =
    r.docs.map((d) => field(d.fields, FIELD_LABELS.moveIn)).map((v) => (v ? parseDateSafe(v) : null)).find(Boolean) ??
    logs[0]?.sessionAt ??
    null;

  /* ---------- Critical ---------- */
  for (const l of logs) {
    if (l.createdAt && l.sessionAt && l.createdAt.getTime() < l.sessionAt.getTime()) {
      add({ sev: "CRITICAL", code: "created_before_session", title: "Note created before its session", detail: `Session dated ${ukDate(l.sessionAt)} but the note was created ${ukDate(l.createdAt)}.`, evidence: snippet(l.details, names), file: l.file });
    }
  }
  if (ctx.requestDate) {
    const req = ctx.requestDate;
    const backdated = logs.filter((l) => l.createdAt && l.createdAt >= req && l.sessionAt! < req);
    if (backdated.length) {
      add({ sev: "CRITICAL", code: "backdated_after_request", title: "Records created after the request date for earlier sessions", detail: `${backdated.length} note(s) for sessions before ${ukDate(req)} were created on or after the request. Treat these as backdated until explained.`, evidence: snippet(backdated[0].details, names), file: backdated[0].file });
    }
    const starAfter = r.star.filter((s) => s.updatedAt && s.updatedAt >= req);
    if (starAfter.length) add({ sev: "CRITICAL", code: "star_after_request", title: "Risk assessment updated after the request date", detail: `${starAfter.length} STAR entr${starAfter.length === 1 ? "y was" : "ies were"} updated on or after ${ukDate(req)}.`, file: starAfter[0].file });
    for (const d of r.docs) {
      const mod = ctx.fileModified[d.file];
      if (mod && mod >= req) add({ sev: "CRITICAL", code: "edited_after_request", title: "Document changed after the request date", detail: `${d.file} was last modified ${ukDate(mod)}, after the request on ${ukDate(req)}. Check the version history.`, file: d.file });
    }
  }
  const texts: { text: string; file: string }[] = [...logs.map((l) => ({ text: l.details, file: l.file })), ...r.docs.map((d) => ({ text: d.text, file: d.file }))];
  for (const other of r.others.filter((n) => n.trim().split(/\s+/).length >= 2)) {
    const re = new RegExp(`\\b${other.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")}\\b`, "i");
    const hit = texts.find((x) => re.test(x.text));
    if (hit) add({ sev: "CRITICAL", code: "other_resident", title: "Another resident's name in this file", detail: "A different resident is named in this resident's records. Check for copied notes and a possible data breach.", evidence: snippet(hit.text.slice(Math.max(0, hit.text.search(re) - 60)), names), file: hit.file });
  }
  if (ctx.claimStart && ctx.claimEnd) {
    // Start from the move-in date on the licence or needs assessment, if there is one.
    const docMoveIn = r.docs.map((d) => parseDateSafe(field(d.fields, FIELD_LABELS.moveIn))).find(Boolean) ?? null;
    const start = docMoveIn && docMoveIn > ctx.claimStart ? docMoveIn : ctx.claimStart;
    const points = [start, ...logs.map((l) => l.sessionAt!).filter((d) => d >= start && d <= ctx.claimEnd!), ctx.claimEnd];
    const gaps: string[] = [];
    for (let i = 1; i < points.length; i += 1) {
      const gap = days(points[i], points[i - 1]);
      if (gap > t.gapDays) gaps.push(`${ukDate(points[i - 1])} to ${ukDate(points[i])} (${gap} days)`);
    }
    if (gaps.length) add({ sev: "CRITICAL", code: "claim_gap", title: "No records for part of the claim period", detail: `No support records from ${gaps.join("; ")}.${docMoveIn ? "" : " If the resident moved in after the claim start, check the licence date."}` });
  }
  const aiHit = texts.find((x) => AI_LINK.test(x.text));
  if (aiHit) add({ sev: "CRITICAL", code: "ai_link", title: "AI or ChatGPT link in the notes", detail: "Notes appear to have been written or pasted from an AI tool. They must reflect real contact.", evidence: snippet(aiHit.text.slice(Math.max(0, aiHit.text.search(AI_LINK) - 60)), names), file: aiHit.file });
  const cred = texts.find((x) => hasCredentials(x.text));
  if (cred) add({ sev: "CRITICAL", code: "credentials", title: "Login details found in a file: data breach", detail: "A password or login appears in the records. Remove it, change the password and log it as a data breach.", file: cred.file });

  /* ---------- High ---------- */
  const starDates = [...r.star.map((s) => s.updatedAt), ...riskDocs.map((d) => d.date)].filter(Boolean) as Date[];
  if (!r.star.length && !riskDocs.length) add({ sev: "HIGH", code: "star_missing", title: "No STAR or risk assessment", detail: "No risk assessment was found for this resident." });
  else if (moveIn && starDates.length) {
    const first = new Date(Math.min(...starDates.map((d) => d.getTime())));
    if (days(first, moveIn) > t.starWithinDays) add({ sev: "HIGH", code: "star_late", title: "Risk assessment done late", detail: `First risk assessment on ${ukDate(first)}, ${days(first, moveIn)} days after moving in (${ukDate(moveIn)}). Expected within ${t.starWithinDays} days.` });
  }
  const latestByArea = new Map<string, StarEntry>();
  for (const s of r.star) {
    const cur = latestByArea.get(s.area);
    if (!cur || (s.updatedAt?.getTime() ?? 0) > (cur.updatedAt?.getTime() ?? 0)) latestByArea.set(s.area, s);
  }
  const overdue = [...latestByArea.values()].filter((s) => s.dueAt && s.dueAt < ctx.now);
  if (overdue.length) add({ sev: "HIGH", code: "star_overdue", title: "Risk assessment review overdue", detail: `${overdue.length} area(s) past their review date, e.g. ${overdue[0].area || "an area"} due ${ukDate(overdue[0].dueAt)}.`, file: overdue[0].file });
  const blank = r.star.filter((s) => s.level === null || Number.isNaN(s.level) || s.level === 0);
  if (blank.length) add({ sev: "HIGH", code: "star_blank", title: "Risk areas scored 0 or left blank", detail: `${blank.length} STAR entr${blank.length === 1 ? "y has" : "ies have"} no score.`, file: blank[0].file });
  for (const d of [...riskDocs, ...r.docs.filter((x) => x.type === "SUPPORT_PLAN" || x.type === "NEEDS_ASSESSMENT")]) {
    const review = parseDateSafe(field(d.fields, FIELD_LABELS.review));
    const done = parseDateSafe(field(d.fields, FIELD_LABELS.completed));
    if (review && done && done < review && /review/i.test(Object.keys(d.fields).join(" ")) && review > ctx.now) {
      add({ sev: "HIGH", code: "review_early", title: "Review filled in before the review date", detail: `${d.file} records a review dated ${ukDate(review)}, which is still in the future.`, file: d.file });
    }
  }

  const late = logs.filter((l) => l.createdAt && days(l.createdAt, l.sessionAt!) > t.lateNoteDays);
  if (late.length) add({ sev: "HIGH", code: "late_notes", title: `Notes entered more than ${t.lateNoteDays} days late`, detail: `${late.length} note(s), worst ${Math.max(...late.map((l) => days(l.createdAt!, l.sessionAt!)))} days after the session.`, file: late[0].file });

  const byCreatedDay = new Map<string, number>();
  for (const l of logs) if (l.createdAt) byCreatedDay.set(dayKey(l.createdAt), (byCreatedDay.get(dayKey(l.createdAt)) ?? 0) + 1);
  const bulk = [...byCreatedDay.entries()].filter(([, n]) => n >= t.sameDayNotes);
  if (bulk.length) add({ sev: "HIGH", code: "bulk_same_day", title: `${t.sameDayNotes} or more notes created on one day`, detail: bulk.map(([d, n]) => `${n} on ${ukDate(new Date(d))}`).join(", ") + ". Check they weren't written up in bulk." });

  const inPerson = logs.filter((l) => /support/i.test(l.type || "support") && (!l.mode || IN_PERSON.test(l.mode)));
  if (logs.length) {
    const end = ctx.claimEnd && ctx.claimEnd < ctx.now ? ctx.claimEnd : ctx.now;
    const marks = [inPerson[0]?.sessionAt ?? logs[0].sessionAt!, ...inPerson.map((l) => l.sessionAt!), end];
    let worst = 0;
    let from: Date | null = null;
    for (let i = 1; i < marks.length; i += 1) {
      const g = days(marks[i], marks[i - 1]);
      if (g > worst) [worst, from] = [g, marks[i - 1]];
    }
    if (!inPerson.length) add({ sev: "HIGH", code: "no_in_person", title: "No in-person support sessions", detail: "None of the notes record an in-person 'Support' session." });
    else if (worst > t.noInPersonDays) add({ sev: "HIGH", code: "no_in_person", title: `No in-person support for over ${t.noInPersonDays} days`, detail: `${worst} days without an in-person session from ${ukDate(from)}.` });
  }

  for (const l of logs) {
    const m = l.details.match(DISCLOSURE);
    if (!m) continue;
    const until = l.sessionAt!.getTime() + t.disclosureFollowUpDays * DAY;
    const followed =
      FOLLOW_UP.test(l.details) ||
      logs.some((x) => x !== l && x.sessionAt!.getTime() >= l.sessionAt!.getTime() && x.sessionAt!.getTime() <= until && FOLLOW_UP.test(x.details)) ||
      r.star.some((s) => s.updatedAt && s.updatedAt.getTime() >= l.sessionAt!.getTime() && s.updatedAt.getTime() <= until);
    if (!followed) {
      add({ sev: "HIGH", code: "disclosure_no_action", title: "Disclosure with no risk update or referral", detail: `"${m[0]}" recorded on ${ukDate(l.sessionAt)} with no risk update or referral within ${t.disclosureFollowUpDays} days.`, evidence: snippet(l.details, names), file: l.file });
      break;
    }
  }

  for (const d of r.docs.filter((x) => x.type === "EXIT_FORM")) {
    if (!field(d.fields, FIELD_LABELS.leaving)) add({ sev: "HIGH", code: "exit_no_date", title: "Exit form has no leaving date", detail: "The exit form doesn't record when the resident left.", file: d.file });
    if (!/housing benefit[\s\S]{0,80}(cancel|stop|end|clos|notif)|(cancel|stop|end|notif)[\s\S]{0,80}housing benefit/i.test(d.text)) {
      add({ sev: "HIGH", code: "exit_no_hb", title: "Housing Benefit cancellation not recorded", detail: "The exit form doesn't show that Housing Benefit was told the resident left.", file: d.file });
    }
  }

  /* ---------- Medium ---------- */
  const shared = new Set(t.sharedLogins.map((s) => s.toLowerCase().trim()).filter(Boolean));
  const sharedHits = logs.filter((l) => shared.has(l.createdBy.toLowerCase().trim()));
  if (sharedHits.length) add({ sev: "MEDIUM", code: "shared_login", title: "Shared login used", detail: `${sharedHits.length} note(s) created by "${sharedHits[0].createdBy}". Every worker must use their own login.`, file: sharedHits[0].file });
  const unassigned = logs.filter((l) => l.assignedTo !== null && !l.assignedTo.trim());
  if (unassigned.length) add({ sev: "MEDIUM", code: "unassigned", title: "'Assigned To' left blank", detail: `${unassigned.length} note(s) have no assigned worker.`, file: unassigned[0].file });
  const oneLiners = new Map<string, number>();
  for (const l of logs) {
    const key = l.details.toLowerCase().replace(/[^a-z ]+/g, "").replace(/\s+/g, " ").trim();
    if (key && words(key) <= 15) oneLiners.set(key, (oneLiners.get(key) ?? 0) + 1);
  }
  const repeated = [...oneLiners.entries()].find(([, n]) => n >= t.repeatedOneLiners);
  if (repeated) add({ sev: "MEDIUM", code: "repeated_note", title: "The same one-line note repeated", detail: `The same note appears ${repeated[1]} times. Notes should describe what actually happened.`, evidence: snippet(repeated[0], names, 100) });
  const short = logs.filter((l) => words(l.details) < t.minWords);
  if (short.length) add({ sev: "MEDIUM", code: "short_notes", title: `Notes under ${t.minWords} words`, detail: `${short.length} of ${logs.length} notes are very short.`, evidence: snippet(short[0].details, names, 100), file: short[0].file });
  for (const d of r.docs.filter((x) => ["SUPPORT_PLAN", "RISK_ASSESSMENT", "NEEDS_ASSESSMENT", "LICENCE"].includes(x.type))) {
    const sig = Object.entries(d.fields).filter(([k]) => /sign/.test(k));
    if (!sig.length ? !/signed|signature/i.test(d.text) : sig.every(([, v]) => !v.trim())) {
      add({ sev: "MEDIUM", code: "unsigned", title: "Missing signature", detail: `${d.file} has no completed signature.`, file: d.file });
    }
  }
  for (const d of r.docs.filter((x) => x.type === "LICENCE")) {
    const starts = Object.entries(d.fields).filter(([k]) => /start|commenc|from/.test(k)).map(([, v]) => parseDateSafe(v)).filter(Boolean) as Date[];
    if (new Set(starts.map(dayKey)).size > 1) add({ sev: "MEDIUM", code: "licence_dates", title: "Licence dates don't match", detail: `${d.file} gives different start dates: ${[...new Set(starts.map((s) => ukDate(s)))].join(", ")}.`, file: d.file });
  }
  const profile = r.docs.filter((x) => x.type === "NEEDS_ASSESSMENT" || x.type === "LICENCE");
  if (profile.length && !profile.some((d) => /(\+44|\b0)7\d{3}\s?\d{6}\b|\b0\d{3,4}\s?\d{6,7}\b/.test(d.text))) {
    add({ sev: "MEDIUM", code: "no_phone", title: "Missing phone number", detail: "No phone number is recorded on the needs assessment or licence." });
  }
  for (const d of r.docs) {
    const need = field(d.fields, FIELD_LABELS.primaryNeed);
    if (need !== null && !need.trim()) add({ sev: "MEDIUM", code: "no_primary_need", title: "Primary support need left blank", detail: `${d.file} leaves the primary support need empty.`, file: d.file });
  }
  return out;
}

export function rate(findings: Finding[]): Rating {
  if (findings.some((f) => f.sev === "CRITICAL")) return "MAJOR";
  if (findings.some((f) => f.sev === "HIGH")) return "HIGH";
  return findings.length ? "MEDIUM" : "OK";
}

export const RATING_ORDER: Record<Rating, number> = { MAJOR: 0, HIGH: 1, MEDIUM: 2, OK: 3 };

function parseDateSafe(v: string | null | undefined) {
  if (!v) return null;
  const m = v.match(/(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}[ -][A-Za-z]{3,9}[ -,]+\d{2,4})/);
  return m ? parseDate(m[1]) : null;
}
