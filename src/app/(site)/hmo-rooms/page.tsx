import { cache } from "react";
import Link from "next/link";
import { LiveAreaRooms } from "@/components/live-area-rooms";
import { SeoLandingPage } from "@/components/seo-landing-page";
import { housingBenefitLine } from "@/lib/area-pages";
import { hmoRoomsContent as content } from "@/lib/seo-content";
import { pageMetadata } from "@/lib/seo";
import { loadSharedRooms } from "@/server/area-pages";

export const dynamic = "force-dynamic";

const load = cache(() => loadSharedRooms().catch(() => null));

export async function generateMetadata() {
  const stats = (await load())?.stats;
  return pageMetadata({
    title: `HMO Rooms to Rent Near You${stats?.roomsFree ? ` – ${stats.roomsFree} Available Now` : ""}`,
    description: stats?.adverts
      ? `${stats.roomsFree} HMO and shared rooms available across the UK. ${housingBenefitLine(stats)} Compare weekly costs and contact providers directly.`
      : "Search HMO and shared rooms to rent across the UK. Compare weekly costs, bills and availability, then contact providers directly.",
    path: content.path,
  });
}

export default async function HmoRoomsPage() {
  const data = await load();
  return (
    <SeoLandingPage content={content}>
      <LiveAreaRooms data={data} heading="HMO rooms available now" searchHref={content.primaryCta.href} place="the UK" />
      {data?.towns.length ? (
        <nav aria-labelledby="hmo-towns">
          <h2 id="hmo-towns" className="text-[28px]">HMO rooms by town and city</h2>
          <ul className="mt-4 flex flex-wrap gap-2">
            {data.towns.map((town) => (
              <li key={town.slug}>
                <Link href={town.slug === "birmingham" ? "/hmo-rooms-birmingham" : `/rooms/${town.slug}`} className="chip hover:border-pine hover:text-pine-dark">
                  {town.name} ({town.adverts})
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
    </SeoLandingPage>
  );
}
