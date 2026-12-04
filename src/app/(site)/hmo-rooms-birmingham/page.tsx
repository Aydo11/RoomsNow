import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { ListingCard } from "@/components/listing-card";
import { hmoRoomsBirminghamContent as content } from "@/lib/seo-content";
import { JsonLd, absoluteUrl, pageMetadata } from "@/lib/seo";
import { money } from "@/lib/format";
import { loadAreaPage } from "@/server/area-pages";

export const dynamic = "force-dynamic";

const PATH = content.path;
const SEARCH = "/search?where=Birmingham&type=SHARED_ACCOMMODATION";
const loadBirminghamRooms = cache(() => loadAreaPage("birmingham", undefined, {
  accommodationType: "SHARED_ACCOMMODATION",
  availableOnly: true,
}));

/** Birmingham's own HMO rules, so the page says something no other city page can. */
const BIRMINGHAM_RULES = [
  {
    heading: "Licensing covers small HMOs too",
    body: "Ask the provider whether the property needs an HMO licence and request its details. Check the current scheme and licence information directly with Birmingham City Council; a shared-room advert is not proof of licensing or property standards.",
  },
  {
    heading: "Planning permission for new HMOs",
    body: "Planning permission and HMO licensing are separate checks. Ask the provider about the property's planning status and consult the council's current guidance if you need to confirm the requirements.",
  },
  {
    heading: "Supported and exempt accommodation",
    body: "Some shared homes offer support and may use a supported housing funding arrangement. Ask what support is provided, whether the advertised amount is rent or a personal service charge, and what you would need to pay. Benefit entitlement and provider acceptance must be confirmed individually.",
  },
];

const RESOURCES = [
  { label: "Birmingham City Council: additional HMO licensing", href: "https://www.birmingham.gov.uk/additionallicence" },
  { label: "Birmingham City Council: supported exempt accommodation", href: "https://www.birmingham.gov.uk/info/20006/housing/2333/supported_exempt_accommodation" },
];

export async function generateMetadata(): Promise<Metadata> {
  const stats = (await loadBirminghamRooms().catch(() => null))?.stats;
  return pageMetadata({
    // Live count in the title: searchers click "116 available now" over a generic listing.
    title: stats?.roomsFree ? `HMO Rooms to Rent in Birmingham – ${stats.roomsFree} Available Now` : "HMO Rooms to Rent in Birmingham",
    description: stats?.adverts
      ? `${stats.roomsFree} HMO and shared rooms available in Birmingham from ${stats.providers} providers. ${stats.housingBenefit} adverts accept Housing Benefit. Compare areas and costs, then enquire directly.`
      : "Browse HMO and shared rooms in Birmingham. Compare areas, advertised costs and provider requirements, then enquire directly.",
    path: PATH,
  });
}

