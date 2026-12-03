import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { activateSponsorship, applyReferrerSubscriptionChange, applySubscriptionChange, applyWhatsappAddon, billing, grantBoostPack, stripe } from "@/lib/billing";
import { db } from "@/lib/db";
import { notify, notifyCompany } from "@/lib/notify";
import { sendWhatsappSetupInstructions } from "@/lib/whatsapp-setup-email";
import type { MembershipTier, SubscriptionStatus } from "@prisma/client";
import { isSponsorPackage, SPONSOR_PACKAGES, type SponsorPackage } from "@/lib/sponsor-packages";
import { BOOST_PACKAGES, isBoostPack } from "@/lib/boost-packages";
import { audit } from "@/lib/audit";
import { activateSpotlight, orgSnapshot } from "@/lib/spotlight-server";
import { cleanSpotlightText, isSpotlightPackage, SPOTLIGHT_PACKAGES } from "@/lib/spotlight";
import { activateServiceBoost, activateServiceSponsorship, applyServicePlan, grantServiceBoostPack } from "@/lib/service-billing";
import { isPaidServicePlanTier, isServiceBoostKey, SERVICE_BOOSTS } from "@/lib/service-marketplace";
import { recordProPurchase } from "@/lib/pro-billing";
import { isPack, PACKS, validCustom } from "@/lib/file-assurance/credits";
import { grantCredits } from "@/lib/file-assurance/credits-checkout";
import { ENTERPRISE_ITEMS, MONTHLY_BOOST_CREDITS, MONTHLY_SPONSOR_DAYS } from "@/lib/pro-services";

export const runtime = "nodejs";

