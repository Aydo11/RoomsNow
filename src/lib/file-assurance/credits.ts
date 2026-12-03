import type { RunResult } from "./run";

/**
 * File Audit pricing. Every audit costs credits per resident: the depth
 * you pick, plus the action plan if you want it. One Oversight audit a day is
 * free. Change the numbers here and the machine, quotes and checkout follow.
 */
export type Tier = "OVERSIGHT" | "MILD" | "INTENSE";

export const TIERS: Record<Tier, { label: string; perResident: number; blurb: string }> = {
  OVERSIGHT: { label: "Oversight", perResident: 1, blurb: "Rule checks on dates, logins, STAR and gaps. No AI." },
  MILD: { label: "Mild audit", perResident: 3, blurb: "Rule checks plus a short AI read of each resident's notes and risk assessments." },
  INTENSE: { label: "Intense audit", perResident: 6, blurb: "Rule checks plus Claude's full manager-style review: support given, note quality, risk by risk, Housing Benefit evidence." },
};
export const PLAN_PER_RESIDENT = 2;
export const isTier = (v: unknown): v is Tier => v === "OVERSIGHT" || v === "MILD" || v === "INTENSE";

export const PACKS = {
  SMALL: { credits: 20, amount: 2000, label: "20 credits" },
  MEDIUM: { credits: 60, amount: 5000, label: "60 credits" },
  LARGE: { credits: 200, amount: 15000, label: "200 credits" },
} as const;
export type Pack = keyof typeof PACKS;
/** Any number of credits at the single-credit price. Packs are cheaper per credit. */
export const CUSTOM = { pencePerCredit: 100, min: 5, max: 5000 } as const;
export const validCustom = (n: number) => Number.isInteger(n) && n >= CUSTOM.min && n <= CUSTOM.max;
export const isPack = (v: unknown): v is Pack => typeof v === "string" && v in PACKS;

/** Credits for an audit of `residents` residents (at least 1). */
export const quote = (tier: Tier, plan: boolean, residents: number) => Math.max(1, residents) * (TIERS[tier].perResident + (plan ? PLAN_PER_RESIDENT : 0));

/** The free audit is one Oversight without the action plan per London day. */
export const freeEligible = (tier: Tier, plan: boolean) => tier === "OVERSIGHT" && !plan;

export type Access = { tier: Tier; plan: boolean; locked: boolean; cost: number; free?: boolean };

/** Runs saved before credits existed were full audits with actions. */
export const accessOf = (r: Pick<RunResult, "access">): Access => r.access ?? { tier: "INTENSE", plan: true, locked: false, cost: 0 };

/** What unlocking (or adding the action plan to) a saved run costs. Only Oversight can be unlocked later: deeper reads need the files again. */
export function unlockQuote(a: Access, plan: boolean, residents: number) {
  const n = Math.max(1, residents);
  const hasPlan = a.plan && !a.locked; // a locked run never paid for its plan
  return (a.locked ? n * TIERS.OVERSIGHT.perResident : 0) + (plan && !hasPlan ? n * PLAN_PER_RESIDENT : 0);
}