export default async function HmoRoomsBirminghamPage() {
  const data = await loadBirminghamRooms().catch(() => null);
  const stats = data?.stats;
  const listings = data?.listings.slice(0, 9) ?? [];
  const areas = data?.neighbourhoods.slice(0, 18) ?? [];
  const providers = [...new Map((data?.listings ?? []).map((listing) => [listing.company.id, listing.company])).values()];
  const url = absoluteUrl(PATH);

  return (
    <>
      <JsonLd
        data={[
          {
            "@context": "https://schema.org",
            "@type": "CollectionPage",
            name: "HMO rooms to rent in Birmingham",
            url,
            description: stats?.adverts ? `${stats.roomsFree} shared rooms listed as available in Birmingham.` : content.introduction,
            ...(listings.length
              ? {
                  mainEntity: {
                    "@type": "ItemList",
                    itemListElement: listings.map((listing, index) => ({
                      "@type": "ListItem",
                      position: index + 1,
                      url: absoluteUrl(`/listings/${listing.id}`),
                      name: listing.title,
                    })),
                  },
                }
              : {}),
          },
          {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl("/") },
              { "@type": "ListItem", position: 2, name: "HMO rooms", item: absoluteUrl("/hmo-rooms") },
              { "@type": "ListItem", position: 3, name: "Birmingham", item: url },
            ],
          },
          {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: content.faqs.map((faq) => ({ "@type": "Question", name: faq.question, acceptedAnswer: { "@type": "Answer", text: faq.answer } })),
          },
        ]}
      />

      <section className="surface-home relative overflow-hidden border-b border-line">
        <div className="shell py-8 sm:py-10">
          <nav className="flex flex-wrap gap-1 text-[14px] text-ink-faint" aria-label="Breadcrumb">
            <Link href="/hmo-rooms" className="hover:text-ink">HMO rooms</Link>
            <span aria-hidden="true">/</span>
            <span className="text-ink-soft">Birmingham</span>
          </nav>
          <h1 className="mt-4 max-w-[20ch] text-[38px] font-bold leading-[1.08] text-balance sm:text-[52px]">HMO rooms to rent in Birmingham</h1>
          <p className="mt-5 max-w-[64ch] text-[18px] leading-relaxed text-ink-soft">
            {stats?.adverts
              ? `${stats.roomsFree} shared room${stats.roomsFree === 1 ? "" : "s"} listed as available across ${stats.adverts} live advert${stats.adverts === 1 ? "" : "s"} from ${stats.providers} Birmingham provider${stats.providers === 1 ? "" : "s"}. Compare costs, bills and area, then confirm availability with the provider.`
              : content.introduction}
          </p>
          <p className="mt-3 max-w-[68ch] text-[15px] leading-relaxed text-ink-soft">Available means the provider has marked a room as available; it does not mean accommodation is free of charge. Shared homes may include supported accommodation. Check each advert's eligibility, costs and any licensing details.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href={SEARCH} className="btn-primary">{content.primaryCta.label}</Link>
            <Link href={listings.length ? "#live-rooms" : "/rooms/birmingham"} className="btn-secondary">{listings.length ? "View available rooms below" : "Other Birmingham accommodation"}</Link>
          </div>
          <nav aria-label="Birmingham room search options" className="mt-5 flex flex-wrap gap-x-5 gap-y-3 text-[15px] font-semibold text-pine-dark">
            <Link href={`${SEARCH}&hb=1`} className="underline">Shared rooms accepting Housing Benefit</Link>
            <Link href="/supported-accommodation-birmingham" className="underline">Looking for supported accommodation?</Link>
            <Link href="/search" className="underline">Search accommodation across the UK</Link>
          </nav>
        </div>
      </section>

      <div className="shell py-12 sm:py-14">
        {stats && stats.adverts > 0 && (
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-card border border-line bg-line sm:grid-cols-4">
            <Fact label="Rooms available" value={String(stats.roomsFree)} />
            <Fact label="Areas covered" value={String(data!.neighbourhoods.length || 1)} />
            <Fact label="Accept Housing Benefit" value={`${pct(stats.housingBenefit, stats.adverts)}%`} />
            <Fact label="Advertised weekly amount" value={stats.typicalRent ? money(stats.typicalRent) : "Ask"} />
          </dl>
        )}

        {listings.length > 0 && (
          <section className="mt-12" aria-labelledby="live-rooms">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 id="live-rooms" className="text-[28px]">Available shared rooms in Birmingham</h2>
              <Link href={SEARCH} className="text-[15px] font-semibold text-pine-dark hover:underline">
                See all {stats!.adverts} adverts
              </Link>
            </div>
            <p className="mt-3 max-w-3xl text-[15px] leading-relaxed text-ink-soft">Amounts shown can represent rent or a personal charge for supported accommodation. Ask for the full cost, bills, deposit and any charges in writing before applying.</p>
            <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {listings.map((listing) => (
                <ListingCard key={listing.id} listing={{ ...listing, distanceMiles: null }} />
              ))}
            </div>
          </section>
        )}

        {!listings.length && <p className="mt-8 text-ink-soft">No shared rooms are currently marked as available here. <Link href="/rooms/birmingham" className="text-pine-dark underline">Check other Birmingham accommodation</Link> or return later.</p>}

        {areas.length > 0 && (
          <nav className="mt-14" aria-labelledby="by-area">
            <h2 id="by-area" className="text-[28px]">HMO rooms by area of Birmingham</h2>
            <p className="mt-2 text-[15px] text-ink-soft">Choose an area to search shared rooms. Compare the journey you need, shared facilities and the full weekly cost.</p>
            <ul data-reveal="stagger" className="area-board mt-5">
              {areas.map((row) => {
                const glow = Math.min(1, row.adverts / Math.max(1, areas[0]?.adverts ?? 1));
                const lit = Math.max(1, Math.round(glow * 6));
                return (
                  <li key={row.place.slug}>
                    <Link href={`/search?where=${encodeURIComponent(row.place.name)}&type=SHARED_ACCOMMODATION`} className="area-tile" style={{ ["--glow" as string]: glow.toFixed(2) }}>
                      <span className="area-tile-windows" aria-hidden="true">
                        {Array.from({ length: 6 }, (_, i) => <span key={i} className={i < lit ? "on" : undefined} />)}
                      </span>
                      <span className="area-tile-count">{row.adverts}</span>
                      <span>
                        <span className="area-tile-name block">{row.place.name}</span>
                        <span className="area-tile-meta">{row.adverts === 1 ? "advert" : "adverts"} live</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}

        {providers.length > 0 && (
          <nav className="mt-14" aria-labelledby="birmingham-providers">
            <h2 id="birmingham-providers" className="text-[28px]">Providers advertising shared rooms in Birmingham</h2>
            <p className="mt-2 text-[15px] text-ink-soft">Read each provider's profile and current adverts before making an enquiry.</p>
            <ul className="mt-4 flex flex-wrap gap-2">
              {providers.map((provider) => <li key={provider.id}><Link href={`/companies/${provider.slug}`} className="chip hover:border-pine hover:text-pine-dark">{provider.name}</Link></li>)}
            </ul>
          </nav>
        )}

        <section className="mt-14" aria-labelledby="bham-rules">
          <h2 id="bham-rules" className="text-[28px]">What&apos;s different about HMOs in Birmingham</h2>
          <div className="mt-5 grid gap-4 md:grid-cols-3">
            {BIRMINGHAM_RULES.map((rule) => (
              <article key={rule.heading} className="card p-6">
                <h3 className="text-[19px]">{rule.heading}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">{rule.body}</p>
              </article>
            ))}
          </div>
          <p className="mt-4 text-[13px] text-ink-faint">Rules change. Check current requirements with Birmingham City Council before you sign anything.</p>
        </section>

        <div className="mx-auto mt-14 max-w-3xl space-y-10">
          {content.sections.map((section) => (
            <section key={section.heading}>
              <h2 className="text-[28px]">{section.heading}</h2>
              <div className="mt-3 space-y-4 text-[16px] leading-7 text-ink-soft">
                {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
              </div>
            </section>
          ))}

          <section>
            <h2 className="text-[28px]">Frequently asked questions</h2>
            <div className="mt-5 space-y-3">
              {content.faqs.map((faq) => (
                <details key={faq.question} className="card p-5">
                  <summary className="cursor-pointer list-none pr-8 text-[17px] font-semibold text-ink">{faq.question}</summary>
                  <p className="mt-3 text-[15px] leading-relaxed text-ink-soft">{faq.answer}</p>
                </details>
              ))}
            </div>
          </section>

          <nav aria-label="Related accommodation searches">
            <h2 className="text-[28px]">Related searches</h2>
            <div className="mt-4 flex flex-wrap gap-2">
              {[...(content.relatedLinks ?? []), { label: "Supported housing by area of Birmingham", href: "/supported-housing/birmingham" }, { label: "Temporary accommodation in Birmingham", href: "/temporary-accommodation-birmingham" }].map((link) => (
                <Link key={link.href} href={link.href} className="chip hover:border-pine hover:text-pine-dark">{link.label}</Link>
              ))}
            </div>
          </nav>

          <aside className="rounded-card border border-line bg-pine-light/25 p-5" aria-label="Official guidance">
            <h2 className="text-[20px]">Official guidance</h2>
            <ul className="mt-3 space-y-2 text-[14px]">
              {RESOURCES.map((resource) => (
                <li key={resource.href}>
                  <a href={resource.href} target="_blank" rel="noreferrer" className="font-semibold text-pine-dark hover:underline">
                    {resource.label} <span aria-hidden="true">↗</span>
                  </a>
                </li>
              ))}
            </ul>
          </aside>
        </div>
      </div>
    </>
  );
}

const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-white px-4 py-4">
      <dt className="text-[12.5px] text-ink-faint">{label}</dt>
      <dd className="mt-1 text-[20px] font-semibold tabular-nums text-ink">{value}</dd>
    </div>
  );
}
