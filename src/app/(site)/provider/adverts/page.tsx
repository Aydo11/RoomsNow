import Link from "next/link";
import { db } from "@/lib/db";
import { requireCompany } from "@/lib/rbac";
import { boostAllowance, planLimits } from "@/lib/billing";
import { DashboardShell } from "@/components/dashboard-shell";
import { EmptyState } from "@/components/ui";
import { FeaturedBadge, RoomStrip, StatusPill } from "@/components/badges";
import { ListingRowActions } from "@/components/listing-row-actions";
import { ProviderAdvertBoost } from "@/components/provider-advert-boost";
import { SuccessCelebration } from "@/components/success-celebration";
import { providerNav } from "../nav";
import { LISTING_STATUSES } from "@/lib/taxonomy";
import { rentRange, timeAgo } from "@/lib/format";
import { SPONSOR_PACKAGES, type SponsorPackage } from "@/lib/sponsor-packages";
import { COVER_MEDIA, coverImage, videoPosterSrc } from "@/lib/cover-image";
import { advertStrength } from "@/lib/advert-strength";
import { AdvertStrengthBar } from "@/components/advert-strength";
import { optimisedImage } from "@/lib/image-url";

export const metadata = { title: "My adverts" };
export const dynamic = "force-dynamic";

function isSponsorPackage(value: string | undefined): value is SponsorPackage {
  return !!value && value in SPONSOR_PACKAGES;
}

