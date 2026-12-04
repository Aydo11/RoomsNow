import { cache } from "react";
import { SeoLandingPage } from "@/components/seo-landing-page";
import { LiveAreaRooms } from "@/components/live-area-rooms";
import { UrgentHousingHelpBirmingham } from "@/components/urgent-housing-help";
import { emergencyAccommodationBirminghamContent as content } from "@/lib/seo-content";
import { pageMetadata } from "@/lib/seo";
import { loadAreaPage } from "@/server/area-pages";

export const dynamic = "force-dynamic";

export const metadata = pageMetadata({
  title: "Emergency & Homeless Accommodation in Birmingham – Who to Call and Rooms Available",
  description: "Homeless in Birmingham? Council, St Basils and StreetLink contacts, plus supported accommodation and rooms providers have available now.",
  path: content.path,
});

const load = cache(async () => {
  // Homelessness-support adverts first; fall back to every available room so the page is never empty.
  const homeless = await loadAreaPage("birmingham", "homeless", { availableOnly: true }).catch(() => null);
  return homeless?.stats.adverts ? homeless : loadAreaPage("birmingham", undefined, { availableOnly: true }).catch(() => null);
});

export default async function EmergencyAccommodationBirminghamPage() {
  const data = await load();
  return (
    <SeoLandingPage content={content}>
      <UrgentHousingHelpBirmingham />
      <LiveAreaRooms data={data} heading={data?.need ? "Supported rooms for people leaving homelessness" : "Rooms available now in Birmingham"} searchHref={data?.need ? "/search?where=Birmingham&support=homelessness" : "/search?where=Birmingham"} />
    </SeoLandingPage>
  );
}
