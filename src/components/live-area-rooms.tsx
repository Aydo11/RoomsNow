import Link from "next/link";
import { ListingCard } from "@/components/listing-card";
import { money } from "@/lib/format";
import type { AreaPageData } from "@/server/area-pages";

type LiveRooms = Pick<AreaPageData, "stats" | "listings">;

/**
 * Live facts and room cards for a landing page. Real, changing numbers are what
 * make a page worth ranking over a look-alike, so every Birmingham landing page shows them.
 */
export function LiveAreaRooms({ data, heading, searchHref, place = "Birmingham" }: { data: LiveRooms | null; heading: string; searchHref: string; place?: string }) {
  if (!data || !data.stats.adverts) {
    return (
      <p className="card p-6 text-ink-soft">
        No rooms are marked as available in {place} for this search right now. New rooms are added every week.{" "}
        <Link href={searchHref} className="font-semibold text-pine-dark underline">Search all {place} accommodation</Link>
      </p>
    );
  }
  const { stats } = data;
  const listings = data.listings.slice(0, 6);
  return (
    <section aria-labelledby="live-rooms">
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-card border border-line bg-line sm:grid-cols-4">
        <Fact label="Rooms available now" value={String(stats.roomsFree)} />
        <Fact label="Live adverts" value={String(stats.adverts)} />
        <Fact label="Accept Housing Benefit" value={`${stats.housingBenefit} of ${stats.adverts}`} />
        <Fact label="Typical weekly amount" value={stats.typicalRent ? money(stats.typicalRent) : "Ask"} />
      </dl>
      <div className="mt-10 flex flex-wrap items-end justify-between gap-3">
        <h2 id="live-rooms" className="text-[28px]">{heading}</h2>
        <Link href={searchHref} className="text-[15px] font-semibold text-pine-dark hover:underline">See all {stats.adverts} adverts</Link>
      </div>
      <p className="mt-2 text-[14px] text-ink-faint">Updated live from provider adverts. Confirm availability, costs and eligibility with the provider before travelling.</p>
      <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {listings.map((listing) => <ListingCard key={listing.id} listing={{ ...listing, distanceMiles: null }} />)}
      </div>
    </section>
  );
}

/** "116 rooms available" for titles; null when there's nothing honest to say. */
export const roomsFreeLabel = (data: LiveRooms | null) =>
  data?.stats.roomsFree ? `${data.stats.roomsFree} Room${data.stats.roomsFree === 1 ? "" : "s"} Available` : null;

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-white px-4 py-4">
      <dt className="text-[12.5px] text-ink-faint">{label}</dt>
      <dd className="mt-1 text-[20px] font-semibold tabular-nums text-ink">{value}</dd>
    </div>
  );
}
