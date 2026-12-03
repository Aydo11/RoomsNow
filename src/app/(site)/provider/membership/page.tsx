import Link from "next/link";
import { db } from "@/lib/db";
import { requireCompany } from "@/lib/rbac";
import { billingAvailable, billingIsLive, boostAllowance, planLimits } from "@/lib/billing";
import { FormSuccess } from "@/components/ui";
import { DashboardShell, DataTable, StatCard } from "@/components/dashboard-shell";
import { PlanPicker } from "@/components/plan-picker";
import { SuccessCelebration } from "@/components/success-celebration";
import { providerNav } from "../nav";
import { money, shortDate } from "@/lib/format";
import { cancelWhatsappAddonAction, startWhatsappAddonAction } from "@/server/actions/billing";
import { WHATSAPP_ADDON_PRICE, whatsappAccess } from "@/lib/whatsapp-access";
import { WhatsappSetupPrompt } from "@/components/whatsapp-setup-prompt";
import { MembershipTabs, ProServicesNudge } from "@/components/membership-tabs";
import { MembershipBoosts } from "@/components/membership-boosts";
import { faStore } from "@/lib/file-assurance/store";
import { londonDay } from "@/lib/file-assurance/execute";
import { PACKS } from "@/lib/file-assurance/credits";

export const metadata = { title: "Membership" };
export const dynamic = "force-dynamic";

