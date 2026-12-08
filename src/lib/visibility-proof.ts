/**
 * RoomsNow's own evidence for the "get more messages" provider campaign:
 * live adverts that have been sponsored or boosted compared with adverts
 * that never have. Views and messages are lifetime counters on Listing, so
 * each advert's totals are divided by its weeks live to keep older adverts
 * from skewing the result. It is an observed comparison, not a controlled
 * test, and the email says so.
 */
export type ProofRow = {
  publishedAt: Date | null;
  views: number;
  enquiries: number;
  boostStartsAt: Date | null;
  featuredUntil: Date | null;
  sponsoredImpressions: number;
  boostedImpressions: number;
};

export type ProofGroup = { adverts: number; viewsPerWeek: number; messagesPerWeek: number };
export type VisibilityProof = { promoted: ProofGroup; standard: ProofGroup };

/** Below this many adverts in either group the averages mean too little to print. */
export const MIN_ADVERTS_PER_GROUP = 5;

const WEEK_MS = 7 * 86_400_000;

export function compareVisibility(rows: ProofRow[], now = new Date()): VisibilityProof | null {
  const totals = { promoted: { adverts: 0, views: 0, messages: 0 }, standard: { adverts: 0, views: 0, messages: 0 } };
  for (const row of rows) {
    if (!row.publishedAt) continue;
    const weeks = Math.max(1, (now.getTime() - row.publishedAt.getTime()) / WEEK_MS);
    const promoted = Boolean(row.boostStartsAt || row.featuredUntil || row.sponsoredImpressions > 0 || row.boostedImpressions > 0);
    const group = totals[promoted ? "promoted" : "standard"];
    group.adverts += 1;
    group.views += row.views / weeks;
    group.messages += row.enquiries / weeks;
  }
  if (totals.promoted.adverts < MIN_ADVERTS_PER_GROUP || totals.standard.adverts < MIN_ADVERTS_PER_GROUP) return null;
  const average = (g: typeof totals.promoted): ProofGroup => ({
    adverts: g.adverts,
    viewsPerWeek: Math.round((g.views / g.adverts) * 10) / 10,
    messagesPerWeek: Math.round((g.messages / g.adverts) * 10) / 10,
  });
  return { promoted: average(totals.promoted), standard: average(totals.standard) };
}

/** How many times more, to one decimal place, or null when it can't be said honestly. */
export function timesMore(promoted: number, standard: number): number | null {
  if (standard <= 0 || promoted <= standard) return null;
  return Math.round((promoted / standard) * 10) / 10;
}
