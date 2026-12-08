import { db } from "@/lib/db";
import { compareVisibility } from "@/lib/visibility-proof";

/** Live RoomsNow numbers for the visibility campaign, or null when there are too few adverts to compare. */
export async function loadVisibilityProof() {
  const rows = await db.listing.findMany({
    where: { status: "ACTIVE", publishedAt: { not: null } },
    select: { publishedAt: true, views: true, enquiries: true, boostStartsAt: true, featuredUntil: true, sponsoredImpressions: true, boostedImpressions: true },
  });
  return compareVisibility(rows);
}