export default async function ProviderAdvertsPage({
  searchParams,
}: {
  searchParams: Promise<{ sponsor?: string; boost_pack?: string }>;
}) {
  const { sponsor, boost_pack: boostPurchase } = await searchParams;
  const sponsorChoice = isSponsorPackage(sponsor) ? sponsor : null;
  const { companyId } = await requireCompany();
  const [nav, limits, listings, boosts, mediaCounts] = await Promise.all([
    providerNav(companyId),
    planLimits(companyId),
    db.listing.findMany({
      where: { companyId },
      orderBy: { updatedAt: "desc" },
      include: {
        rooms: { select: { status: true } },
        property: { select: { city: true, postcode: true } },
        media: COVER_MEDIA,
        _count: { select: { requests: true, referrals: true } },
      },
    }),
    boostAllowance(companyId),
    // COVER_MEDIA only loads a few items, so count every photo and video for the strength score.
    db.listingMedia.groupBy({
      by: ["listingId", "type"],
      where: { listing: { companyId } },
      _count: { _all: true },
    }),
  ]);
  const mediaByListing = new Map<string, { type: string }[]>();
  for (const row of mediaCounts) {
    const items = mediaByListing.get(row.listingId) ?? [];
    for (let i = 0; i < Math.min(row._count._all, 10); i++) items.push({ type: row.type });
    mediaByListing.set(row.listingId, items);
  }

  const hiddenByPlan = listings.filter((l) => l.status === "PAUSED" && l.pausedReason === "PLAN_LIMIT").length;

  return (
    <DashboardShell
      title="My adverts"
      subtitle={
        limits.membership.maxListings === -1
          ? "Unlimited adverts on your plan."
          : `${limits.used.listings} of ${limits.membership.maxListings} adverts used on the ${limits.membership.name} plan.`
      }
      nav={nav}
      active="/provider/adverts"
      action={
        limits.canAddListing ? (
          <Link href="/provider/adverts/new" className="btn-primary">Post an advert</Link>
        ) : (
          <Link href="/provider/membership" className="btn-secondary">Upgrade to post more</Link>
        )
      }
    >
      {hiddenByPlan > 0 && (
        <div role="status" className="card mb-4 flex flex-wrap items-center justify-between gap-3 border-clay/30 bg-clay-light/60 p-4">
          <p className="text-[14px] text-ink-soft">
            <span className="font-semibold text-clay">Your membership has ended.</span>{" "}
            {hiddenByPlan} advert{hiddenByPlan === 1 ? " is" : "s are"} over the {limits.membership.name} plan limit, so{" "}
            {hiddenByPlan === 1 ? "it is" : "they are"} hidden from search. Nothing has been deleted.
          </p>
          <Link href="/provider/membership" className="btn-primary">Renew membership</Link>
        </div>
      )}
      {boostPurchase === "complete" && <SuccessCelebration kind="boost-purchase" clearQueryParam="boost_pack" />}
      {boostPurchase === "complete" && (
        <p className="mb-4 rounded-[10px] border border-pine/30 bg-pine-light px-4 py-3 text-[14px] text-pine-dark">
          Boost credits added. Choose a live advert below to use one. You now have {boosts.totalRemaining} available.
        </p>
      )}
      {sponsorChoice && (
        <p className="mb-4 rounded-[10px] border border-clay/30 bg-clay-light px-4 py-3 text-[14px] text-clay">
          Pick which live advert to sponsor for {SPONSOR_PACKAGES[sponsorChoice].label} — click{" "}
          <span className="font-medium">Sponsor this advert</span> on the one you want.
        </p>
      )}
      {listings.length === 0 ? (
        <EmptyState
          title="No adverts yet"
          body="Post your first advert and it goes to our team for review, usually within a working day."
          actionHref="/provider/adverts/new"
          actionLabel="Post an advert"
        />
      ) : (
        <ul className="space-y-4">
          {listings.map((listing) => (
            <li key={listing.id} data-advert-card className="card relative overflow-hidden p-4 sm:p-5">
              <div className="relative">
              {listing.pausedReason === "PLAN_LIMIT" && (
                <div className="absolute inset-0 z-10 grid place-items-center rounded-[10px] bg-paper/40 p-4 text-center">
                  <div>
                    <p className="text-[15px] font-semibold text-ink">Hidden: over your plan&apos;s advert limit</p>
                    <p className="mt-1 text-[13px] text-ink-soft">Renew your membership and it goes live again straight away.</p>
                    <Link href="/provider/membership" className="btn-primary mt-3 inline-flex">Renew membership</Link>
                  </div>
                </div>
              )}
              <div
                aria-hidden={listing.pausedReason === "PLAN_LIMIT" || undefined}
                className={`grid min-w-0 gap-4 sm:grid-cols-[8rem_minmax(0,1fr)] sm:items-start sm:gap-5 ${listing.pausedReason === "PLAN_LIMIT" ? "pointer-events-none select-none blur-sm" : ""}`}
              >
                <div className="aspect-video w-full overflow-hidden rounded-[10px] bg-paper-sunk sm:aspect-4/3">
                  {coverImage(listing.media)?.isVideoFile ? (
                    <video src={videoPosterSrc(coverImage(listing.media)!.url)} preload="metadata" muted playsInline className="h-full w-full bg-black object-contain" />
                  ) : coverImage(listing.media) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={optimisedImage(coverImage(listing.media)!.url, 640)} alt="" className="h-full w-full object-contain" />
                  ) : (
                    <span className="grid h-full place-items-center text-[12px] text-ink-faint">No photo</span>
                  )}
                </div>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/provider/adverts/${listing.id}`} className="text-[17px] hover:text-pine-dark">
                      {listing.title}
                    </Link>
                    <StatusPill
                      status={LISTING_STATUSES[listing.status]}
                      tone={listing.status === "ACTIVE" ? "good" : listing.status === "PENDING_REVIEW" ? "warn" : "muted"}
                    />
                    {listing.featured && <FeaturedBadge />}
                  </div>
                  <p className="mt-1 text-[14px] text-ink-soft">
                    {listing.property.city} · {rentRange(listing.weeklyRentFrom, listing.weeklyRentTo)}
                  </p>
                  <p className="mt-1 wrap-break-word text-[13px] text-ink-faint">
                    {listing.reference} · {listing.views} views · {listing._count.requests} requests ·{" "}
                    {listing._count.referrals} referrals · updated {timeAgo(listing.updatedAt)}
                  </p>
                  <Link href={`/provider/adverts/${listing.id}#advert-strength-heading`} className="mt-2 inline-flex hover:opacity-80">
                    <AdvertStrengthBar strength={advertStrength({ ...listing, media: mediaByListing.get(listing.id) ?? [] })} />
                  </Link>
                  <div className="mt-3">
                    <RoomStrip rooms={listing.rooms} showLabels />
                  </div>
                  {listing.status === "REJECTED" && listing.rejectionNote && (
                    <p className="mt-3 rounded-[10px] bg-clay-light px-3 py-2 text-[13px] text-clay">
                      Not approved: {listing.rejectionNote}
                    </p>
                  )}
                  {listing.status === "PAUSED" && listing.pausedReason && listing.pausedReason !== "PLAN_LIMIT" && (
                    <p className="mt-3 rounded-[10px] bg-clay-light px-3 py-2 text-[13px] text-clay">
                      Paused automatically —{" "}
                      {listing.pausedReason === "STALE"
                        ? "nobody confirmed it was still available."
                        : listing.pausedReason === "NO_REPLIES"
                          ? "people have waited over 30 days for a reply. Reply in Messages and it comes back automatically."
                          : "every room was marked unavailable."}{" "}
                      <Link href={`/provider/adverts/${listing.id}`} className="underline">Review it</Link>
                    </p>
                  )}
                  {listing.status === "ACTIVE" && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Link
                        href={`/provider/adverts/${listing.id}${sponsorChoice ? `?duration=${sponsorChoice}` : ""}#sponsored`}
                        className={sponsorChoice ? "btn-primary inline-flex" : "btn-secondary inline-flex"}
                      >
                        Sponsor this advert
                      </Link>
                      <ProviderAdvertBoost
                        listingId={listing.id}
                        boostedUntil={listing.boostedUntil?.toISOString() ?? null}
                        initiallyActive={!!listing.boostedUntil && listing.boostedUntil.getTime() > Date.now()}
                        canBoost={boosts.totalRemaining > 0}
                      />
                    </div>
                  )}
                </div>
              </div>
              </div>

              <div className="mt-4 border-t border-line pt-4">
                <ListingRowActions id={listing.id} status={listing.status} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </DashboardShell>
  );
}
