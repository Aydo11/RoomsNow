import * as Sentry from "@sentry/nextjs";
import { privateErrorOptions } from "./lib/sentry-options";

export async function register() {
  Sentry.init({
    ...privateErrorOptions,
    dsn: process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN,
    enabled: Boolean(process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN),
  });

  // Only the Node.js server runtime should run these timers — this function
  // also fires in the Edge runtime, which has no setInterval-based
  // background work and no database access.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { scheduleSavedSearchDigest } = await import("./lib/saved-search-alerts");
    scheduleSavedSearchDigest();
    const { scheduleListingFreshnessCheck } = await import("./lib/listing-availability");
    scheduleListingFreshnessCheck();
    const { scheduleInsuranceExpiryCheck } = await import("./lib/verification-expiry");
    scheduleInsuranceExpiryCheck();
    const { scheduleMembershipExpiryReminders } = await import("./lib/membership-expiry");
    scheduleMembershipExpiryReminders();
    const [{ scheduleFileAssuranceRetention }, { db }] = await Promise.all([import("./lib/file-assurance/store"), import("./lib/db")]);
    scheduleFileAssuranceRetention(db);
    const { scheduleFileAssuranceWeekly } = await import("./lib/file-assurance/weekly");
    scheduleFileAssuranceWeekly();
    const { scheduleResponseTimeRefresh } = await import("./lib/response-time");
    scheduleResponseTimeRefresh();
    const { scheduleRequestChasers } = await import("./lib/request-chasers");
    scheduleRequestChasers();
    const { scheduleProviderActivationNudges } = await import("./lib/provider-activation");
    scheduleProviderActivationNudges();
    const { scheduleWeeklySummary } = await import("./lib/weekly-summary");
    scheduleWeeklySummary();
    const { schedulePlacementCheckIns } = await import("./lib/placement-checkins");
    schedulePlacementCheckIns();
    const { scheduleStripeCatalogueSync } = await import("./lib/stripe-catalogue-sync");
    scheduleStripeCatalogueSync();
  }
}

export const onRequestError = Sentry.captureRequestError;
