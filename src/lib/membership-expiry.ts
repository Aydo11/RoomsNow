import "server-only";
import { db } from "./db";
import { notifyCompany, sendEmail } from "./notify";
import { shortDate } from "./format";
import { renderMembershipExpiryEmail, renderMembershipExpiryText } from "./email-template";
import { membershipEndingStage, membershipLosses, planLimitChanges, stillCoveredAfter } from "./membership-expiry-rules";
import { planLimits } from "./billing";
import { syncListingAvailability } from "./listing-availability";

const DAY_MS = 24 * 60 * 60 * 1000;

const companySelect = {
  id: true,
  membershipReminderKey: true,
  subscription: { select: { status: true, cancelAtPeriodEnd: true, externalSubscriptionId: true, currentPeriodEnd: true, membership: { select: { tier: true } } } },
  membershipGrants: { where: { revokedAt: null }, select: { startsAt: true, expiresAt: true, membership: { select: { tier: true } } } },
  staff: { select: { user: { select: { email: true, firstName: true } } } },
} as const;

/**
 * Hourly: emails a provider 7 days and 1 day before a paid plan really ends,
 * meaning an admin grant (founding offer etc.) running out, or a subscription
 * that won't renew. Auto-renewing Stripe plans are never reminded.
 */
export async function runMembershipExpiryReminders(now = new Date()) {
  const horizon = new Date(now.getTime() + 7 * DAY_MS);
  const [grants, subscriptions, free] = await Promise.all([
    db.membershipGrant.findMany({
      where: { revokedAt: null, expiresAt: { gt: now, lte: horizon }, membership: { tier: { not: "FREE" } } },
      select: { expiresAt: true, membership: true, company: { select: companySelect } },
    }),
    db.subscription.findMany({
      where: {
        status: { in: ["ACTIVE", "TRIALING"] },
        currentPeriodEnd: { gt: now, lte: horizon },
        OR: [{ cancelAtPeriodEnd: true }, { externalSubscriptionId: null }],
        membership: { tier: { not: "FREE" } },
      },
      select: { currentPeriodEnd: true, membership: true, company: { select: companySelect } },
    }),
    db.membership.findUnique({ where: { tier: "FREE" } }),
  ]);

  const candidates = [
    ...grants.map((g) => ({ endsAt: g.expiresAt!, membership: g.membership, company: g.company })),
    ...subscriptions.map((s) => ({ endsAt: s.currentPeriodEnd!, membership: s.membership, company: s.company })),
  ];

  let reminded = 0;
  const done = new Set<string>();
  for (const { endsAt, membership, company } of candidates) {
    if (done.has(company.id) || stillCoveredAfter(company, endsAt)) continue;
    const stage = membershipEndingStage(endsAt, now);
    const key = `${endsAt.toISOString()}:${stage}`;
    if (company.membershipReminderKey === key) continue;
    done.add(company.id);

    const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
    const endsIn = stage === "1d" ? "tomorrow" : `in ${Math.round((endsAt.getTime() - now.getTime()) / DAY_MS)} days`;
    const base = {
      planName: membership.name,
      endsOn: shortDate(endsAt),
      endsIn,
      losing: membershipLosses(membership, free),
      renewUrl: `${appUrl}/provider/membership`,
      advertsUrl: `${appUrl}/provider/adverts`,
    };
    // Mark first so a failing mail server can't cause a resend every hour.
    await db.company.update({ where: { id: company.id }, data: { membershipReminderKey: key }, select: { id: true } });
    await notifyCompany(company.id, {
      type: "MEMBERSHIP",
      title: `Your ${membership.name} membership ends ${endsIn}`,
      body: `It ends on ${base.endsOn}. Renew to keep your adverts working for you.`,
      href: "/provider/membership",
    });
    for (const { user } of company.staff) {
      const params = { ...base, firstName: user.firstName ?? undefined };
      await sendEmail({
        to: user.email,
        subject: `Your ${membership.name} membership ends ${endsIn}`,
        html: renderMembershipExpiryEmail(params),
        text: renderMembershipExpiryText(params),
      }).catch((error) => console.error("[membership-expiry] email failed", error));
    }
    reminded++;
  }
  return { reminded };
}

