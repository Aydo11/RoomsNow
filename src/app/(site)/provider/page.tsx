import Link from "next/link";
import { db } from "@/lib/db";
import { requireCompany } from "@/lib/rbac";
import { boostAllowance, planLimits } from "@/lib/billing";
import { DashboardShell, MetricBar, StatCard } from "@/components/dashboard-shell";
import { faStore } from "@/lib/file-assurance/store";
import { londonDay } from "@/lib/file-assurance/execute";
import { freeText } from "@/lib/file-assurance/credits";
import { RoomStrip, StatusPill } from "@/components/badges";
import { VerificationBanner } from "@/components/verification-banner";
import { providerNav } from "./nav";
import { LISTING_STATUSES } from "@/lib/taxonomy";
import { timeAgo } from "@/lib/format";
import { computeReferralOutcomes } from "@/lib/referral-outcomes";
import { ProviderActivityChart, type ProviderActivityPoint } from "@/components/provider-activity-chart";
import { VoidCostPanel } from "@/components/void-cost-panel";
import { companyVoidCost } from "@/server/void-cost";
import { providerIsPaid } from "@/server/service-marketplace";
import { SetupChecklist, type SetupStep } from "@/components/setup-checklist";
import { setupChecklistHidden } from "@/lib/setup-checklist";
import { whatsappAccess } from "@/lib/whatsapp-access";
import { WhatsappSetupPrompt } from "@/components/whatsapp-setup-prompt";
import { LeagueCard } from "@/components/league-card";
import { ProServicesPromo } from "@/components/pro-services-promo";
import { AuditwellAd } from "@/components/auditwell-ad";
import { NEW_PROVIDER_JOINED_MS, spotlightEndsAt } from "@/lib/new-provider";
import { cookies } from "next/headers";
import { peopleWaitingFor } from "@/lib/response-time";
import { slowReplyLabel } from "@/lib/reply-health";

export const metadata = { title: "Provider dashboard" };
export const dynamic = "force-dynamic";

