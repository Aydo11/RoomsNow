import type { RunResult } from "./run";

/**
 * File Audit pricing, built for volume. A credit is about 25p and audits are
 * charged per resident: the depth you pick, plus the action plan if you want
 * it. Some small audits are free every day. Change the numbers here and the
 * machine, quotes and checkout follow.
 */
export type Tier = "OVERSIGHT" | "MILD" | "INTENSE";

export const TIERS: Record<Tier, { label: string; perResident: number; maxFiles: number; blurb: string }> = {
  OVERSIGHT: { label: "Oversight", perResident: 1, maxFiles: 150, blurb: "Rule checks on dates, logins, STAR and gaps. No AI." },
  MILD: { label: "Mild audit", perResident: 2, maxFiles: 80, blurb: "Rule checks plus a short AI read of each resident's notes and risk assessments." },
  INTENSE: { label: "Intense audit", perResident: 6, maxFiles: 40, blurb: "Rule checks plus Claude's full manager-style review: support given, note quality, risk by risk, Housing Benefit evidence." },
};
export const PLAN_PER_RESIDENT = 1;
/** The free daily pick (one depth per London day): small batches only and without the action plan. */
export const FREE_DAILY: Record<Tier, number> = { OVERSIGHT: 2, MILD: 2, INTENSE: 1 };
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
} as const;
export type Pack = keyof typeof PACKS;
/** Any number of credits at the single-credit price. Packs are cheaper per credit. */
export const CUSTOM = { pencePerCredit: 25, min: 20, max: 20000 } as const;
export const validCustom = (n: number) => Number.isInteger(n) && n >= CUSTOM.min && n <= CUSTOM.max;
export const isPack = (v: unknown): v is Pack => typeof v === "string" && v in PACKS;

/** Credits for an audit of `residents` residents (at least 1). */
export const quote = (tier: Tier, plan: boolean, residents: number) => Math.max(1, residents) * (TIERS[tier].perResident + (plan ? PLAN_PER_RESIDENT : 0));

/** Free audits are small (up to FREE_MAX_FILES files) and come without the action plan. */
export const freeEligible = (plan: boolean, files: number) => !plan && files <= FREE_MAX_FILES;

export type Access = { tier: Tier; plan: boolean; locked: boolean; cost: number; free?: boolean };

/** Runs saved before credits existed were full audits with actions. */
export const accessOf = (r: Pick<RunResult, "access">): Access => r.access ?? { tier: "INTENSE", plan: true, locked: false, cost: 0 };

/** What unlocking (or adding the action plan to) a saved run costs. Only Oversight can be unlocked later: deeper reads need the files again. */
export function unlockQuote(a: Access, plan: boolean, residents: number) {
  const n = Math.max(1, residents);
  const hasPlan = a.plan && !a.locked; // a locked run never paid for its plan
  return (a.locked ? n * TIERS.OVERSIGHT.perResident : 0) + (plan && !hasPlan ? n * PLAN_PER_RESIDENT : 0);
}

/** Free credits an admin can give in one go, per provider. */
export const GIFT_MAX = 5000;
