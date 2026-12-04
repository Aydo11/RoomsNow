import { cache } from "react";
import { SeoLandingPage } from "@/components/seo-landing-page";
import { LiveAreaRooms } from "@/components/live-area-rooms";
import { mentalHealthAccommodationContent } from "@/lib/seo-content";
import { pageMetadata } from "@/lib/seo";
import { loadAreaPage } from "@/server/area-pages";

export const dynamic = "force-dynamic";

export const metadata = pageMetadata({
  title: "Mental Health Supported Accommodation & Housing",
  description: "Mental health supported housing with rooms available now: compare support offered, Housing Benefit and referral routes, then contact the provider or refer.",
  path: mentalHealthAccommodationContent.path,
});

// Birmingham is where the live mental-health inventory is; shows nothing if there isn't any.
const load = cache(() => loadAreaPage("birmingham", "mental-health", { availableOnly: true }).catch(() => null));

export default async function MentalHealthAccommodationPage() {
  const data = await load();
  return (
    <SeoLandingPage content={mentalHealthAccommodationContent}>
      {data?.stats.adverts ? <LiveAreaRooms data={data} heading="Mental health supported rooms available now in Birmingham" searchHref="/search?where=Birmingham&support=mental-health" /> : null}
    </SeoLandingPage>
  );
}