export default async function ProviderDashboard() {
  const { companyId, user } = await requireCompany();
  const nav = await providerNav(companyId);
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60_000);
  const twelveWeeksAgo = new Date(Date.now() - 12 * 7 * 24 * 60 * 60_000);
  const now = new Date();

  const [company, limits, boosts, activeBoosts, activeSponsored, listings, rooms, requests, referrals, views, requests30d, referrals30d, requestStatuses, referralStatuses, unreadThreads, topListings, resolvedReferrals, requestActivity, referralActivity, voids] = await Promise.all([
    db.company.findUniqueOrThrow({ where: { id: companyId } }),
    planLimits(companyId),
    boostAllowance(companyId),
    db.listing.count({
      where: { companyId, status: "ACTIVE", boostStartsAt: { lte: now }, boostedUntil: { gt: now } },
    }),
    db.listing.count({
      where: {
        companyId,
        status: "ACTIVE",
        featured: true,
        OR: [{ featuredUntil: null }, { featuredUntil: { gt: now } }],
      },
    }),
    db.listing.findMany({
      where: { companyId },
      orderBy: { updatedAt: "desc" },
      take: 6,
      include: { rooms: { select: { status: true } } },
    }),
    db.room.groupBy({ by: ["status"], where: { property: { companyId } }, _count: true }),
    db.accommodationRequest.count({ where: { listing: { companyId }, status: { in: ["SUBMITTED", "RECEIVED"] } } }),
    db.referral.count({ where: { listing: { companyId }, status: { in: ["SUBMITTED", "RECEIVED"] } } }),
    db.listing.aggregate({ where: { companyId }, _sum: { views: true, enquiries: true } }),
    db.accommodationRequest.count({ where: { listing: { companyId }, createdAt: { gte: thirtyDaysAgo } } }),
    db.referral.count({ where: { listing: { companyId }, createdAt: { gte: thirtyDaysAgo } } }),
    db.accommodationRequest.groupBy({ by: ["status"], where: { listing: { companyId } }, _count: true }),
    db.referral.groupBy({ by: ["status"], where: { listing: { companyId } }, _count: true }),
    db.conversationParticipant.count({ where: { userId: user.id, archived: false, conversation: { messages: { some: { senderId: { not: user.id }, readAt: null } } } } }),
    db.listing.findMany({ where: { companyId }, orderBy: { views: "desc" }, take: 5, select: { id: true, title: true, reference: true, views: true, enquiries: true } }),
    db.referral.findMany({
      where: { listing: { companyId }, status: { in: ["MOVED_IN", "DECLINED", "WITHDRAWN"] } },
      select: { status: true, createdAt: true, events: { select: { status: true, createdAt: true } } },
    }),
    db.accommodationRequest.findMany({
      where: { listing: { companyId }, createdAt: { gte: twelveWeeksAgo } },
      select: { createdAt: true },
    }),
    db.referral.findMany({
      where: { listing: { companyId }, createdAt: { gte: twelveWeeksAgo } },
      select: { createdAt: true },
    }),
    companyVoidCost(companyId),
  ]);
  const [setupListings, checklistHidden] = await Promise.all([
    db.listing.findMany({
      where: { companyId, status: { not: "ARCHIVED" } },
      orderBy: { createdAt: "asc" },
      select: { id: true, status: true, _count: { select: { media: true } } },
    }),
    setupChecklistHidden("provider"),
  ]);

  const outcomes = computeReferralOutcomes(resolvedReferrals);
  const weekStart = new Date(now);
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  const activityPoints: ProviderActivityPoint[] = Array.from({ length: 12 }, (_, index) => {
    const from = new Date(weekStart.getTime() - (11 - index) * 7 * 24 * 60 * 60_000);
    const to = new Date(from.getTime() + 7 * 24 * 60 * 60_000);
    const label = from.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    return {
      label,
      longLabel: `Week commencing ${label}`,
      requests: requestActivity.filter((request) => request.createdAt >= from && request.createdAt < to).length,
      referrals: referralActivity.filter((referral) => referral.createdAt >= from && referral.createdAt < to).length,
    };
  });

  // "Get set up" steps for new providers.
  const firstListing = setupListings[0];
  const photosListing = setupListings.find((listing) => listing._count.media < 3) ?? firstListing;
  const everEnquired = requestStatuses.reduce((sum, row) => sum + row._count, 0) + referralStatuses.reduce((sum, row) => sum + row._count, 0) + (views._sum.enquiries ?? 0) > 0;
  const setupSteps: SetupStep[] = [
    {
      key: "profile", label: "Add your logo and a short company description", done: Boolean(company.logoUrl && company.about),
      why: "People and referrers trust adverts more when they can see who's behind them.", href: "/provider/settings", cta: "Edit profile",
    },
    {
      key: "advert", label: "Post your first advert", done: setupListings.length > 0,
      why: "Takes about five minutes, and we can write the title and description for you.", href: "/provider/adverts/new", cta: "Post an advert",
    },
    {
      key: "photos", label: "Add at least 3 photos", done: setupListings.length > 0 && setupListings.some((listing) => listing._count.media >= 3),
      why: "Adverts with photos of the room, kitchen and bathroom get far more enquiries.", href: photosListing ? `/provider/adverts/${photosListing.id}/media` : "/provider/adverts/new", cta: "Add photos",
    },
    {
      key: "live", label: "Get your advert live", done: setupListings.some((listing) => listing.status === "ACTIVE"),
      waiting: setupListings.some((listing) => listing.status === "PENDING_REVIEW") ? "Waiting on our review — usually within a working day" : undefined,
      why: "Finish and submit your advert. Our team checks every advert before it goes live.", href: firstListing ? `/provider/adverts/${firstListing.id}/edit` : "/provider/adverts/new", cta: "Finish advert",
    },
    {
      key: "verify", label: "Get verified", optional: true, done: company.verification === "APPROVED",
      waiting: company.verification === "PENDING" ? "Submitted — waiting on our review" : undefined,
      why: "Verified providers get a badge and more trust from referrers.", href: "/provider/settings#verification", cta: "Start verification",
    },
    {
      key: "enquiry", label: "Get your first enquiry", done: everEnquired,
      why: "Share your advert link, or boost it to appear at the top of matching searches.", href: "/provider/adverts", cta: "Share or boost",
    },
  ];

  const available = rooms.find((r) => r.status === "AVAILABLE")?._count ?? 0;
  const totalRooms = rooms.reduce((sum, r) => sum + r._count, 0);
  const daysSinceSignup = Math.floor((now.getTime() - company.createdAt.getTime()) / (24 * 60 * 60 * 1000));
  const verificationDeadline = new Date(company.createdAt.getTime() + 90 * 24 * 60 * 60_000);
  const latestVerification = company.verification === "REJECTED"
    ? await db.verificationRequest.findFirst({
        where: { companyId, type: "COMPANY" },
        orderBy: { createdAt: "desc" },
        select: { reviewNote: true },
      })
    : null;

  return (
    <DashboardShell
      title={company.name}
      subtitle={`${limits.membership.name} membership · ${limits.used.listings} of ${
        limits.membership.maxListings === -1 ? "unlimited" : limits.membership.maxListings
      } adverts used`}
      nav={nav}
      active="/provider"
      action={
        <Link href="/provider/adverts/new" className="btn-primary">
          Post an advert
        </Link>
      }
    >
      <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Rooms available" value={available} hint={`of ${totalRooms} rooms`} />
        <StatCard label="New requests" value={requests} hint={`${requests30d} received in 30 days`} />
        <StatCard label="New referrals" value={referrals} hint={`${referrals30d} received in 30 days`} />
        <StatCard
          label="Advert views"
          value={views._sum.views ?? 0}
          hint={`${views._sum.enquiries ?? 0} enquiries`}
        />
      </div>

      {await (async () => {
        // Tools & audit, one click away: File Audit credits and actions, and the Support Roadmap.
        const fa = faStore(db, companyId);
        const [wallet, open, last] = await Promise.all([fa.credits(londonDay()), fa.listActions({ status: "OPEN" }), fa.listRuns(1)]);
        const overdue = open.filter((a) => a.dueAt < new Date()).length;
        const tabs = [
          { href: "/provider/file-assurance", label: "Run an audit" },
          { href: "/provider/file-assurance/actions", label: `Actions${open.length ? ` (${open.length})` : ""}` },
          { href: "/provider/file-assurance/files", label: "Files" },
          { href: "/provider/file-assurance/credits", label: "Buy credits" },
          { href: "/provider/tools", label: "All tools" },
        ];
        return (
          <section className="card mb-5 overflow-hidden border-ink/15" aria-labelledby="file-audit-heading">
            <div className="flex flex-wrap items-center gap-4 bg-[#23303f] p-4 text-white sm:p-5">
              <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-card bg-[#ffc857] text-[#1d2633]">
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 14l2 2 4-4" /></svg>
              </span>
              <div className="min-w-0 flex-1">
                <h2 id="file-audit-heading" className="text-[18px] font-semibold text-white">File Audit</h2>
                <p className="text-[13.5px] text-[#c5d1dd]">
                  {wallet.balance} credits · {freeText(wallet.freeLeft)}
                  {last[0] ? ` · last audit ${last[0].createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : " · no audits yet"}
                  {overdue ? ` · ${overdue} overdue action${overdue === 1 ? "" : "s"}` : ""}
                </p>
              </div>
              <Link href="/provider/file-assurance" className="shrink-0 rounded-pill bg-[#ffc857] px-4 py-2 text-[14px] font-bold text-[#1d2633] hover:brightness-105">Open the audit machine</Link>
            </div>
            <div className="flex flex-wrap items-center gap-4 border-t border-white/10 bg-[#2e3e51] p-4 text-white sm:p-5">
              <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-card bg-[#7cf2a5] text-[#1d2633]">
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20c4-1 4-6 8-7s4-6 8-7M4 20h3M17 6h3M9 13h.01M15 9h.01" /></svg>
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-[18px] font-semibold text-white">Support Roadmap</h2>
                <p className="text-[13.5px] text-[#c5d1dd]">Turn a risk assessment and support plan into weekly session guides for your workers.</p>
              </div>
              <Link href="/provider/tools/roadmap" className="shrink-0 rounded-pill bg-[#7cf2a5] px-4 py-2 text-[14px] font-bold text-[#1d2633] hover:brightness-105">Open the roadmap machine</Link>
            </div>
            <nav aria-label="Tools & audit" className="flex flex-wrap gap-2 p-3">
              {tabs.map((t) => <Link key={t.href} href={t.href} className="rounded-pill bg-paper-sunk px-3.5 py-1.5 text-[14px] font-semibold text-ink-soft hover:bg-pine hover:text-white">{t.label}</Link>)}
            </nav>
          </section>
        );
      })()}
      {await (async () => {
        const [messages, waitingRequests, waitingReferrals, health] = await Promise.all([
          peopleWaitingFor(companyId),
          db.accommodationRequest.count({ where: { listing: { companyId }, status: { in: ["SUBMITTED", "RECEIVED"] } } }),
          db.referral.count({ where: { listing: { companyId }, status: { in: ["SUBMITTED", "RECEIVED"] } } }),
          db.company.findUnique({ where: { id: companyId }, select: { replyTier: true } }),
        ]);
        const total = messages + waitingRequests + waitingReferrals;
        if (!total) return null;
        const slow = slowReplyLabel(health?.replyTier);
        const parts = [
          messages ? { href: "/messages", label: `${messages} ${messages === 1 ? "message" : "messages"}` } : null,
          waitingRequests ? { href: "/provider/requests", label: `${waitingRequests} ${waitingRequests === 1 ? "request" : "requests"}` } : null,
          waitingReferrals ? { href: "/provider/referrals", label: `${waitingReferrals} ${waitingReferrals === 1 ? "referral" : "referrals"}` } : null,
        ].filter((part): part is { href: string; label: string } => Boolean(part));
        return (
          <section className={`card mb-5 flex flex-col gap-3 p-5 sm:flex-row sm:items-center ${slow ? "border-clay/40 bg-clay-light/60" : "border-pine/30 bg-pine-light/40"}`} aria-labelledby="waiting-heading">
            <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-full text-[20px] font-bold text-white ${slow ? "bg-clay" : "bg-pine"}`} aria-hidden="true">{total}</span>
            <div className="min-w-0 flex-1">
              <h2 id="waiting-heading" className="text-[20px]">{total} {total === 1 ? "person is" : "people are"} waiting for you</h2>
              <p className="mt-1 text-[14px] text-ink-soft">
                {slow
                  ? "Your adverts now show \u201cmay be slow to reply\u201d and sit lower in search. Reply today to remove the label."
                  : "Quick replies move your adverts up in search. After 14 days without a reply, your adverts are labelled \u201cmay be slow to reply\u201d."}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {parts.map((part) => (
                  <Link key={part.href} href={part.href} className="rounded-pill border border-line bg-white px-3 py-1 text-[13px] font-semibold text-pine-dark hover:border-pine">{part.label} →</Link>
                ))}
              </div>
            </div>
            <Link href={parts[0].href} className="btn-primary shrink-0 text-center">Reply now</Link>
          </section>
        );
      })()}

      {(await cookies()).get("rn-auditwell-ad-hidden")?.value !== "1" && <AuditwellAd dismissible className="mb-5" />}

      {!checklistHidden && <SetupChecklist steps={setupSteps} audience="provider" />}

      <section className="todo-stack card mb-5 overflow-hidden" aria-labelledby="todo-heading">
        <h2 id="todo-heading" className="px-5 pb-1 pt-4 text-[12px] font-semibold uppercase tracking-[0.08em] text-ink-faint">To do</h2>
        {company.verification !== "APPROVED" && (
          <VerificationBanner
            status={company.verification}
            daysSinceSignup={daysSinceSignup}
            deadlineAt={verificationDeadline.toISOString()}
            reviewNote={latestVerification?.reviewNote}
          />
        )}

        {(!company.whatsappEnabled || !company.whatsappNumber) && whatsappAccess(limits.membership.tier, company.whatsappAddonStatus, company).allowed && (
          <WhatsappSetupPrompt
            initialNumber={company.whatsappNumber}
            source={{ GRANTED: "granted", INCLUDED: "included" }[whatsappAccess(limits.membership.tier, company.whatsappAddonStatus, company).reason as string] as "granted" | "included" | undefined ?? "paid"}
            autoOpen={whatsappAccess(limits.membership.tier, company.whatsappAddonStatus, company).reason === "GRANTED" || (!!company.whatsappAddonStatus && ["ACTIVE", "TRIALING", "PAST_DUE"].includes(company.whatsappAddonStatus))}
          />
        )}
        {!company.whatsappEnabled && limits.membership.tier !== "FREE" && !whatsappAccess(limits.membership.tier, company.whatsappAddonStatus, company).allowed && (
          <section className="card mb-5 flex flex-col gap-4 border-pine/30 bg-pine-light/40 p-5 sm:flex-row sm:items-center" aria-labelledby="whatsapp-announcement-heading">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-pine-light text-pine-dark" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-6 w-6">
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 11.5a8.5 8.5 0 0 1-12.8 7.3L3 21l1.7-5.4A8.5 8.5 0 1 1 21 11.5Z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M8.5 7.5c0 4 3 7 7 7l1-2-2-1-1 1c-1.5-.5-2.5-1.5-3-3l1-1-1-2-2 1Z" />
              </svg>
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[12px] font-semibold uppercase tracking-wide text-pine-dark">
                {whatsappAccess(limits.membership.tier, company.whatsappAddonStatus, company).allowed ? "Included for you · optional" : "Professional add-on · £20/month"}
              </p>
              <h2 id="whatsapp-announcement-heading" className="mt-1 text-[20px]">Get accommodation enquiries on WhatsApp</h2>
              <p className="mt-2 text-[14px] leading-relaxed text-ink-soft">Add your business number to give people a WhatsApp button on your live adverts. Their message includes the advert title and link, so you know which room they are asking about.</p>
              <p className="mt-2 text-[12px] leading-relaxed text-ink-soft">Your number will be public. Chats take place outside RoomsNow and are not recorded in your RoomsNow inbox. You can switch it off at any time.</p>
            </div>
            <Link
              href={whatsappAccess(limits.membership.tier, company.whatsappAddonStatus, company).allowed ? "/provider/settings#whatsapp-enquiries" : "/provider/membership#whatsapp-addon"}
              className="btn-primary shrink-0 text-center"
            >
              {whatsappAccess(limits.membership.tier, company.whatsappAddonStatus, company).allowed ? "Set up WhatsApp" : "Add WhatsApp"}
            </Link>
          </section>
        )}

        {await (async () => {
          const [first, joined] = await Promise.all([
            db.listing.findFirst({ where: { companyId, publishedAt: { not: null } }, orderBy: { publishedAt: "asc" }, select: { publishedAt: true } }),
            db.company.findUnique({ where: { id: companyId }, select: { createdAt: true } }),
          ]);
          // Same rule as search: only providers who joined in the last 14 days get the welcome spot.
          if (!joined || Date.now() - joined.createdAt.getTime() > NEW_PROVIDER_JOINED_MS) return null;
          const ends = spotlightEndsAt(first?.publishedAt);
          if (first && !ends) return null;
          return (
            <section className="card mb-5 flex flex-col gap-3 border-positive/40 bg-positive-surface/60 p-5 sm:flex-row sm:items-center" aria-labelledby="spotlight-heading">
              <div className="min-w-0 flex-1">
                <p className="text-[12px] font-semibold uppercase tracking-wide text-positive">New provider welcome · free</p>
                <h2 id="spotlight-heading" className="mt-1 text-[20px]">
                  {ends ? `Your adverts are at the top of search until ${ends.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" })}` : "Publish your first advert and get 72 hours at the top of search"}
                </h2>
                <p className="mt-1.5 text-[14px] leading-relaxed text-ink-soft">
                  {ends
                    ? "Every advert you publish in this window shows first with a New provider tag. After that, every new or re-approved advert still gets 48 hours in the Just added section. Reply to enquiries and referrals quickly: fast replies earn you a response badge that keeps working after the welcome spot ends."
                    : "New providers get a free welcome spot: for 72 hours after your first advert goes live, your adverts appear first in search with a New provider tag. Add photos and rooms first so you make the most of it."}
                </p>
              </div>
              <Link href={ends ? "/provider/referrals" : "/provider/adverts/new"} className="btn-primary shrink-0 text-center">{ends ? "See referrals" : "Post your first advert"}</Link>
            </section>
          );
        })()}

      </section>

      {totalRooms > 0 && <VoidCostPanel cost={voids} className="mt-5" />}

      <section className="card mt-5 overflow-hidden" aria-labelledby="promotion-summary-heading">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-paper-sunk/45 px-5 py-4">
          <div>
            <h2 id="promotion-summary-heading" className="text-[18px]">Promotion summary</h2>
            <p className="mt-1 text-[13px] text-ink-soft">Purchased boost credits stack without a maximum and do not expire.</p>
          </div>
          <Link href="/provider/adverts" className="text-[14px] font-semibold text-pine-dark hover:underline">Manage promotions →</Link>
        </div>
        <div className="grid sm:grid-cols-3 sm:divide-x sm:divide-line">
          <div className="border-b border-line px-5 py-4 sm:border-b-0">
            <p className="text-[13px] font-medium text-ink-soft">Boosts available</p>
            <p className="mt-1 font-display text-[28px] text-ink">{boosts.totalRemaining}</p>
            <p className="mt-1 text-[12px] text-ink-faint">{boosts.includedRemaining} membership + {boosts.purchasedRemaining} purchased</p>
          </div>
          <div className="border-b border-line px-5 py-4 sm:border-b-0">
            <p className="text-[13px] font-medium text-ink-soft">Boosted adverts now</p>
            <p className="mt-1 font-display text-[28px] text-ink">{activeBoosts}</p>
            <p className="mt-1 text-[12px] text-ink-faint">24-hour placements currently running</p>
          </div>
          <div className="px-5 py-4">
            <p className="text-[13px] font-medium text-ink-soft">Sponsored adverts</p>
            <p className="mt-1 font-display text-[28px] text-ink">{activeSponsored}</p>
            <p className="mt-1 text-[12px] text-ink-faint">Currently active in the sponsored tier</p>
          </div>
        </div>
      </section>

      {(await cookies()).get("rn-pro-promo-hidden")?.value !== "1" && <ProServicesPromo />}

      <LeagueCard companyId={companyId} />



      {unreadThreads > 0 && (
        <Link href="/messages" className="card mt-5 flex items-center justify-between gap-4 border-pine/30 bg-pine-light/40 p-4 transition hover:border-pine">
          <span><strong>{unreadThreads} conversation{unreadThreads === 1 ? "" : "s"}</strong><span className="ml-2 text-[14px] text-ink-soft">waiting for your reply</span></span>
          <span className="text-[14px] font-semibold text-pine-dark">Open messages →</span>
        </Link>
      )}

      <Link
        href="/services"
        className="card mt-5 flex flex-wrap items-center justify-between gap-3 p-4 transition hover:border-pine"
      >
        <span className="flex items-center gap-3">
          <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-pine-light text-pine-dark">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14.5 5.5a4 4 0 0 0-5.3 5L4 15.7 8.3 20l5.2-5.2a4 4 0 0 0 5-5.3l-2.6 2.6-2.4-.6-.6-2.4 2.6-2.6Z" /></svg>
          </span>
          <span>
            <strong className="block text-[15px] text-ink">Provider Services</strong>
            <span className="text-[13.5px] text-ink-soft">
              {providerIsPaid(user) ? "Find checked trades and suppliers, and request quotes." : "Checked trades and suppliers for your homes. Included with paid memberships."}
            </span>
          </span>
        </span>
        <span className="text-[14px] font-semibold text-pine-dark">{providerIsPaid(user) ? "Browse services →" : "Take a look →"}</span>
      </Link>

      <section className="mt-8">
        <div className="flex items-center justify-between">
          <h2 className="text-[20px]">Your adverts</h2>
          <Link href="/provider/adverts" className="text-[14px] text-pine-dark hover:underline">See all</Link>
        </div>

        {listings.length === 0 ? (
          <div className="card mt-3 p-6">
            <p className="text-[15px] text-ink-soft">No adverts yet. Your first one takes about five minutes.</p>
            <Link href="/provider/adverts/new" className="btn-primary mt-4">Post an advert</Link>
          </div>
        ) : (
          <ul className="card mt-3 divide-y divide-line">
            {listings.map((listing) => (
              <li key={listing.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4">
                <div className="min-w-0 flex-1 basis-60">
                  <Link href={`/provider/adverts/${listing.id}`} className="text-[16px] hover:text-pine-dark">
                    {listing.title}
                  </Link>
                  <p className="mt-1 text-[13px] text-ink-faint">
                    {listing.reference} · updated {timeAgo(listing.updatedAt)} · {listing.views} views
                  </p>
                </div>
                <RoomStrip rooms={listing.rooms} showLabels />
                <StatusPill
                  status={LISTING_STATUSES[listing.status]}
                  tone={listing.status === "ACTIVE" ? "good" : listing.status === "PENDING_REVIEW" ? "warn" : "muted"}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      {limits.membership.analytics ? (
        <section className="mt-8">
          <h2 className="text-[20px]">Analytics</h2>
          <div className="mt-3 grid gap-4 sm:grid-cols-3">
            <StatCard label="Views per advert" value={Math.round((views._sum.views ?? 0) / Math.max(1, limits.used.listings))} />
            <StatCard
              label="Enquiry rate"
              value={`${Math.round(((views._sum.enquiries ?? 0) / Math.max(1, views._sum.views ?? 1)) * 100)}%`}
              hint="Enquiries per view"
            />
            <StatCard label="Occupancy" value={`${Math.round(((totalRooms - available) / Math.max(1, totalRooms)) * 100)}%`} />
          </div>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div className="card p-5">
              <h3 className="text-[17px]">Requests by stage</h3>
              <div className="mt-4 space-y-3">
                {requestStatuses.map((item) => <MetricBar key={item.status} label={item.status.replace(/_/g, " ").toLowerCase()} value={item._count} total={requestStatuses.reduce((sum, row) => sum + row._count, 0)} />)}
              </div>
            </div>
            <div className="card p-5">
              <h3 className="text-[17px]">Referrals by stage</h3>
              <div className="mt-4 space-y-3">
                {referralStatuses.map((item) => <MetricBar key={item.status} label={item.status.replace(/_/g, " ").toLowerCase()} value={item._count} total={referralStatuses.reduce((sum, row) => sum + row._count, 0)} tone="bg-clay" />)}
              </div>
            </div>
          </div>
          <section className="card p-5 sm:p-6" aria-labelledby="provider-activity-heading">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h3 id="provider-activity-heading" className="text-[18px]">Enquiry activity</h3>
                <p className="mt-1 text-[13px] text-ink-soft">New enquiries received across your company&apos;s adverts, grouped by week.</p>
              </div>
              <span className="text-[13px] text-ink-faint">Last 12 weeks</span>
            </div>
            <div className="mt-4">
              <ProviderActivityChart points={activityPoints} />
            </div>
          </section>
          <div className="card mt-4 overflow-hidden">
            <div className="border-b border-line px-5 py-4">
              <h3 className="text-[17px]">Referral outcomes</h3>
              <p className="mt-1 text-[13px] text-ink-soft">How referrals you receive resolve, and how quickly — a snapshot of every closed referral, not just what&apos;s open right now.</p>
            </div>
            {outcomes.totalResolved === 0 ? (
              <p className="px-5 py-4 text-[14px] text-ink-soft">No referrals have been declined, withdrawn or moved in yet — outcomes will show up here once some have.</p>
            ) : (
              <div className="grid gap-4 p-5 sm:grid-cols-3">
                <StatCard
                  compact
                  label="Conversion to move-in"
                  value={`${Math.round((outcomes.conversionRate ?? 0) * 100)}%`}
                  hint={`${outcomes.movedIn} of ${outcomes.totalResolved} closed referrals`}
                />
                <StatCard
                  compact
                  label="Avg. time to first response"
                  value={outcomes.avgDaysToFirstResponse !== null ? `${outcomes.avgDaysToFirstResponse.toFixed(1)}d` : "—"}
                  hint="From submission to the first status update"
                />
                <StatCard
                  compact
                  label="Avg. time to move-in"
                  value={outcomes.avgDaysToMoveIn !== null ? `${outcomes.avgDaysToMoveIn.toFixed(1)}d` : "—"}
                  hint={outcomes.movedIn > 0 ? `Across ${outcomes.movedIn} move-in${outcomes.movedIn === 1 ? "" : "s"}` : "No move-ins yet"}
                />
              </div>
            )}
          </div>

          <div className="card mt-4 overflow-hidden">
            <div className="border-b border-line px-5 py-4"><h3 className="text-[17px]">Best-performing adverts</h3><p className="mt-1 text-[13px] text-ink-soft">Use enquiry rate alongside views to see which adverts turn attention into contact.</p></div>
            <ul className="divide-y divide-line">
              {topListings.map((listing) => (
                <li key={listing.id} className="grid gap-2 px-5 py-3.5 sm:grid-cols-[1fr_auto_auto] sm:items-center sm:gap-6">
                  <Link href={`/provider/adverts/${listing.id}`} className="min-w-0 truncate text-[14px] font-medium hover:text-pine-dark">{listing.title}</Link>
                  <span className="text-[13px] text-ink-soft">{listing.views} views</span>
                  <span className="text-[13px] font-semibold text-ink">{listing.enquiries} enquiries · {Math.round((listing.enquiries / Math.max(1, listing.views)) * 100)}%</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : (
        <div className="card mt-8 flex flex-wrap items-center justify-between gap-4 p-5">
          <p className="text-[15px] text-ink-soft">Analytics are part of the Professional plan and above.</p>
          <Link href="/provider/membership" className="btn-secondary">See plans</Link>
        </div>
      )}
    </DashboardShell>
  );
}