/**
 * Keeps a provider's live adverts within their plan. When a paid plan ends,
 * adverts over the new limit are paused with pausedReason "PLAN_LIMIT"
 * (nothing is deleted) and the provider is told how to renew. When the plan
 * comes back, those adverts go live again. Runs hourly and on plan changes.
 */
export async function syncPlanLimitLock(companyId: string) {
  const limits = await planLimits(companyId);
  const [live, hidden] = await Promise.all([
    db.listing.findMany({ where: { companyId, status: "ACTIVE" }, select: { id: true, createdAt: true } }),
    db.listing.findMany({ where: { companyId, status: "PAUSED", pausedReason: "PLAN_LIMIT" }, select: { id: true, createdAt: true } }),
  ]);
  const { hide, restore } = planLimitChanges(live, hidden, limits.membership.maxListings);
  const n = (count: number) => `${count} advert${count === 1 ? "" : "s"}`;

  if (hide.length) {
    await db.listing.updateMany({ where: { id: { in: hide }, status: "ACTIVE" }, data: { status: "PAUSED", pausedReason: "PLAN_LIMIT" } });
    await notifyCompany(companyId, {
      type: "MEMBERSHIP",
      title: `Your membership has ended: ${n(hide.length)} hidden`,
      body: `The ${limits.membership.name} plan allows ${limits.membership.maxListings} live advert${limits.membership.maxListings === 1 ? "" : "s"}, so ${n(hide.length)} are hidden from search. Nothing has been deleted. Renew your membership and they go live again straight away.`,
      href: "/provider/membership",
      email: true,
    });
  }
  if (restore.length) {
    await db.listing.updateMany({
      where: { id: { in: restore }, status: "PAUSED", pausedReason: "PLAN_LIMIT" },
      data: { status: "ACTIVE", pausedReason: null, availabilityConfirmedAt: new Date(), staleNudgeSentAt: null },
    });
    // Pauses any that have no lettable room left, with that reason instead.
    for (const id of restore) await syncListingAvailability(id);
    await notifyCompany(companyId, {
      type: "MEMBERSHIP",
      title: `${n(restore.length)} live again`,
      body: `Thanks for renewing. ${n(restore.length)} that were hidden when your membership ended ${restore.length === 1 ? "is" : "are"} back in search.`,
      href: "/provider/adverts",
    });
  }
  return { hidden: hide.length, restored: restore.length };
}

/** Hourly: checks every provider that could be over its limit or has hidden adverts. */
export async function runPlanLimitLocks() {
  const free = await db.membership.findUnique({ where: { tier: "FREE" }, select: { maxListings: true } });
  const [overFree, withHidden] = await Promise.all([
    db.listing.groupBy({
      by: ["companyId"],
      where: { status: "ACTIVE" },
      _count: { _all: true },
      having: { companyId: { _count: { gt: free?.maxListings ?? 0 } } },
    }),
    db.listing.findMany({ where: { status: "PAUSED", pausedReason: "PLAN_LIMIT" }, distinct: ["companyId"], select: { companyId: true } }),
  ]);
  const companyIds = new Set([...overFree.map((r) => r.companyId), ...withHidden.map((r) => r.companyId)]);
  for (const companyId of companyIds) {
    await syncPlanLimitLock(companyId).catch((error) => console.error("[plan-limit-lock] failed", companyId, error));
  }
}

let scheduled = false;

/** Called once from instrumentation.ts; then hourly. */
export function scheduleMembershipExpiryReminders() {
  if (scheduled) return;
  scheduled = true;
  const run = () => {
    runMembershipExpiryReminders().catch((error) => console.error("[membership-expiry] failed", error));
    runPlanLimitLocks().catch((error) => console.error("[plan-limit-lock] failed", error));
  };
  setTimeout(run, 510_000);
  setInterval(run, 60 * 60 * 1000);
}
