import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ListingCard } from "@/components/listing-card";
import { db } from "@/lib/db";
import { JsonLd, absoluteUrl, locationSlug, pageMetadata } from "@/lib/seo";
import { COVER_MEDIA } from "@/lib/cover-image";
import { areaStats, countPlaces, housingBenefitLine } from "@/lib/area-pages";
import { money } from "@/lib/format";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ city: string }> };

async function findCity(slug: string) {
  const cities = await db.property.findMany({
    where: { listings: { some: { status: "ACTIVE", company: { status: "ACTIVE" }, rooms: { some: { status: "AVAILABLE" } } } } },
    select: { city: true },
    distinct: ["city"],
  });
  return cities.find((item) => locationSlug(item.city) === slug)?.city ?? null;
}

const loadCity = cache(async (slug: string) => {
  const city = await findCity(slug);
  if (!city) return null;
  const listings = await db.listing.findMany({
    where: {
      status: "ACTIVE",
      company: { status: "ACTIVE" },
      rooms: { some: { status: "AVAILABLE" } },
      property: { city: { equals: city, mode: "insensitive" } },
    },
    orderBy: [{ featured: "desc" }, { publishedAt: "desc" }],
    include: {
      company: { select: { id: true, name: true, slug: true, logoUrl: true, verification: true, responseMinutes: true, responseSampleSize: true } },
      property: { select: { city: true, area: true, postcode: true, showExactAddress: true, addressLine1: true, latitude: true, longitude: true, verification: true } },
      media: COVER_MEDIA,
      rooms: { select: { status: true } },
    },
  });
  return { city, listings, stats: areaStats(listings), areas: countPlaces(listings.map((listing) => listing.property.area)).slice(0, 24) };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { city: slug } = await params;
  const data = await loadCity(slug);
  if (!data) return { title: "Rooms not found", robots: { index: false, follow: true } };
  const { city, stats } = data;
  return pageMetadata({
    title: `Rooms to Rent in ${city} – ${stats.roomsFree} Available Now`,
    description: `${stats.roomsFree} room${stats.roomsFree === 1 ? "" : "s"} available in ${city}: HMO rooms, shared homes and supported accommodation. ${housingBenefitLine(stats)} Contact providers directly.`,
    path: `/rooms/${slug}`,
  });
}

export default async function CityRoomsPage({ params }: Props) {
  const { city: slug } = await params;
  const data = await loadCity(slug);
  if (!data) notFound();
  const { city, listings, stats, areas } = data;
  const faqs = [
    { question: `How many rooms are available to rent in ${city}?`, answer: `Providers currently have ${stats.roomsFree} room${stats.roomsFree === 1 ? "" : "s"} marked as available in ${city} across ${stats.adverts} advert${stats.adverts === 1 ? "" : "s"} on RoomsNow. Confirm availability with the provider before you travel.` },
    { question: `Can I rent a room in ${city} on Universal Credit or Housing Benefit?`, answer: `${housingBenefitLine(stats)} Ask the provider about eligibility and what you would pay yourself. Receiving benefits does not guarantee acceptance.` },
    { question: "Is the weekly amount the full rent?", answer: "Not always. In supported accommodation the amount shown can be a personal charge you pay on top of Housing Benefit. Ask for the full rent, bills, deposit and any charges in writing." },
  ];

  const url = absoluteUrl(`/rooms/${slug}`);
  return (
    <>
      <JsonLd data={[
        {
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: `Rooms to rent and supported accommodation in ${city}`,
          url,
          description: `Available HMO rooms, shared housing and supported accommodation in ${city}.`,
        },
        {
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl("/") },
            { "@type": "ListItem", position: 2, name: "Rooms", item: absoluteUrl("/search") },
            { "@type": "ListItem", position: 3, name: city, item: url },
          ],
        },
        {
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: faqs.map((faq) => ({ "@type": "Question", name: faq.question, acceptedAnswer: { "@type": "Answer", text: faq.answer } })),
        },
      ]} />
      <section className="surface-home border-b border-line">
        <div className="shell py-12 sm:py-16">
          <nav className="text-[14px] text-ink-faint"><Link href="/search" className="hover:text-ink">Search accommodation</Link> / {city}</nav>
          <h1 className="mt-5 text-[40px] font-bold leading-tight sm:text-[52px]">Rooms to rent in {city}</h1>
          <p className="mt-4 max-w-3xl text-[17px] leading-relaxed text-ink-soft">{stats.roomsFree} room{stats.roomsFree === 1 ? "" : "s"} available now in {city} from {stats.providers} provider{stats.providers === 1 ? "" : "s"}, including HMO rooms, shared homes and supported accommodation. {housingBenefitLine(stats)}{stats.typicalRent ? ` The typical advertised amount is ${money(stats.typicalRent)} a week.` : ""}</p>
          <div className="mt-7 flex flex-wrap gap-2">
            <Link href={`/search?where=${encodeURIComponent(city)}`} className="btn-primary">Refine your {city} search</Link>
            <Link href={`/supported-housing/${slug}`} className="btn-secondary">Supported housing in {city} by area</Link>
          </div>
        </div>
      </section>
      <div className="shell py-12">
        <h2 className="text-[28px]">Available accommodation in {city}</h2>
        <p className="mt-2 text-[15px] text-ink-soft">{listings.length} live {listings.length === 1 ? "advert" : "adverts"} from providers serving {city}.</p>
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {listings.map((listing) => <ListingCard key={listing.id} listing={{ ...listing, distanceMiles: null }} />)}
        </div>
        {areas.length > 1 && (
          <nav className="mt-14" aria-labelledby="by-area">
            <h2 id="by-area" className="text-[28px]">Rooms to rent by area of {city}</h2>
            <ul className="mt-4 flex flex-wrap gap-2">
              {areas.map((area) => (
                <li key={area.slug}><Link href={`/search?where=${encodeURIComponent(area.name)}`} className="chip hover:border-pine hover:text-pine-dark">{area.name} ({area.adverts})</Link></li>
              ))}
            </ul>
          </nav>
        )}
        <section className="mt-14 max-w-3xl">
          <h2 className="text-[28px]">Finding a suitable room in {city}</h2>
          <p className="mt-3 text-[16px] leading-7 text-ink-soft">Compare the accommodation type, weekly rent, bills, availability and household arrangement shown on each advert. If support is needed, review the support categories, eligibility information and accepted referral routes before sending an enquiry.</p>
          <p className="mt-4 text-[16px] leading-7 text-ink-soft">RoomsNow connects people and professional referrers with independent providers. The provider remains responsible for the property, assessment, suitability and placement decision.</p>
          <h3 className="mt-7 text-[21px]">Looking for a room while receiving benefits?</h3>
          <p className="mt-3 text-[16px] leading-7 text-ink-soft">Check the benefits information on each advert, then ask the provider about eligibility, rent and any charges you would need to pay yourself. Receiving Universal Credit does not automatically make every room suitable or guarantee acceptance.</p>
          <nav aria-label={`Room search guides for ${city}`} className="mt-6 flex flex-wrap gap-3">
            <Link href="/guides/how-to-find-an-hmo-room" className="text-pine-dark underline">How to find an HMO room</Link>
            <Link href="/guides/hmo-room-viewing-checklist" className="text-pine-dark underline">Room viewing checklist</Link>
            <Link href="/next-steps" className="text-pine-dark underline">What happens after an enquiry</Link>
            {slug === "birmingham" ? <Link href="/hmo-rooms-birmingham" className="text-pine-dark underline">HMO rooms in Birmingham</Link> : null}
            {slug === "birmingham" ? <Link href="/supported-accommodation-birmingham" className="text-pine-dark underline">Supported accommodation in Birmingham</Link> : null}
          </nav>
        </section>
        <section className="mt-14 max-w-3xl">
          <h2 className="text-[28px]">Common questions</h2>
          <div className="mt-5 space-y-3">
            {faqs.map((faq) => (
              <details key={faq.question} className="card p-5">
                <summary className="cursor-pointer list-none pr-8 text-[17px] font-semibold text-ink">{faq.question}</summary>
                <p className="mt-3 text-[15px] leading-relaxed text-ink-soft">{faq.answer}</p>
              </details>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
