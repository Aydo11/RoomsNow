import { DAY, FIELD_LABELS, dayKey, field, parseDate, ukDate, type Doc, type StarEntry, type SupportLog } from "./records";
import { hasCredentials, snippet } from "./redact";

/**
 * The checks. Pure functions over one resident's records; every finding
 * carries a severity, a plain explanation, short redacted evidence and the
 * file it came from. Thresholds come from the provider's settings.
 */

/** NOTE is advice about the upload itself (e.g. a document wasn't included); it never changes the rating. */
export type Severity = "CRITICAL" | "HIGH" | "MEDIUM" | "NOTE";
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
const DISCLOSURE = /\b(low mood|feeling low|feels low|depress\w*|anxious|anxiety|panic attacks?|suicid\w*|self[- ]harm\w*|not eating|no food|hungry|going without|skipp\w* meals|abus\w*|assault\w*|domestic violence|exploit\w*|self[- ]neglect\w*|not washing|personal hygiene|struggling to (?:cope|maintain|manage)|hoard\w*|overdos\w*|relapse\w*)\b/i;
const FOLLOW_UP = /\b(referr\w*|safeguarding|gp|mental health team|crisis|food bank|foodbank|risk assessment updated|updated (the )?risk|star updated|mash)\b/i;
/** A typed note that says who wrote it: "Signed:", "Worker:", "Written by", "Support worker: Jane". */
const WORKER_NAMED = /\b(signed\s*(?:by|:)|signature\s*:|worker\s*[:\-]|written by|recorded by|note by|key ?worker\s*[:\-])/i;
const IN_PERSON = /(face|person|visit|home|office|f2f|on site|onsite)/i;
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const days = (a: Date, b: Date) => Math.floor((a.getTime() - b.getTime()) / DAY);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "28 Nov" — the short form used in findings. */
const dm = (d: Date | null | undefined) => (d ? `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}` : "—");
const hm = (d: Date) => `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
/** "28 Nov, 13:18–13:35" for a set of timestamps on one day (times left out when they're all midnight). */
function sitting(ds: Date[]) {
  const sorted = [...ds].sort((a, b) => a.getTime() - b.getTime());
  const a = sorted[0], b = sorted[sorted.length - 1];
  const timed = sorted.some((d) => d.getUTCHours() || d.getUTCMinutes());
  return `${dm(a)}${timed ? `, ${hm(a)}${hm(b) !== hm(a) ? `–${hm(b)}` : ""}` : ""}`;
}
const span = (ds: Date[]) => {
  const t = ds.map((d) => d.getTime());
  return `${dm(new Date(Math.min(...t)))} – ${dm(new Date(Math.max(...t)))}`;
};
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const list = (xs: string[], max = 4) => (xs.length > max ? `${xs.slice(0, max).join(", ")} and ${xs.length - max} more` : xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : xs[0] ?? "");

/** Word 5-grams of a text, for spotting copied notes and documents. */
function shingles(text: string) {
  const w = text.toLowerCase().replace(/[^a-z0-9£ ]+/g, " ").split(/\s+/).filter(Boolean);
  const out = new Set<string>();
  for (let i = 0; i + 5 <= w.length; i++) out.add(w.slice(i, i + 5).join(" "));
  return { set: out, words: w.length };
}
/** Share of the shorter text's 5-grams that also appear in the other: 1 = one is a word-for-word copy of the other. */
const overlap = (a: Set<string>, b: Set<string>) => {
  const [s, l] = a.size <= b.size ? [a, b] : [b, a];
  if (!s.size) return 0;
  let n = 0;
  for (const x of s) if (l.has(x)) n++;
  return n / s.size;
};

export type CopiedRecord = { kind: "note" | "document"; copy: string; of: string; same: number; file?: string; evidence?: string };
/** Notes (30+ words, different days) and same-type documents (80+ words) that repeat an earlier one word for word, or nearly. */
export function copiedRecords(logs: SupportLog[], docs: Doc[]): CopiedRecord[] {
  const out: CopiedRecord[] = [];
  const notes = logs.filter((l) => l.sessionAt).sort((a, b) => a.sessionAt!.getTime() - b.sessionAt!.getTime()).map((l) => ({ l, ...shingles(l.details) })).filter((n) => n.words >= 30);
  for (let i = 1; i < notes.length; i++) {
    for (let j = 0; j < i; j++) {
      if (dayKey(notes[j].l.sessionAt!) === dayKey(notes[i].l.sessionAt!)) continue;
      const same = overlap(notes[i].set, notes[j].set);
      if (same >= 0.85) { out.push({ kind: "note", copy: `${ukDate(notes[i].l.sessionAt)} note`, of: `${ukDate(notes[j].l.sessionAt)} note`, same, file: notes[i].l.file, evidence: notes[i].l.details }); break; }
    }
  }
  const kinds: Doc["type"][] = ["RISK_ASSESSMENT", "SUPPORT_PLAN", "NEEDS_ASSESSMENT", "OTHER"];
  for (const k of kinds) {
    const ds = docs.filter((d) => d.type === k).map((d) => ({ d, ...shingles(d.text) })).filter((x) => x.words >= 80).sort((a, b) => (a.d.date?.getTime() ?? 0) - (b.d.date?.getTime() ?? 0));
    for (let i = 1; i < ds.length; i++) {
      for (let j = 0; j < i; j++) {
        if (ds[j].d.file === ds[i].d.file) continue;
        const same = overlap(ds[i].set, ds[j].set);
        if (same >= 0.9) { out.push({ kind: "document", copy: ds[i].d.file, of: ds[j].d.file, same, file: ds[i].d.file }); break; }
      }
    }
  }
  return out;
}

/** Dates written into a document that are still to come, other than review, due or appointment dates. */
const FUTURE_OK = /(review|due|next|expir|end|until|by|target|plan(?:ned)?|deadline|appointment|booked|renew|valid|follow.?up|before)\W*(?:\w+\W+){0,3}$/i;
function futureDates(d: Doc, now: Date) {
  const re = /\b(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{1,2}(?:st|nd|rd|th)? [A-Za-z]{3,9},? \d{4})\b/g;
  const hits: string[] = [];
  for (const m of d.text.matchAll(re)) {
    const at = parseDate(m[1].replace(/(st|nd|rd|th) /, " "));
    if (!at || at.getTime() <= now.getTime() + 2 * DAY || at.getUTCFullYear() > now.getUTCFullYear() + 2) continue;
    if (FUTURE_OK.test(d.text.slice(Math.max(0, m.index! - 40), m.index))) continue;
    hits.push(`${d.text.slice(Math.max(0, m.index! - 40), m.index).replace(/\s+/g, " ").trim().split(" ").slice(-5).join(" ")} ${m[1]}`.trim());
  }
  return hits;
}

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
  const early = logs.filter((l) => l.createdAt && l.createdAt.getTime() < l.sessionAt!.getTime() && dayKey(l.createdAt) !== dayKey(l.sessionAt!));
  if (early.length) {
    const byDay = new Map<string, SupportLog[]>();
    for (const l of early) byDay.set(dayKey(l.createdAt!), [...(byDay.get(dayKey(l.createdAt!)) ?? []), l]);
    const groups = [...byDay.values()].sort((a, b) => b.length - a.length).slice(0, 3).map((g) => `the ${list(g.map((l) => dm(l.sessionAt)))} ${g.length === 1 ? "note was" : "notes were all"} created on ${dm(g[0].createdAt)}`);
    const worst = Math.max(...early.map((l) => days(l.sessionAt!, l.createdAt!)));
    add({ sev: "CRITICAL", code: "created_before_session", title: "Notes written before the session took place", detail: `${early.length} of ${logs.length} session notes were created before the session date: ${groups.join("; ")}. Up to ${worst} days early.`, evidence: snippet(early[0].details, names), file: early[0].file });
  }
  // Same day but an earlier time: written before the visit.
  const earlyToday = logs.filter((l) => l.createdAt && l.createdAt.getTime() < l.sessionAt!.getTime() && dayKey(l.createdAt) === dayKey(l.sessionAt!) && (l.sessionAt!.getUTCHours() || l.sessionAt!.getUTCMinutes()));
  if (earlyToday.length) add({ sev: "CRITICAL", code: "created_before_session", title: "Notes written before the session took place", detail: `${plural(earlyToday.length, "note")} created earlier on the same day than the session time, e.g. the ${dm(earlyToday[0].sessionAt)} session at ${hm(earlyToday[0].sessionAt!)} was written at ${hm(earlyToday[0].createdAt!)}.`, evidence: snippet(earlyToday[0].details, names), file: earlyToday[0].file });
  if (ctx.requestDate) {
    const req = ctx.requestDate;
    const backdated = logs.filter((l) => l.createdAt && l.createdAt >= req && l.sessionAt! < req);
    if (backdated.length) {
      const created = backdated.map((l) => l.createdAt!);
      const firstDay = dayKey(created.reduce((a, b) => (a < b ? a : b)));
      const sameDay = created.filter((d) => dayKey(d) === firstDay);
      const logins = [...new Set(backdated.map((l) => l.createdBy).filter(Boolean))];
      const worst = Math.max(...backdated.map((l) => days(l.createdAt!, l.sessionAt!)));
      add({ sev: "CRITICAL", code: "backdated_after_request", title: "Notes typed up after the request for earlier sessions", detail: `${backdated.length} ${backdated.length === 1 ? "note" : "notes"} covering ${span(backdated.map((l) => l.sessionAt!))} ${backdated.length === 1 ? "was" : "were"} created after the ${dm(req)} request${sameDay.length > 1 ? `, ${sameDay.length} of them on ${sitting(sameDay)}` : ` (${sitting(sameDay)})`}${logins.length ? `, under ${logins.length === 1 ? "the login" : "the logins"} ${list(logins)}` : ""}. Up to ${worst} days late. The created date is visible to whoever receives the records.`, evidence: snippet(backdated[0].details, names), file: backdated[0].file });
    }
    const starAfter = r.star.filter((s) => s.updatedAt && s.updatedAt >= req);
    if (starAfter.length) {
      const areas = [...new Set(starAfter.map((s) => s.area || "unnamed area"))];
      const total = new Set(r.star.map((s) => s.area)).size;
      add({ sev: "CRITICAL", code: "star_after_request", title: "Risk assessment scored or reviewed after the request", detail: `${areas.length} of ${total} STAR areas were scored or reviewed after the ${dm(req)} request (${sitting(starAfter.map((s) => s.updatedAt!))}): ${list(areas, 6)}. Don't present these as done at the time.`, file: starAfter[0].file });
    }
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
  // Copied notes and documents: the same text under a different date can't be relied on.
  const copies = copiedRecords(r.logs, r.docs);
  const copiedNotes = copies.filter((c) => c.kind === "note");
  if (copiedNotes.length) add({ sev: "CRITICAL", code: "copied_notes", title: "Notes copied word for word from earlier notes", detail: `${plural(copiedNotes.length, "note repeats", "notes repeat")} an earlier note: ${list(copiedNotes.map((c) => `the ${c.copy} is ${c.same >= 0.98 ? "word for word" : `${Math.round(c.same * 100)}% the same as`} the ${c.of}`), 5)}. A copied note can't show what happened in that session.`, evidence: copiedNotes[0].evidence ? snippet(copiedNotes[0].evidence, names, 100) : undefined, file: copiedNotes[0].file });
  for (const c of copies.filter((x) => x.kind === "document")) add({ sev: "CRITICAL", code: "copied_document", title: "Assessment or plan copied from an earlier one", detail: `${c.copy} is ${c.same >= 0.98 ? "word for word" : `${Math.round(c.same * 100)}% the same as`} ${c.of}. It was not redone with the resident.`, file: c.file });
  for (const d of r.docs.filter((x) => x.type !== "SESSION_NOTE")) {
    const future = futureDates(d, ctx.now);
    if (future.length) add({ sev: "HIGH", code: "future_date", title: "Dates in the future in a document", detail: `${d.file} gives ${future.length === 1 ? "a date" : "dates"} that haven't happened yet: ${list(future.map((f) => `'${f}'`), 3)}. Check whether it was filled in ahead or the date is wrong, and correct it with a dated note.`, file: d.file });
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
  if (!r.star.length && !riskDocs.length) add({ sev: "NOTE", code: "star_missing", title: "Risk assessment not in this upload", detail: "No risk assessment or STAR was uploaded for this resident, so the notes were checked on their own. Upload the risk assessment with the notes to check risks, scores and reviews against what the notes say. If there isn't one, complete one." });
  else if (moveIn && starDates.length) {
    const first = new Date(Math.min(...starDates.map((d) => d.getTime())));
    const firstByArea = new Map<string, Date>();
    for (const s of r.star) if (s.updatedAt && (!firstByArea.has(s.area) || s.updatedAt < firstByArea.get(s.area)!)) firstByArea.set(s.area, s.updatedAt);
    const lateAreas = [...firstByArea.entries()].filter(([, d]) => days(d, moveIn) > t.starWithinDays);
    if (days(first, moveIn) > t.starWithinDays) {
      add({ sev: "HIGH", code: "star_late", title: "Risk assessment done late", detail: `The first risk assessment is dated ${dm(first)}, ${days(first, moveIn)} days after moving in on ${dm(moveIn)}. Expected within ${t.starWithinDays} days.` });
    } else if (lateAreas.length && firstByArea.size > 1) {
      const onTime = [...firstByArea.entries()].filter(([, d]) => days(d, moveIn) <= t.starWithinDays).map(([a, d]) => `${a || "one area"} (${dm(d)})`);
      const latest = new Date(Math.max(...lateAreas.map(([, d]) => d.getTime())));
      add({ sev: "HIGH", code: "star_late", title: "Most of the risk assessment scored late", detail: `Only ${list(onTime)} ${onTime.length === 1 ? "was" : "were"} scored at the start. The other ${plural(lateAreas.length, "area")} were first scored up to ${dm(latest)}, ${days(latest, moveIn)} days after moving in on ${dm(moveIn)}.` });
    }
  }
  const latestByArea = new Map<string, StarEntry>();
  for (const s of r.star) {
    const cur = latestByArea.get(s.area);
    if (!cur || (s.updatedAt?.getTime() ?? 0) > (cur.updatedAt?.getTime() ?? 0)) latestByArea.set(s.area, s);
  }
  const overdue = [...latestByArea.values()].filter((s) => s.dueAt && s.dueAt < ctx.now);
  if (overdue.length) {
    const high = overdue.filter((s) => (s.level ?? 0) >= 4);
    add({ sev: "HIGH", code: "star_overdue", title: "Risk assessment reviews overdue", detail: `${overdue.length} of ${latestByArea.size} STAR areas are past their review date: ${list(overdue.map((s) => `${s.area || "unnamed area"}${s.level ? ` (level ${s.level})` : ""} due ${dm(s.dueAt)}`), 5)}.${high.length ? ` ${plural(high.length, "of these is", "of these are")} scored 4 or 5.` : ""}`, file: overdue[0].file });
  }
  const raDates = [...r.star.map((s) => s.updatedAt), ...riskDocs.map((d) => d.date)].filter(Boolean) as Date[];
  const lastRa = raDates.length ? new Date(Math.max(...raDates.map((d) => d.getTime()))) : null;
  const stillHere = logs.length && days(ctx.now, logs[logs.length - 1].sessionAt!) <= 90;
  if (lastRa && stillHere && days(ctx.now, lastRa) > 365) add({ sev: "HIGH", code: "ra_stale", title: "Risk assessment not redone in 12 months", detail: `The newest risk assessment is dated ${ukDate(lastRa)}, ${Math.floor(days(ctx.now, lastRa) / 30)} months ago. It should be redone with the resident at least every 12 months.` });
  const byArea = new Map<string, StarEntry[]>();
  for (const s of r.star) if (s.updatedAt && s.level) byArea.set(s.area, [...(byArea.get(s.area) ?? []), s]);
  const jumps: string[] = [];
  for (const [area, es] of byArea) {
    es.sort((a, b) => a.updatedAt!.getTime() - b.updatedAt!.getTime());
    for (let i = 1; i < es.length; i++) if (Math.abs(es[i].level! - es[i - 1].level!) >= 3) jumps.push(`${area || "one area"} ${es[i - 1].level} to ${es[i].level} on ${dm(es[i].updatedAt)}`);
  }
  if (jumps.length) add({ sev: "MEDIUM", code: "score_jump", title: "Big change in a risk score", detail: `${list(jumps, 4)}. Check a note or review explains why the score changed.` });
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
  if (late.length) {
    const over30 = late.filter((l) => days(l.createdAt!, l.sessionAt!) > 30).length;
    add({ sev: "HIGH", code: "late_notes", title: `Notes entered more than ${t.lateNoteDays} days late`, detail: `${late.length} of ${logs.length} notes were entered more than ${t.lateNoteDays} days after the session${over30 ? `, ${over30} of them more than 30 days late` : ""}. The latest was ${Math.max(...late.map((l) => days(l.createdAt!, l.sessionAt!)))} days after the session.`, file: late[0].file });
  }

  const byCreatedDay = new Map<string, number>();
  for (const l of logs) if (l.createdAt) byCreatedDay.set(dayKey(l.createdAt), (byCreatedDay.get(dayKey(l.createdAt)) ?? 0) + 1);
  const bulk = [...byCreatedDay.entries()].filter(([, n]) => n >= t.sameDayNotes).sort((a, b) => b[1] - a[1]);
  if (bulk.length) {
    const parts = bulk.slice(0, 3).map(([d]) => {
      const batch = logs.filter((l) => l.createdAt && dayKey(l.createdAt) === d);
      const logins = [...new Set(batch.map((l) => l.createdBy).filter(Boolean))];
      return `${batch.length} on ${sitting(batch.map((l) => l.createdAt!))} covering sessions ${span(batch.map((l) => l.sessionAt!))}${logins.length === 1 ? ` (${logins[0]})` : ""}`;
    });
    add({ sev: "HIGH", code: "bulk_same_day", title: "Notes written up in batches", detail: `Notes created in one sitting: ${parts.join("; ")}. Check they weren't written up in bulk after the event.` });
  }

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
    const modes = [...new Set(logs.map((l) => (l.mode || "").toLowerCase()).filter(Boolean))];
    if (!inPerson.length) add({ sev: "HIGH", code: "no_in_person", title: "No in-person support sessions", detail: `None of the ${logs.length} notes record an in-person support session${modes.length ? ` (recorded as ${list(modes)})` : ""}.` });
    else if (worst > t.noInPersonDays) {
      const since = logs.filter((l) => from && l.sessionAt! > from && !inPerson.includes(l));
      add({ sev: "HIGH", code: "no_in_person", title: `No in-person support for over ${t.noInPersonDays} days`, detail: `${worst} days (about ${Math.round(worst / 7)} weeks) without an in-person session after ${dm(from)}.${since.length ? ` In that time there ${since.length === 1 ? "was only 1 other contact" : `were only ${since.length} other contacts`} (${list([...new Set(since.map((l) => (l.mode || l.type || "other").toLowerCase()))])}).` : ""}` });
    }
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
  if (sharedHits.length) {
    const sharedNames = [...new Set(sharedHits.map((l) => l.createdBy))];
    const assigned = [...new Set(sharedHits.map((l) => l.assignedTo).filter((a): a is string => Boolean(a && a.trim())))];
    add({ sev: "MEDIUM", code: "shared_login", title: "Notes entered under a shared login", detail: `${sharedHits.length} of ${logs.length} notes were entered under the shared ${sharedNames.length === 1 ? "login" : "logins"} ${list(sharedNames.map((n) => `"${n}"`))}${assigned.length ? `, while ${list(assigned)} ${assigned.length === 1 ? "is" : "are"} named as the worker` : ""}. Records must show who delivered the support.`, file: sharedHits[0].file });
  }
  const allLogins = [...new Set(logs.map((l) => l.createdBy).filter(Boolean))];
  if (allLogins.length >= 3) add({ sev: "MEDIUM", code: "many_logins", title: "Several logins on one file", detail: `${allLogins.length} different logins wrote notes on this file: ${list(allLogins, 6)}. Check who the allocated worker is.` });
  const unassigned = logs.filter((l) => l.assignedTo !== null && !l.assignedTo.trim());
  if (unassigned.length) add({ sev: unassigned.length === logs.length ? "HIGH" : "MEDIUM", code: "unassigned", title: unassigned.length === logs.length ? "No worker assigned" : "'Assigned To' left blank", detail: unassigned.length === logs.length ? `'Assigned To' is blank on all ${logs.length} notes. Records must name the worker who provides the support.` : `${unassigned.length} of ${logs.length} notes have no assigned worker.`, file: unassigned[0].file });
  // Notes typed into a document: no login or "Assigned To", so check the text itself.
  // r.logs keeps the order they were typed in; logs is sorted by session date.
  const typed = r.logs.filter((l) => l.sessionAt && !l.createdAt && !l.createdBy && l.assignedTo === null);
  if (typed.length >= 2) {
    const byFile = new Map<string, SupportLog[]>();
    for (const l of typed) byFile.set(l.file, [...(byFile.get(l.file) ?? []), l]);
    for (const [file, list] of byFile) {
      const i = list.findIndex((l, k) => k > 0 && l.sessionAt! < list[k - 1].sessionAt!);
      if (i > 0) add({ sev: "MEDIUM", code: "dates_out_of_order", title: "Session dates out of order", detail: `In ${file}, the session dated ${ukDate(list[i - 1].sessionAt)} comes before ${ukDate(list[i].sessionAt)}. Check whether a date was typed wrongly or an entry was added later, and correct it with a dated manager note.`, file });
    }
    if (typed.every((l) => !WORKER_NAMED.test(l.details))) add({ sev: "MEDIUM", code: "worker_not_named", title: "Notes don't say who gave the support", detail: `None of the ${typed.length} typed notes name the worker or are signed off. Each note should show who delivered the session.`, file: typed[0].file });
  }
  const oneLiners = new Map<string, number>();
  for (const l of logs) {
    const key = l.details.toLowerCase().replace(/[^a-z ]+/g, "").replace(/\s+/g, " ").trim();
    if (key && words(key) <= 15) oneLiners.set(key, (oneLiners.get(key) ?? 0) + 1);
  }
  const repeated = [...oneLiners.entries()].filter(([, n]) => n >= t.repeatedOneLiners).sort((a, b) => b[1] - a[1])[0];
  if (repeated) {
    const example = logs.find((l) => l.details.toLowerCase().replace(/[^a-z ]+/g, "").replace(/\s+/g, " ").trim() === repeated[0]);
    add({ sev: "MEDIUM", code: "repeated_note", title: "The same one-line note repeated", detail: `${repeated[1]} notes read exactly "${snippet(example?.details ?? repeated[0], names, 100)}". Welfare checks must say what was discussed.` });
  }
  const short = logs.filter((l) => words(l.details) < t.minWords);
  if (short.length) {
    const avg = Math.round(logs.reduce((n, l) => n + words(l.details), 0) / logs.length);
    add({ sev: "MEDIUM", code: "short_notes", title: `Notes under ${t.minWords} words`, detail: `${short.length} of ${logs.length} notes are under ${t.minWords} words (average across the file: ${avg} words), e.g. ${dm(short[0].sessionAt)}.`, evidence: snippet(short[0].details, names, 100), file: short[0].file });
  }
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
  // Advice about the upload goes last, after the real findings.
  return [...out.filter((f) => f.sev !== "NOTE"), ...out.filter((f) => f.sev === "NOTE")];
}

export function rate(all: Finding[]): Rating {
  const findings = all.filter((f) => f.sev !== "NOTE");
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
