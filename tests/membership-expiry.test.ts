import assert from "node:assert/strict";
import test from "node:test";
import { membershipEndingStage, membershipLosses, stillCoveredAfter } from "../src/lib/membership-expiry-rules";

const now = new Date("2026-12-01T12:00:00Z");
const day = 24 * 60 * 60 * 1000;
const at = (days: number) => new Date(now.getTime() + days * day);
const pro = { tier: "PROFESSIONAL" };

test("picks the 7-day then the 1-day stage", () => {
  assert.equal(membershipEndingStage(at(6), now), "7d");
  assert.equal(membershipEndingStage(at(0.5), now), "1d");
});

test("is not ending when Stripe will renew it", () => {
  const company = {
    subscription: { membership: pro, status: "ACTIVE", cancelAtPeriodEnd: false, externalSubscriptionId: "sub_1", currentPeriodEnd: at(3) },
    membershipGrants: [],
  };
  assert.equal(stillCoveredAfter(company, at(3)), true);
  assert.equal(stillCoveredAfter({ ...company, subscription: { ...company.subscription, cancelAtPeriodEnd: true } }, at(3)), false);
});

test("is not ending when a longer grant covers it", () => {
  const company = {
    subscription: null,
    membershipGrants: [
      { membership: pro, startsAt: at(-30), expiresAt: at(3) },
      { membership: pro, startsAt: at(-1), expiresAt: at(60) },
    ],
  };
  assert.equal(stillCoveredAfter(company, at(3)), true);
  assert.equal(stillCoveredAfter({ ...company, membershipGrants: company.membershipGrants.slice(0, 1) }, at(3)), false);
});

test("lists what the free plan doesn't have", () => {
  const free = { maxListings: 1, priorityPlacement: false, analytics: false, includedBoosts: 0, videoUploads: false, enhancedProfile: false, prioritySupport: false };
  const losing = membershipLosses({ ...free, maxListings: 10, priorityPlacement: true, includedBoosts: 3 }, free);
  assert.equal(losing[0], "Up to 10 adverts (the free plan allows 1)");
  assert.ok(losing.includes("Priority placement in search results"));
  assert.ok(losing.includes("3 included boosts every month"));
  assert.ok(!losing.includes("Advert analytics: views, enquiries and referrals"));
});
