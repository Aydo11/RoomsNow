import { cache } from "react";
import { SeoLandingPage } from "@/components/seo-landing-page";
import { LiveAreaRooms, roomsFreeLabel } from "@/components/live-area-rooms";
import { supportedAccommodationBirminghamContent } from "@/lib/seo-content";
import { pageMetadata } from "@/lib/seo";
import { neighbourhoodGuides } from "@/lib/neighbourhood-guides";
import { loadAreaPage } from "@/server/area-pages";

export const dynamic = "force-dynamic";

const load = cache(() => loadAreaPage("birmingham", undefined, { availableOnly: true }).catch(() => null));

export async function generateMetadata() {
  const live = roomsFreeLabel(await load());
  return pageMetadata({
    title: `Supported Accommodation in Birmingham${live ? ` – ${live}` : ""}`,
    description: "Supported accommodation vacancies in Birmingham, live from providers: compare support needs, Housing Benefit, referral routes and areas, then contact or refer.",
    path: supportedAccommodationBirminghamContent.path,
  });
}

export default async function SupportedAccommodationBirminghamPage() {
  const data = await load();
  // Links every district page from the main Birmingham page so search engines find them.
  const relatedLinks = [
    ...(supportedAccommodationBirminghamContent.relatedLinks ?? []),
    ...neighbourhoodGuides.map((g) => ({ label: `Supported accommodation in ${g.name}`, href: `/areas/birmingham/${g.slug}` })),
  ];
  return (
    <SeoLandingPage content={{ ...supportedAccommodationBirminghamContent, relatedLinks }}>
      <LiveAreaRooms data={data} heading="Supported accommodation available now in Birmingham" searchHref="/search?where=Birmingham" />
    </SeoLandingPage>
  );
}
