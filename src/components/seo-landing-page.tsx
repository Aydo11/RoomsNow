import type { ReactNode } from "react";
import Link from "next/link";
import { JsonLd, absoluteUrl } from "@/lib/seo";
import { HeroStreet, type StreetPill } from "./hero-street";

export type LandingPageContent = {
  path: string;
  eyebrow: string;
  title: string;
  introduction: string;
  sections: Array<{ heading: string; paragraphs: string[] }>;
  highlights: Array<{ heading: string; body: string }>;
  faqs: Array<{ question: string; answer: string }>;
  primaryCta: { label: string; href: string };
  secondaryCta: { label: string; href: string };
  relatedLinks?: Array<{ label: string; href: string }>;
  resources?: Array<{ label: string; href: string }>;
};

/** `street` adds the animated lit-window street under the hero, with its own pop-up labels. */
/** `children` render under the hero, before the highlights: live rooms, urgent help. */
export function SeoLandingPage({ content, street, children }: { content: LandingPageContent; street?: StreetPill[]; children?: ReactNode }) {
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: content.faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: { "@type": "Answer", text: faq.answer },
    })),
  };

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl("/") },
      { "@type": "ListItem", position: 2, name: content.title, item: absoluteUrl(content.path) },
    ],
  };

  return (
    <>
      <JsonLd data={[faqSchema, breadcrumbSchema]} />
      <section className="surface-home relative overflow-hidden border-b border-line">
        <div className={street ? "shell pb-4 pt-14 sm:pt-20" : "shell py-14 sm:py-20"}>
          <span className="eyebrow">{content.eyebrow}</span>
          <h1 className="mt-5 max-w-[19ch] text-[40px] font-bold leading-[1.08] sm:text-[54px]">{content.title}</h1>
          <p className="mt-5 max-w-[68ch] text-[18px] leading-relaxed text-ink-soft">{content.introduction}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href={content.primaryCta.href} className="btn-primary">{content.primaryCta.label}</Link>
            <Link href={content.secondaryCta.href} className="btn-secondary">{content.secondaryCta.label}</Link>
          </div>
        </div>
        {street && <HeroStreet className="hero-street-compact" pills={street} />}
      </section>

      <div className="shell py-12 sm:py-16">
        {children ? <div className="mb-14 space-y-10">{children}</div> : null}
        <section className="grid gap-4 md:grid-cols-3" aria-label="Key benefits">
          {content.highlights.map((item) => (
            <article key={item.heading} className="card border-t-4 border-t-pine p-6">
              <h2 className="text-[20px]">{item.heading}</h2>
              <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">{item.body}</p>
            </article>
          ))}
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
                <details key={faq.question} className="card group p-5">
                  <summary className="cursor-pointer list-none pr-8 text-[17px] font-semibold text-ink">{faq.question}</summary>
                  <p className="mt-3 text-[15px] leading-relaxed text-ink-soft">{faq.answer}</p>
                </details>
              ))}
            </div>
          </section>

          {content.relatedLinks?.length ? (
            <nav aria-label="Related accommodation searches">
              <h2 className="text-[28px]">Related accommodation searches</h2>
              <div className="mt-4 flex flex-wrap gap-2">
                {content.relatedLinks.map((link) => (
                  <Link key={link.href} href={link.href} className="chip hover:border-pine hover:text-pine-dark">
                    {link.label}
                  </Link>
                ))}
              </div>
            </nav>
          ) : null}

          {content.resources?.length ? (
            <aside className="rounded-card border border-line bg-pine-light/25 p-5" aria-label="Official guidance">
              <h2 className="text-[20px]">Official guidance</h2>
              <ul className="mt-3 space-y-2 text-[14px]">
                {content.resources.map((resource) => (
                  <li key={resource.href}>
                    <a href={resource.href} target="_blank" rel="noreferrer" className="font-semibold text-pine-dark hover:underline">
                      {resource.label} <span aria-hidden="true">↗</span>
                    </a>
                  </li>
                ))}
              </ul>
            </aside>
          ) : null}
        </div>
      </div>
    </>
  );
}
