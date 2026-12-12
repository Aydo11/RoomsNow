const DAY_MS = 24 * 60 * 60 * 1000;

type Tiered = { membership: { tier: string } };
type CompanyPlans = {
  subscription: (Tiered & { status: string; cancelAtPeriodEnd: boolean; externalSubscriptionId: string | null; currentPeriodEnd: Date | null }) | null;
  membershipGrants: (Tiered & { startsAt: Date; expiresAt: Date | null })[];
};

/** "1d" once a day or less is left, otherwise "7d". */
export function membershipEndingStage(endsAt: Date, now: Date) {
  return endsAt.getTime() - now.getTime() <= DAY_MS ? "1d" : "7d";
}

/** True if another paid plan carries on past `endsAt`, so nothing is really ending. */
export function stillCoveredAfter(company: CompanyPlans, endsAt: Date) {
  const sub = company.subscription;
  const subContinues =
    sub &&
    sub.membership.tier !== "FREE" &&
    ["ACTIVE", "TRIALING"].includes(sub.status) &&
    ((sub.externalSubscriptionId && !sub.cancelAtPeriodEnd) || (sub.currentPeriodEnd && sub.currentPeriodEnd > endsAt));
  if (subContinues) return true;
  return company.membershipGrants.some(
    (g) => g.membership.tier !== "FREE" && g.startsAt <= endsAt && (!g.expiresAt || g.expiresAt > endsAt),
  );
}

type Plan = {
  maxListings: number;
  priorityPlacement: boolean;
  analytics: boolean;
  includedBoosts: number;
  videoUploads: boolean;
  enhancedProfile: boolean;
  prioritySupport: boolean;
};

/** What a provider stops getting when this plan drops back to the free one. */
export function membershipLosses(plan: Plan, free: Plan | null) {
  const losing: string[] = [];
  const freeListings = free?.maxListings ?? 1;
  if (plan.maxListings < 0 || plan.maxListings > freeListings) {
    losing.push(`${plan.maxListings < 0 ? "Unlimited adverts" : `Up to ${plan.maxListings} adverts`} (the free plan allows ${freeListings})`);
  }
  if (plan.priorityPlacement && !free?.priorityPlacement) losing.push("Priority placement in search results");
  if (plan.includedBoosts > (free?.includedBoosts ?? 0)) losing.push(`${plan.includedBoosts} included boosts every month`);
  if (plan.analytics && !free?.analytics) losing.push("Advert analytics: views, enquiries and referrals");
  if (plan.videoUploads && !free?.videoUploads) losing.push("Video on your adverts");
  if (plan.enhancedProfile && !free?.enhancedProfile) losing.push("Your enhanced provider profile");
  if (plan.prioritySupport && !free?.prioritySupport) losing.push("Priority support");
  losing.push("The location map on your adverts");
  return losing;
}

type AdvertAge = { id: string; createdAt: Date };

/**
 * Which live adverts to hide (over the plan's limit) or hidden ones to bring
 * back (room on the plan again). The oldest adverts stay live. `max` -1 is
 * unlimited.
 */
export function planLimitChanges(live: AdvertAge[], hidden: AdvertAge[], max: number) {
  const oldestFirst = (list: AdvertAge[]) => [...list].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  if (max >= 0 && live.length > max) return { hide: oldestFirst(live).slice(max).map((l) => l.id), restore: [] };
  const room = max < 0 ? hidden.length : max - live.length;
  return { hide: [], restore: oldestFirst(hidden).slice(0, room).map((l) => l.id) };
}
