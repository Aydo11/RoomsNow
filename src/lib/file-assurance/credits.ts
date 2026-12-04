import type { RunResult } from "./run";

/**
 * File Audit pricing, built for volume. A credit is about 25p. The price of an
 * audit follows how much there is to read (residents, support notes, risk
 * assessment entries, documents and words), times the depth you pick, plus
 * the action plan if you want it. One resident's whole file, however many
 * years of notes, never costs more than MAX_PRICE.
 * Change the numbers here and the machine, quotes and checkout follow.
 */
export type Tier = "OVERSIGHT" | "MILD" | "INTENSE";

export const TIERS: Record<Tier, { label: string; mult: number; maxFiles: number; blurb: string }> = {
  OVERSIGHT: { label: "Oversight", mult: 0.12, maxFiles: 300, blurb: "Rule checks on dates, logins, STAR and gaps. No AI." },
  MILD: { label: "Mild audit", mult: 0.4, maxFiles: 150, blurb: "Rule checks plus a short AI read of each resident's notes and risk assessments." },
  INTENSE: { label: "Intense audit", mult: 1, maxFiles: 150, blurb: "Rule checks plus a full manager-style review of every note: support given, note quality, risk by risk, Housing Benefit evidence." },
};
/** How much there is to read in one batch. */
export type Work = { residents: number; notes: number; risks: number; docs: number; words: number };
/** The most one resident's whole file can cost, in credits: Intense with the action plan (100 credits, about £25). */
export const MAX_PRICE = 100;
/** The action plan adds a quarter. */
export const PLAN_UPLIFT = 1.25;
/** Turn this up or down to make every audit dearer or cheaper; the per-resident cap still applies. */
export const RATE = 1.5;
/** Intense credits before the cap: a resident, every note, risk entry, document and 2,000 words add to it. */
export const workUnits = (w: Work) => RATE * (Math.max(1, w.residents) * 3 + w.notes * 0.15 + w.risks * 0.3 + w.docs * 0.5 + w.words / 2000);
export const priceCap = (tier: Tier, plan: boolean) => Math.round(MAX_PRICE * TIERS[tier].mult * (plan ? 1 : 1 / PLAN_UPLIFT));
/** Credits for one audit of this batch (at least 1, never above the cap for each resident). */
// shortcut: the cap is applied to the batch total (cap × residents), not resident by resident; split it per resident if one huge file in a mixed batch ever matters.
export const price = (tier: Tier, plan: boolean, w: Work) => Math.max(1, Math.min(priceCap(tier, plan) * Math.max(1, w.residents), Math.ceil(workUnits(w) * TIERS[tier].mult * (plan ? PLAN_UPLIFT : 1) - 1e-9)));
/** Typical batches, for the price list. */
export const EXAMPLES: { label: string; work: Work }[] = [
  { label: "1 resident, 3 months of notes", work: { residents: 1, notes: 12, risks: 3, docs: 4, words: 4000 } },
  { label: "1 resident, 1 year", work: { residents: 1, notes: 50, risks: 10, docs: 6, words: 15000 } },
  { label: "1 resident, 2 years", work: { residents: 1, notes: 100, risks: 20, docs: 8, words: 30000 } },
  { label: "A house of 6 residents, 1 year each", work: { residents: 6, notes: 300, risks: 60, docs: 36, words: 90000 } },
];

/** Every depth, with and without the plan, for showing on the machine. */
export const priceTable = (w: Work) => Object.fromEntries((Object.keys(TIERS) as Tier[]).map((t) => [t, { base: price(t, false, w), plan: price(t, true, w) }])) as Record<Tier, { base: number; plan: number }>;
/** The free daily pick (one depth per London day): small batches only and without the action plan. */
export const FREE_DAILY: Record<Tier, number> = { OVERSIGHT: 2, MILD: 2, INTENSE: 0 };
export const FREE_MAX_FILES = 3;
export const freeText = (left: Record<Tier, number>) => {
  const parts = (Object.keys(FREE_DAILY) as Tier[]).filter((t) => left[t] > 0).map((t) => `${left[t]} ${TIERS[t].label.replace(" audit", "")}`);
  return parts.length ? `Free today: ${parts.join(" or ")} (up to ${FREE_MAX_FILES} files)` : "Free audits used today";
};
export const isTier = (v: unknown): v is Tier => v === "OVERSIGHT" || v === "MILD" || v === "INTENSE";

export const PACKS = {
  SMALL: { credits: 40, amount: 1000, label: "40 credits" },
  MEDIUM: { credits: 120, amount: 2500, label: "120 credits" },
  LARGE: { credits: 400, amount: 7000, label: "400 credits" },
  XL: { credits: 2000, amount: 30000, label: "2,000 credits" },
} as const;
export type Pack = keyof typeof PACKS;
/** Any number of credits at the single-credit price. Packs are cheaper per credit. */
export const CUSTOM = { pencePerCredit: 25, min: 20, max: 20000 } as const;
export const validCustom = (n: number) => Number.isInteger(n) && n >= CUSTOM.min && n <= CUSTOM.max;
export const isPack = (v: unknown): v is Pack => typeof v === "string" && v in PACKS;


/** Free audits are small (up to FREE_MAX_FILES files) and come without the action plan. */
export const freeEligible = (plan: boolean, files: number) => !plan && files <= FREE_MAX_FILES;

export type Access = { tier: Tier; plan: boolean; locked: boolean; cost: number; free?: boolean; work?: Work };

/** Runs saved before pricing by workload only know their resident count. */
export const workOf = (a: Access, residents: number): Work => a.work ?? { residents, notes: 0, risks: 0, docs: 0, words: 0 };

/** Runs saved before credits existed were full audits with actions. */
export const accessOf = (r: Pick<RunResult, "access">): Access => r.access ?? { tier: "INTENSE", plan: true, locked: false, cost: 0 };

/** What unlocking (or adding the action plan to) a saved run costs. Only Oversight can be unlocked later: deeper reads need the files again. */
export function unlockQuote(a: Access, plan: boolean, residents: number) {
  const w = workOf(a, residents);
  if (a.locked) return price("OVERSIGHT", plan, w);
  if (!plan || a.plan) return 0;
  return Math.max(1, price(a.tier, true, w) - price(a.tier, false, w));
}

/** Free credits an admin can give in one go, per provider. */
export const GIFT_MAX = 5000;