export async function POST(request: Request) {
  // The current account's secret, plus the previous account's (the UK one) so
  // renewals and cancellations of older subscriptions keep syncing after a move.
  const secrets = [process.env.STRIPE_WEBHOOK_SECRET, process.env.STRIPE_WEBHOOK_SECRET_PREVIOUS].filter((s): s is string => Boolean(s));
  const signature = request.headers.get("stripe-signature");
  if (!secrets.length || !signature) return NextResponse.json({ error: "Stripe webhook is not configured." }, { status: 503 });

  const body = await request.text();
  let event: Stripe.Event | null = null;
  for (const secret of secrets) {
    try {
      event = stripe().webhooks.constructEvent(body, signature, secret);
      break;
    } catch {
      // try the next secret
    }
  }
  if (!event) {
    console.error("Invalid Stripe webhook: signature matched no configured secret.");
    return NextResponse.json({ error: "Invalid signature." }, { status: 400 });
  }

  try {
    if (event.type === "checkout.session.completed") await checkoutCompleted(event.data.object);
    else if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
      await subscriptionChanged(event.data.object);
    } else if (event.type === "invoice.payment_failed") {
      const customerId = stringId(event.data.object.customer);
      // A failed Pro Services payment must not mark the membership past due.
      if (customerId && !(await proInvoiceMeta(event.data.object))) {
        await db.subscription.updateMany({ where: { externalCustomerId: customerId }, data: { status: "PAST_DUE" } });
        await db.referrerSubscription.updateMany({ where: { externalCustomerId: customerId }, data: { status: "PAST_DUE" } });
        await db.serviceSubscription.updateMany({ where: { externalCustomerId: customerId }, data: { status: "PAST_DUE" } });
      }
    } else if (event.type === "invoice.paid") {
      await invoicePaid(event.data.object);
    }
  } catch (error) {
    console.error(`Stripe webhook ${event.id} failed:`, error);
    return NextResponse.json({ error: "Webhook processing failed." }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}

async function checkoutCompleted(session: Stripe.Checkout.Session) {
  const kind = session.metadata?.kind;
  if (session.payment_status === "unpaid") return;

  if (kind === "pro_service") {
    await recordProPurchase(session);
    return;
  }

  if (kind === "fa_credits") {
    const companyId = session.metadata?.companyId ?? session.client_reference_id;
    const pack = session.metadata?.pack;
    const custom = Number(session.metadata?.credits);
    const credits = isPack(pack) ? PACKS[pack].credits : validCustom(custom) ? custom : 0;
    if (companyId && credits && (await grantCredits(companyId, credits, `purchase:${isPack(pack) ? pack.toLowerCase() : "custom"}`, `checkout:${session.id}`))) {
      await audit({ action: "billing.fa_credits_bought", targetType: "Company", targetId: companyId, metadata: { pack, credits, checkoutSessionId: session.id } });
    }
    return;
  }

  if (kind === "service_plan") {
    const businessId = session.metadata?.businessId ?? session.client_reference_id;
    const tier = session.metadata?.tier;
    const subscriptionId = stringId(session.subscription);
    if (!businessId || !isPaidServicePlanTier(tier) || !subscriptionId) return;
    const remote = await stripe().subscriptions.retrieve(subscriptionId);
    const existing = await db.serviceSubscription.findUnique({ where: { businessId }, select: { externalSubscriptionId: true } });
    await applyServicePlan({
      businessId,
      tier,
      provider: "stripe",
      status: stripeStatus(remote.status),
      trialEndsAt: remote.trial_end ? new Date(remote.trial_end * 1000) : null,
      periodEnd: periodEnd(remote) ?? null,
      cancelAtPeriodEnd: remote.cancel_at_period_end,
      externalCustomerId: stringId(session.customer) ?? undefined,
      externalSubscriptionId: remote.id,
    });
    if (existing?.externalSubscriptionId && existing.externalSubscriptionId !== remote.id) {
      await stripe().subscriptions.cancel(existing.externalSubscriptionId).catch((error) => console.error("Old service plan cancellation failed:", error));
    }
    const owner = await db.serviceBusiness.findUnique({ where: { id: businessId }, select: { ownerId: true } });
    if (owner) await notify({ userId: owner.ownerId, type: "MEMBERSHIP", title: "Marketplace plan active", body: `Your ${tier === "PRO" ? "Pro" : "Standard"} plan is now active.`, href: "/service-provider/plan" });
    await audit({ action: "service_billing.plan_activated", targetType: "ServiceBusiness", targetId: businessId, metadata: { tier, subscriptionId: remote.id } });
    return;
  }

  if (kind === "service_boost") {
    const businessId = session.metadata?.businessId;
    const advertId = session.metadata?.advertId;
    const pack = session.metadata?.pack;
    if (!businessId || !advertId || !isServiceBoostKey(pack)) return;
    await activateServiceBoost({
      businessId,
      advertId,
      days: SERVICE_BOOSTS[pack].days,
      amount: session.amount_total ?? SERVICE_BOOSTS[pack].amount,
      source: "PURCHASE",
      externalPaymentId: `checkout:${session.id}`,
    });
    return;
  }

  if (kind === "service_boost_pack") {
    const businessId = session.metadata?.businessId;
    const pack = session.metadata?.pack;
    if (!businessId || !isBoostPack(pack)) return;
    await grantServiceBoostPack({ businessId, pack, amount: session.amount_total ?? BOOST_PACKAGES[pack].amount, externalPaymentId: `checkout:${session.id}` });
    return;
  }

  if (kind === "service_sponsorship") {
    const businessId = session.metadata?.businessId;
    const advertId = session.metadata?.advertId;
    const pack = session.metadata?.pack;
    if (!businessId || !advertId || !isSponsorPackage(pack)) return;
    await activateServiceSponsorship({ businessId, advertId, pack, amount: session.amount_total ?? SPONSOR_PACKAGES[pack].amount, externalPaymentId: `checkout:${session.id}` });
    return;
  }

  if (kind === "homepage_spotlight") {
    const meta = session.metadata ?? {};
    const pkg = meta.pkg;
    const org = await orgSnapshot(meta.orgType ?? "", meta.orgId ?? "");
    const text = cleanSpotlightText({ headline: meta.headline, body: meta.body });
    if (!org || !isSpotlightPackage(pkg) || !text.ok) {
      console.error("[billing] paid spotlight could not be activated", { sessionId: session.id });
      return;
    }
    await activateSpotlight({ org, text: text.value, days: SPOTLIGHT_PACKAGES[pkg].days, amount: session.amount_total ?? SPOTLIGHT_PACKAGES[pkg].amount, externalPaymentId: `checkout:${session.id}`, actorId: meta.userId ?? null });
    return;
  }

  if (kind === "referrer_membership") {
    const userId = session.metadata?.userId ?? session.client_reference_id;
    const tier = session.metadata?.tier as MembershipTier | undefined;
    const subscriptionId = stringId(session.subscription);
    if (!userId || tier !== "REFERRER_PRO" || !subscriptionId) return;
    const remote = await stripe().subscriptions.retrieve(subscriptionId);
    await applyReferrerSubscriptionChange({
      userId,
      tier,
      provider: "stripe",
      status: stripeStatus(remote.status),
      externalCustomerId: stringId(session.customer) ?? undefined,
      externalSubscriptionId: remote.id,
      periodStart: periodStart(remote),
      periodEnd: periodEnd(remote),
      cancelAtPeriodEnd: remote.cancel_at_period_end,
    });
    await notify({
      userId,
      type: "MEMBERSHIP",
      title: "Referrer plan upgraded",
      body: `Your ${tier.replace("REFERRER_", "").toLowerCase()} plan is now active.`,
      href: "/referrals/membership",
    });
    await audit({ action: "billing.referrer_membership_activated", targetType: "User", targetId: userId, metadata: { tier, subscriptionId: remote.id } });
    return;
  }

  const companyId = session.metadata?.companyId ?? session.client_reference_id;
  if (!companyId) return;

  if (kind === "whatsapp_addon") {
    const subscriptionId = stringId(session.subscription);
    if (!subscriptionId) return;
    const remote = await stripe().subscriptions.retrieve(subscriptionId);
    await applyWhatsappAddon({
      companyId,
      status: stripeStatus(remote.status),
      subscriptionId: remote.id,
      periodEnd: periodEnd(remote),
      cancelAtPeriodEnd: remote.cancel_at_period_end,
    });
    await sendWhatsappSetupInstructions(companyId, "Thanks, your WhatsApp enquiries add-on is active.");
    await audit({ action: "billing.whatsapp_addon_activated", targetType: "Company", targetId: companyId, metadata: { subscriptionId: remote.id } });
    return;
  }

  if (kind === "membership") {
    const tier = session.metadata?.tier as MembershipTier | undefined;
    const subscriptionId = stringId(session.subscription);
    if (!tier || !["PROFESSIONAL", "BUSINESS"].includes(tier) || !subscriptionId) return;
    const remote = await stripe().subscriptions.retrieve(subscriptionId);
    const existing = await db.subscription.findUnique({ where: { companyId }, select: { externalSubscriptionId: true } });
    await applySubscriptionChange({
      companyId,
      tier,
      provider: "stripe",
      status: stripeStatus(remote.status),
      externalCustomerId: stringId(session.customer) ?? undefined,
      externalSubscriptionId: remote.id,
      periodStart: periodStart(remote),
      periodEnd: periodEnd(remote),
      cancelAtPeriodEnd: remote.cancel_at_period_end,
    });
    if (existing?.externalSubscriptionId && existing.externalSubscriptionId !== remote.id) {
      await stripe().subscriptions.cancel(existing.externalSubscriptionId).catch((error) => console.error("Old subscription cancellation failed:", error));
    }
    // Business includes WhatsApp, so stop charging for the separate add-on.
    if (tier === "BUSINESS") {
      const company = await db.company.findUnique({ where: { id: companyId }, select: { whatsappAddonStatus: true } });
      if (company?.whatsappAddonStatus && company.whatsappAddonStatus !== "CANCELLED") {
        await billing.cancelWhatsappAddon(companyId, false).catch((error) => console.error("WhatsApp add-on cancellation failed:", error));
      }
    }
    await notifyCompany(companyId, { type: "MEMBERSHIP", title: "Membership upgraded", body: `Your ${tier.toLowerCase()} plan is now active.`, href: "/provider/membership" });
    await audit({ action: "billing.membership_activated", targetType: "Company", targetId: companyId, metadata: { tier, subscriptionId: remote.id } });
  }

  if (kind === "sponsorship") {
    const listingId = session.metadata?.listingId;
    const pkg = session.metadata?.package as SponsorPackage | undefined;
    if (!listingId || !pkg || !(["WEEK", "MONTH", "QUARTER"] as string[]).includes(pkg)) return;
    await activateSponsorship({ companyId, listingId, pkg, provider: "stripe", externalPaymentId: `checkout:${session.id}` });
    await notifyCompany(companyId, { type: "LISTING", title: "Sponsored advert is active", body: "Your paid placement is now running.", href: `/provider/adverts/${listingId}` });
    return;
  }

  if (kind === "boost_pack") {
    const pack = session.metadata?.pack;
    if (!isBoostPack(pack)) return;
    const grant = await grantBoostPack({
      companyId,
      pack,
      externalPaymentId: `checkout:${session.id}`,
      amountPaid: session.amount_total ?? undefined,
    });
    if (!grant.granted) return;
    await notifyCompany(companyId, {
      type: "MEMBERSHIP",
      title: "Boost credits added",
      body: `${BOOST_PACKAGES[pack].credits} boost credit${BOOST_PACKAGES[pack].credits === 1 ? "" : "s"} added to your account.`,
      href: "/provider/adverts",
    });
    await audit({
      action: "billing.boost_pack_activated",
      targetType: "Company",
      targetId: companyId,
      metadata: { pack, credits: BOOST_PACKAGES[pack].credits, checkoutSessionId: session.id },
    });
  }
}

async function subscriptionChanged(subscription: Stripe.Subscription) {
  if (subscription.metadata.kind === "pro_service") return;
  if (subscription.metadata.kind === "whatsapp_addon") {
    const companyId = subscription.metadata.companyId;
    if (!companyId) return;
    const company = await db.company.findUnique({ where: { id: companyId }, select: { whatsappAddonSubscriptionId: true } });
    if (company?.whatsappAddonSubscriptionId && company.whatsappAddonSubscriptionId !== subscription.id) return;
    await applyWhatsappAddon({
      companyId,
      status: stripeStatus(subscription.status),
      subscriptionId: subscription.id,
      periodEnd: periodEnd(subscription),
      cancelAtPeriodEnd: subscription.cancel_at_period_end,
    });
    return;
  }

  if (subscription.metadata.kind === "service_plan") {
    const businessId = subscription.metadata.businessId;
    const serviceTier = subscription.metadata.tier;
    if (!businessId || !isPaidServicePlanTier(serviceTier)) return;
    const current = await db.serviceSubscription.findUnique({ where: { businessId }, select: { externalSubscriptionId: true } });
    if (current?.externalSubscriptionId && current.externalSubscriptionId !== subscription.id) return;
    await applyServicePlan({
      businessId,
      tier: serviceTier,
      provider: "stripe",
      status: stripeStatus(subscription.status),
      trialEndsAt: subscription.trial_end ? new Date(subscription.trial_end * 1000) : null,
      periodEnd: periodEnd(subscription) ?? null,
      cancelAtPeriodEnd: subscription.cancel_at_period_end,
      externalCustomerId: stringId(subscription.customer) ?? undefined,
      externalSubscriptionId: subscription.id,
    });
    return;
  }

  const tier = subscription.metadata.tier as MembershipTier | undefined;
  if (!tier) return;

  if (subscription.metadata.kind === "referrer_membership") {
    const userId = subscription.metadata.userId;
    if (!userId || tier !== "REFERRER_PRO") return;
    const current = await db.referrerSubscription.findUnique({ where: { userId }, select: { externalSubscriptionId: true } });
    if (current?.externalSubscriptionId && current.externalSubscriptionId !== subscription.id) return;
    await applyReferrerSubscriptionChange({
      userId,
      tier,
      provider: "stripe",
      status: stripeStatus(subscription.status),
      externalCustomerId: stringId(subscription.customer) ?? undefined,
      externalSubscriptionId: subscription.id,
      periodStart: periodStart(subscription),
      periodEnd: periodEnd(subscription),
      cancelAtPeriodEnd: subscription.cancel_at_period_end,
    });
    return;
  }

  const companyId = subscription.metadata.companyId;
  if (!companyId || !["PROFESSIONAL", "BUSINESS"].includes(tier)) return;
  const current = await db.subscription.findUnique({ where: { companyId }, select: { externalSubscriptionId: true } });
  if (current?.externalSubscriptionId && current.externalSubscriptionId !== subscription.id) return;
  await applySubscriptionChange({
    companyId,
    tier,
    provider: "stripe",
    status: stripeStatus(subscription.status),
    externalCustomerId: stringId(subscription.customer) ?? undefined,
    externalSubscriptionId: subscription.id,
    periodStart: periodStart(subscription),
    periodEnd: periodEnd(subscription),
    cancelAtPeriodEnd: subscription.cancel_at_period_end,
  });
}

async function invoicePaid(invoice: Stripe.Invoice) {
  const customerId = stringId(invoice.customer);
  if (!customerId || !invoice.amount_paid) return;

  // The WhatsApp add-on is billed on its own subscription; label it clearly.
  const raw = invoice as unknown as { subscription?: string | { id: string } | null; parent?: { subscription_details?: { subscription?: string | { id: string } | null } | null } | null };
  const invoiceSubscription = stringId(raw.subscription ?? raw.parent?.subscription_details?.subscription ?? null);
  if (invoiceSubscription) {
    const pro = await proInvoiceMeta(invoice);
    if (pro) {
      if (pro.companyId) {
        // Fulfil monthly plans once per invoice: a Stripe retry finds the payment already recorded.
        const first = !(await db.payment.findUnique({ where: { externalPaymentId: `invoice:${invoice.id}` }, select: { id: true } }));
        if (first) await fulfilProMonthly(pro).catch((error) => console.error("[pro-services] fulfilment failed", error));
        await db.payment.upsert({
          where: { externalPaymentId: `invoice:${invoice.id}` },
          create: { companyId: pro.companyId, kind: "OTHER", amount: invoice.amount_paid, currency: invoice.currency?.toUpperCase() ?? "GBP", status: "PAID", description: `Pro Services: ${pro.label ?? "monthly plan"}`, externalPaymentId: `invoice:${invoice.id}`, invoiceUrl: invoice.hosted_invoice_url ?? null },
          update: { status: "PAID", invoiceUrl: invoice.hosted_invoice_url ?? null },
        });
      }
      return;
    }
    const addonCompany = await db.company.findFirst({ where: { whatsappAddonSubscriptionId: invoiceSubscription }, select: { id: true } });
    if (addonCompany) {
      await db.payment.upsert({
        where: { externalPaymentId: `invoice:${invoice.id}` },
        create: { companyId: addonCompany.id, kind: "SUBSCRIPTION", amount: invoice.amount_paid, currency: invoice.currency?.toUpperCase() ?? "GBP", status: "PAID", description: "WhatsApp enquiries add-on", externalPaymentId: `invoice:${invoice.id}`, invoiceUrl: invoice.hosted_invoice_url ?? null },
        update: { status: "PAID", invoiceUrl: invoice.hosted_invoice_url ?? null },
      });
      return;
    }
  }

  const companySub = await db.subscription.findFirst({ where: { externalCustomerId: customerId }, include: { membership: { select: { name: true } } } });
  if (companySub) {
    await db.payment.upsert({
      where: { externalPaymentId: `invoice:${invoice.id}` },
      create: { companyId: companySub.companyId, subscriptionId: companySub.id, kind: "SUBSCRIPTION", amount: invoice.amount_paid, currency: invoice.currency?.toUpperCase() ?? "GBP", status: "PAID", description: `${companySub.membership.name} membership`, externalPaymentId: `invoice:${invoice.id}`, invoiceUrl: invoice.hosted_invoice_url ?? null },
      update: { status: "PAID", invoiceUrl: invoice.hosted_invoice_url ?? null },
    });
    return;
  }

  const referrerSub = await db.referrerSubscription.findFirst({ where: { externalCustomerId: customerId }, include: { membership: { select: { name: true } } } });
  if (referrerSub) {
    await db.referrerPayment.upsert({
      where: { externalPaymentId: `invoice:${invoice.id}` },
      create: { userId: referrerSub.userId, subscriptionId: referrerSub.id, kind: "SUBSCRIPTION", amount: invoice.amount_paid, currency: invoice.currency?.toUpperCase() ?? "GBP", status: "PAID", description: `${referrerSub.membership.name} plan`, externalPaymentId: `invoice:${invoice.id}`, invoiceUrl: invoice.hosted_invoice_url ?? null },
      update: { status: "PAID", invoiceUrl: invoice.hosted_invoice_url ?? null },
    });
  }
}

function stringId(value: string | { id: string } | null): string | null {
  return typeof value === "string" ? value : value?.id ?? null;
}

function periodEnd(subscription: Stripe.Subscription) {
  const seconds = (subscription as unknown as { current_period_end?: number }).current_period_end;
  return seconds ? new Date(seconds * 1000) : undefined;
}

function periodStart(subscription: Stripe.Subscription) {
  const seconds = (subscription as unknown as { current_period_start?: number }).current_period_start;
  return seconds ? new Date(seconds * 1000) : undefined;
}

function stripeStatus(status: Stripe.Subscription.Status): SubscriptionStatus {
  if (status === "active") return "ACTIVE";
  if (status === "trialing") return "TRIALING";
  if (status === "past_due" || status === "unpaid") return "PAST_DUE";
  if (status === "incomplete" || status === "incomplete_expired") return "INCOMPLETE";
  return "CANCELLED";
}

/**
 * What a paid month of a Pro Services plan switches on: Enterprise limits,
 * 30 boosts, or another month of sponsorship on the chosen advert. Plans with
 * nothing automatic (managed adverts, compliance...) are delivered by the team.
 */
async function fulfilProMonthly(pro: Record<string, string>) {
  const companyId = pro.companyId;
  const DAY = 86_400_000;
  if (ENTERPRISE_ITEMS.includes(pro.item)) {
    // 35 days: a month plus a few days' grace for a late renewal.
    await db.company.update({ where: { id: companyId }, data: { enterpriseUntil: new Date(Date.now() + 35 * DAY) }, select: { id: true } });
  } else if (pro.item === "visibility_boosts") {
    await db.company.update({ where: { id: companyId }, data: { boostCredits: { increment: MONTHLY_BOOST_CREDITS } }, select: { id: true } });
  } else if (pro.item === "visibility_sponsor" && pro.listingId) {
    const listing = await db.listing.findFirst({ where: { id: pro.listingId, companyId }, select: { id: true, featuredUntil: true } });
    if (!listing) return;
    const from = listing.featuredUntil && listing.featuredUntil > new Date() ? listing.featuredUntil : new Date();
    await db.listing.update({ where: { id: listing.id }, data: { featured: true, featuredUntil: new Date(from.getTime() + MONTHLY_SPONSOR_DAYS * DAY), sponsoredBid: 2 } });
  }
}

/** The Pro Services metadata on a subscription invoice, or null for any other invoice. */
async function proInvoiceMeta(invoice: Stripe.Invoice): Promise<Record<string, string> | null> {
  const raw = invoice as unknown as { subscription?: string | { id: string } | null; parent?: { subscription_details?: { subscription?: string | { id: string } | null; metadata?: Record<string, string> | null } | null } | null };
  const subscriptionId = stringId(raw.subscription ?? raw.parent?.subscription_details?.subscription ?? null);
  if (!subscriptionId) return null;
  const metadata = raw.parent?.subscription_details?.metadata ?? (await stripe().subscriptions.retrieve(subscriptionId)).metadata;
  return metadata?.kind === "pro_service" ? metadata : null;
}
