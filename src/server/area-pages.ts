import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import { COVER_MEDIA } from "@/lib/cover-image";
import { areaStats, countPlaces, filterAreaInventory, inPlace, needFromSlug, placesFrom, type AreaInventoryFilter, type AreaNeed, type Place } from "@/lib/area-pages";

const LIVE = { status: "ACTIVE" as const, company: { status: "ACTIVE" as const } };

/** Every place with at least one live advert. */
export const livePlaces = cache(async (): Promise<Place[]> => {
  const properties = await db.property.findMany({
    where: { listings: { some: LIVE } },
    select: { city: true, area: true },
    distinct: ["city", "area"],
  });
  return placesFrom(properties);
});

const LISTING_INCLUDE = {
  company: { select: { id: true, name: true, slug: true, logoUrl: true, verification: true, responseMinutes: true, responseSampleSize: true } },
  property: { select: { city: true, area: true, postcode: true, showExactAddress: true, addressLine1: true, latitude: true, longitude: true, verification: true } },
  media: COVER_MEDIA,
  rooms: { select: { status: true } },
} as const;

/** Live adverts in one town (all its neighbourhoods). */
const cityListings = cache(async (city: string) =>
  db.listing.findMany({
    where: { ...LIVE, property: { city: { equals: city, mode: "insensitive" } } },
    orderBy: [{ publishedAt: "desc" }],
    include: LISTING_INCLUDE,
    take: 500,
  }),
);

/** Shared rooms available across the UK, and the towns they are in, for the national HMO page. */
export async function loadSharedRooms() {
  const listings = await db.listing.findMany({
    where: { ...LIVE, accommodationType: "SHARED_ACCOMMODATION", rooms: { some: { status: "AVAILABLE" } } },
    orderBy: [{ publishedAt: "desc" }],
    include: LISTING_INCLUDE,
    // shortcut: counts stop at 1,000 adverts, switch to a groupBy before there are that many
    take: 1000,
  });
  return { listings, stats: areaStats(listings), towns: countPlaces(listings.map((listing) => listing.property.city)) };
}

export type AreaPageData = NonNullable<Awaited<ReturnType<typeof loadAreaPage>>>;

/** Everything an area page shows, or null when the place (or need) doesn't exist. */
export async function loadAreaPage(placeSlug: string, needSlug?: string, inventoryFilter?: AreaInventoryFilter) {
  const need: AreaNeed | null = needSlug ? needFromSlug(needSlug) : null;
  if (needSlug && !need) return null;
  const places = await livePlaces();
  const place = places.find((item) => item.slug === placeSlug);
  if (!place) return null;

  const inCity = filterAreaInventory(await cityListings(place.city), inventoryFilter);
  const here = inCity.filter((listing) => inPlace(place, listing.property));
  const matching = need ? here.filter((listing) => listing.supportTypes.includes(need.support)) : here;
  // Rooms free now first, then the newest.
  const listings = [...matching].sort(
    (a, b) => b.rooms.filter((r) => r.status === "AVAILABLE").length - a.rooms.filter((r) => r.status === "AVAILABLE").length,
  );

  const stats = areaStats(matching);
  const placeStats = need ? areaStats(here) : stats;
  const neighbourhoods =
    place.kind === "city"
      ? places
          .filter((item) => item.kind === "area" && item.city.toLowerCase() === place.city.toLowerCase())
          .map((item) => ({
            place: item,
            adverts: inCity.filter((listing) => inPlace(item, listing.property) && (!need || listing.supportTypes.includes(need.support))).length,
          }))
          .filter((row) => row.adverts > 0)
          .sort((a, b) => b.adverts - a.adverts)
          .slice(0, 24)
      : [];
  const town = place.kind === "area" ? places.find((item) => item.kind === "city" && item.city.toLowerCase() === place.city.toLowerCase()) ?? null : null;

  return { place, need, listings, stats, placeStats, neighbourhoods, town };
}