export default async function MembershipPage({ searchParams }: { searchParams: Promise<{ billing?: string; whatsapp?: string; boost_pack?: string }> }) {
  const { companyId } = await requireCompany();
  const query = await searchParams;
  const billingLive = billingIsLive();
  const paymentsEnabled = billingAvailable();
  const auditCredits = await faStore(db, companyId).credits(londonDay());
  const [nav, limits, plans, payments, addon, boosts, adverts] = await Promise.all([
    providerNav(companyId),
    planLimits(companyId),
    db.membership.findMany({
      where: { audience: "PROVIDER" },
      orderBy: { priceMonthly: "asc" },
    }),
    db.payment.findMany({ where: { companyId }, orderBy: { createdAt: "desc" }, take: 20 }),
    db.company.findUniqueOrThrow({
      where: { id: companyId },
      select: { whatsappNumber: true, whatsappAddonStatus: true, whatsappAddonPeriodEnd: true, whatsappAddonCancelAtPeriodEnd: true, whatsappEnabled: true, whatsappGrantActive: true, whatsappGrantExpiresAt: true },
    }),
    boostAllowance(companyId),
    db.listing.findMany({
      where: { companyId, status: "ACTIVE" },
      orderBy: { updatedAt: "desc" },
      take: 50,
      select: { id: true, title: true, boostedUntil: true, featured: true, featuredUntil: true },
    }),
  ]);
  const whatsapp = whatsappAccess(limits.membership.tier, addon.whatsappAddonStatus, addon);

  const limit = (value: number) => (value === -1 ? "Unlimited" : value.toString());

  return (
    <DashboardShell
      title="Membership"
      subtitle={billingLive ? "Upgrade securely with Stripe. You can manage payment details and cancellation here." : "Payments will be available after Stripe is configured."}
      nav={nav}
      active="/provider/membership"
    >
      <MembershipTabs active="plans" />
      {whatsapp.allowed && (!addon.whatsappEnabled || !addon.whatsappNumber) && <WhatsappSetupPrompt initialNumber={addon.whatsappNumber} autoOpen={query.whatsapp === "complete"} source={whatsapp.reason === "GRANTED" ? "granted" : whatsapp.reason === "INCLUDED" ? "included" : "paid"} />}
      {query.billing === "complete" && <SuccessCelebration kind="membership" clearQueryParam="billing" />}
      {query.billing === "complete" && <div className="mb-5"><FormSuccess message="Payment completed. Your membership will update as soon as Stripe confirms it." /></div>}
      {limits.grant && (
        <div className="mb-5">
          <FormSuccess
            message={`RoomsNow has granted your organisation complimentary ${limits.grant.membership.name} access${
              limits.grant.expiresAt ? ` until ${shortDate(limits.grant.expiresAt)}` : ""
            }. Your billing history remains separate.`}
          />
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        <StatCard
          label="Current plan"
          value={limits.membership.name}
          hint={
            limits.source === "ADMIN_GRANT"
              ? limits.grant?.expiresAt
                ? `Admin access ends ${shortDate(limits.grant.expiresAt)}`
                : "Complimentary admin access"
              : limits.subscription?.currentPeriodEnd
              ? `Renews ${shortDate(limits.subscription.currentPeriodEnd)}`
              : "No renewal date"
          }
        />
        <StatCard
          label="Adverts"
          value={`${limits.used.listings} / ${limit(limits.membership.maxListings)}`}
        />
        <StatCard className="col-span-2 sm:col-span-1" label="Rooms" value={`${limits.used.rooms} / ${limit(limits.membership.maxRooms)}`} />
      </div>

      <div className="card mt-5 flex flex-wrap items-center justify-between gap-3 p-5">
        <span className="min-w-0">
          <span className="block text-[15px] font-semibold text-ink">{limits.enterprise ? "Enterprise is on: unlimited adverts and staff" : "Need more than Business? Enterprise, £599/month"}</span>
          <span className="block text-[13.5px] text-ink-soft">{limits.enterprise ? "Your account manager is there to help. Manage it in Pro Services." : "Unlimited adverts and staff, a named account manager and priority referral matching."}</span>
        </span>
        <Link href="/provider/pro-services#enterprise" className={limits.enterprise ? "btn-secondary" : "btn-primary"}>{limits.enterprise ? "Pro Services" : "See Enterprise"}</Link>
      </div>

      <section className="mt-8">
        <h2 className="text-[20px]">Plans</h2>
        <div className="mt-3">
          <PlanPicker
            currentTier={limits.membership.tier}
            paidTier={
              limits.subscription && ["ACTIVE", "TRIALING", "PAST_DUE"].includes(limits.subscription.status)
                ? limits.subscription.membership.tier
                : null
            }
            cancelling={limits.subscription?.cancelAtPeriodEnd ?? false}
            billingLive={billingLive}
            paymentsEnabled={paymentsEnabled}
            plans={plans.map((plan) => ({
              tier: plan.tier,
              name: plan.name,
              description: plan.description,
              priceMonthly: plan.priceMonthly,
              maxListings: plan.maxListings,
              maxRooms: plan.maxRooms,
              maxStaff: plan.maxStaff,
              featuredCredits: plan.featuredCredits,
              includedBoosts: plan.includedBoosts,
              analytics: plan.analytics,
              priorityPlacement: plan.priorityPlacement,
            }))}
          />
        </div>
      </section>

      <section id="boosts" className="mt-8 scroll-mt-24">
        <h2 className="text-[20px]">Boosts &amp; sponsored adverts</h2>
        <p className="mt-1 text-[14px] text-ink-soft">Buy boost credits and use them on any live advert from here. Sponsoring opens that advert&apos;s sponsor options.</p>
        <div className="mt-3">
          <MembershipBoosts
            purchased={query.boost_pack === "complete"}
            includedTotal={boosts.includedTotal}
            includedRemaining={boosts.includedRemaining}
            purchasedRemaining={boosts.purchasedRemaining}
            paymentsEnabled={paymentsEnabled}
            adverts={adverts.map((a) => ({
              id: a.id,
              title: a.title,
              boostedUntil: a.boostedUntil && a.boostedUntil > new Date() ? a.boostedUntil.toISOString() : null,
              sponsored: a.featured && (!a.featuredUntil || a.featuredUntil > new Date()),
            }))}
          />
        </div>
      </section>

      <ProServicesNudge className="mt-6" />

      <section id="audit-credits" className="mt-8 scroll-mt-24">
        <h2 className="text-[20px]">File Audit credits</h2>
        <div className="card mt-3 flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <p className="text-[17px] font-semibold text-ink">{auditCredits.balance} credits <span className="text-[14px] font-normal text-ink-soft">· {auditCredits.freeUsed ? "free audit used today" : "1 free audit today"}</span></p>
            <p className="mt-1 text-[14px] leading-relaxed text-ink-soft">Drop support notes, STAR and risk assessments into the audit machine and get findings, AI reviews and action plans before records go to the council. Packs from {Object.values(PACKS).map((p) => `${p.credits} for £${p.amount / 100}`).join(", ")}, or buy any amount.</p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Link href="/provider/file-assurance/credits" className="btn-primary">Buy credits</Link>
            <Link href="/provider/file-assurance" className="btn-secondary">Open File Audit</Link>
          </div>
        </div>
      </section>

      <section id="whatsapp-addon" className="mt-8 scroll-mt-24">
        <h2 className="text-[20px]">Add-ons</h2>
        {query.whatsapp === "complete" && (
          <div className="mt-3"><FormSuccess message={whatsapp.allowed ? "WhatsApp access is active. Add your business WhatsApp number and switch on enquiries in Company profile to show the button on your adverts and search cards." : "Checkout finished. Waiting for Stripe to confirm your WhatsApp access; refresh shortly. Then add your business number and enable enquiries in Company profile."} /></div>
        )}
        <div className="card mt-3 flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-positive-surface text-positive" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-6 w-6">
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 11.5a8.5 8.5 0 0 1-12.8 7.3L3 21l1.7-5.4A8.5 8.5 0 1 1 21 11.5Z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M8.5 7.5c0 4 3 7 7 7l1-2-2-1-1 1c-1.5-.5-2.5-1.5-3-3l1-1-1-2-2 1Z" />
            </svg>
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-baseline gap-x-2 text-[17px] font-semibold text-ink">
              WhatsApp enquiries
              <span className="text-[14px] font-normal text-ink-soft">
                {whatsapp.reason === "INCLUDED" ? "Included in Business" : whatsapp.reason === "GRANTED" ? "Complimentary from RoomsNow" : `${money(WHATSAPP_ADDON_PRICE)} / month on Professional`}
              </span>
            </p>
            <p className="mt-1 text-[14px] leading-relaxed text-ink-soft">
              A green WhatsApp button on your adverts, so people can message you straight from their phone. Their message includes the advert title and link.
            </p>
            <p className="mt-1.5 text-[13px] text-ink-soft">
              {whatsapp.reason === "GRANTED"
                ? `Free of charge${addon.whatsappGrantExpiresAt ? ` until ${shortDate(addon.whatsappGrantExpiresAt)}` : ""}. ${addon.whatsappEnabled ? "Switched on." : "Add your number in Company profile to switch it on."}`
                : whatsapp.reason === "INCLUDED"
                ? addon.whatsappEnabled ? "Switched on." : "Included. Add your number in Company profile to switch it on."
                : whatsapp.reason === "ADDON"
                  ? addon.whatsappAddonCancelAtPeriodEnd
                    ? `Cancelled. It stays on until ${addon.whatsappAddonPeriodEnd ? shortDate(addon.whatsappAddonPeriodEnd) : "the end of this billing period"}.`
                    : `Paid access active${addon.whatsappAddonPeriodEnd ? `, renews ${shortDate(addon.whatsappAddonPeriodEnd)}` : ""}. ${addon.whatsappEnabled ? "Enquiries switched on." : "Setup still needed: add your WhatsApp number and switch on enquiries in Company profile."}`
                  : whatsapp.reason === "NEEDS_ADDON"
                    ? "Not added yet."
                    : "Not available on Free. Choose Professional and add it, or choose Business where it's included."}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            {whatsapp.reason === "NEEDS_ADDON" && (
              <form action={startWhatsappAddonAction}>
                <button className="btn-primary" disabled={!paymentsEnabled}>Add for {money(WHATSAPP_ADDON_PRICE)}/month</button>
              </form>
            )}
            {(whatsapp.reason === "INCLUDED" || whatsapp.reason === "GRANTED" || whatsapp.reason === "ADDON") && (
              <a href="/provider/settings#whatsapp-enquiries" className="btn-secondary">WhatsApp settings</a>
            )}
            {whatsapp.reason === "ADDON" && !addon.whatsappAddonCancelAtPeriodEnd && (
              <form action={cancelWhatsappAddonAction}>
                <button className="btn-ghost">Cancel add-on</button>
              </form>
            )}
          </div>
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-[20px]">Billing history</h2>
        <div className="mt-3">
          {payments.length === 0 ? (
            <p className="card p-5 text-[15px] text-ink-soft">Nothing billed yet.</p>
          ) : (
            <DataTable head={["Date", "Description", "Amount", "Status"]}>
              {payments.map((payment) => (
                <tr key={payment.id}>
                  <td className="px-4 py-3">{shortDate(payment.createdAt)}</td>
                  <td className="px-4 py-3">{payment.description ?? payment.kind.replace(/_/g, " ")}</td>
                  <td className="px-4 py-3">{money(payment.amount)}</td>
                  <td className="px-4 py-3 capitalize text-ink-soft">{payment.status.toLowerCase()}</td>
                </tr>
              ))}
            </DataTable>
          )}
        </div>
      </section>
    </DashboardShell>
  );
}
