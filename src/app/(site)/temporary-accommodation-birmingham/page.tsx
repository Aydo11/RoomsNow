import { cache } from "react";
import { SeoLandingPage } from "@/components/seo-landing-page";
import { LiveAreaRooms, roomsFreeLabel } from "@/components/live-area-rooms";
import { UrgentHousingHelpBirmingham } from "@/components/urgent-housing-help";
import { temporaryAccommodationBirminghamContent as content } from "@/lib/seo-content";
import { pageMetadata } from "@/lib/seo";
import { loadAreaPage } from "@/server/area-pages";

export const dynamic = "force-dynamic";

const load = cache(() => loadAreaPage("birmingham", undefined, { availableOnly: true }).catch(() => null));

export async function generateMetadata() {
  const live = roomsFreeLabel(await load());
  return pageMetadata({
    title: `Temporary Accommodation in Birmingham${live ? ` – ${live} Now` : ""}`,
    description: "Rooms available now in Birmingham: shared rooms, HMOs and supported accommodation, many accepting Housing Benefit. Plus who to contact if you are homeless.",
    path: content.path,
  });
}

export default async function TemporaryAccommodationBirminghamPage() {
  const data = await load();
  return (
    <SeoLandingPage content={content}>
      <LiveAreaRooms data={data} heading="Rooms available now in Birmingham" searchHref="/search?where=Birmingham" />
      <UrgentHousingHelpBirmingham />
    </SeoLandingPage>
  );
}
