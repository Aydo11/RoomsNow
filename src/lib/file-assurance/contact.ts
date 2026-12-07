import type { SupportLog } from "./records";

/** How often a resident was seen, week by week, and how promptly notes were written. Counts only: no names or note text. */
export type Contact = {
  /** Up to 12 weeks, oldest first; `start` is the Monday as dd/mm. */
  weeks: { start: string; f2f: number; other: number }[];
  sessions: number;
  f2f: number;
  /** Longest stretch with no recorded contact, in days, and the date it started (dd/mm/yyyy). */
  longestGap: number;
  gapFrom: string | null;
  /** Notes whose written date is the session date, out of notes with both dates. */
  sameDay: number;
  dated: number;
  /** Median days between session and note being written. */
  medianLate: number;
  /** Quarters of the stay from the first session: Q1 = months 1–3, Q2 = months 4–6, … */
  quarters: Quarter[];
};
export type Quarter = { label: string; from: string; to: string; sessions: number; f2f: number; sameDay: number; dated: number; longestGap: number };

const DAY = 86_400_000;
const F2F = /face|f2f|in.?person|visit|home|office|meeting/i;
const dayNo = (d: Date) => Math.floor(d.getTime() / DAY);
const dm = (n: number) => { const d = new Date(n * DAY); return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`; };
const dmy = (n: number) => `${dm(n)}/${new Date(n * DAY).getUTCFullYear()}`;

export function contactRecord(logs: SupportLog[], now: Date): Contact | undefined {
  const seen = logs.filter((l) => l.sessionAt).map((l) => ({ day: dayNo(l.sessionAt!), f2f: F2F.test(`${l.mode} ${l.type}`), late: l.createdAt ? dayNo(l.createdAt) - dayNo(l.sessionAt!) : null }));
  if (!seen.length) return undefined;
  seen.sort((a, b) => a.day - b.day);
  const monday = (n: number) => n - ((new Date(n * DAY).getUTCDay() + 6) % 7);
  const last = seen[seen.length - 1].day;
  // Up to today, but an old archive stops 4 weeks after its last note.
  const end = monday(Math.min(dayNo(now), last + 28));
  const start = Math.max(monday(seen[0].day), end - 11 * 7);
  const weeks = [];
  for (let w = start; w <= end; w += 7) {
    const inWeek = seen.filter((s) => s.day >= w && s.day < w + 7);
    weeks.push({ start: dm(w), f2f: inWeek.filter((s) => s.f2f).length, other: inWeek.filter((s) => !s.f2f).length });
  }
  let longestGap = 0, gapFrom: number | null = null;
  const days = [...new Set(seen.map((s) => s.day))];
  days.push(Math.min(dayNo(now), last + 28));
  for (let i = 1; i < days.length; i++) if (days[i] - days[i - 1] > longestGap) { longestGap = days[i] - days[i - 1]; gapFrom = days[i - 1]; }
  // Quarters of the stay, from the first session to today (or 4 weeks after the last note).
  const stop = Math.min(dayNo(now), last + 28);
  const first = new Date(seen[0].day * DAY);
  const quarters: Quarter[] = [];
  for (let q = 0; q < 40; q++) {
    const a = dayNo(new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 3 * q, first.getUTCDate())));
    if (a > stop) break;
    const b = Math.min(stop, dayNo(new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 3 * (q + 1), first.getUTCDate()))) - 1);
    const inQ = seen.filter((s) => s.day >= a && s.day <= b);
    const qd = [a, ...new Set(inQ.map((s) => s.day)), b];
    let gap = 0;
    for (let i = 1; i < qd.length; i++) gap = Math.max(gap, qd[i] - qd[i - 1]);
    const ql = inQ.map((s) => s.late).filter((x): x is number => x !== null && x >= 0);
    quarters.push({ label: `Q${q + 1}`, from: dmy(a), to: dmy(b), sessions: inQ.length, f2f: inQ.filter((s) => s.f2f).length, sameDay: ql.filter((x) => x === 0).length, dated: ql.length, longestGap: gap });
  }
  const lates = seen.map((s) => s.late).filter((x): x is number => x !== null && x >= 0).sort((a, b) => a - b);
  return {
    weeks,
    sessions: seen.length,
    f2f: seen.filter((s) => s.f2f).length,
    longestGap,
    gapFrom: gapFrom === null ? null : dmy(gapFrom),
    sameDay: lates.filter((x) => x === 0).length,
    dated: lates.length,
    medianLate: lates.length ? lates[Math.floor(lates.length / 2)] : 0,
    quarters,
  };
}
