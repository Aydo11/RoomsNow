import Link from "next/link";
import { pageMetadata } from "@/lib/seo";
import { TOOLS, TOOL_CATEGORIES, toolsIn } from "@/lib/file-assurance/tool-catalog";
import { CATEGORY_TONE, ToolGlyph } from "@/components/tool-tabs";

export const metadata = pageMetadata({
  title: "Housing Tools, Rent Calculator & Area Guides",
  description: "Use RoomsNow's housing tools: audit support notes and risk assessments, turn support plans into weekly session guides, compare rent against LHA limits and explore Birmingham neighbourhoods.",
  path: "/tools",
});

const tools = [
  { href: "/void-cost-calculator", tag: "For providers", symbol: "£", title: "Void cost calculator", description: "See what your empty rooms cost you each month in lost rent and bills, then list them free.", action: "Work it out" },
  { href: "/housing-benefit-calculator", tag: "Rent planning", symbol: "£", title: "Housing Benefit / LHA calculator", description: "Compare your private rent with the official LHA cap and see the possible rent gap. This is not a full benefit entitlement calculation.", action: "Open calculator" },
  { href: "/eligibility", tag: "Find accommodation", symbol: "✓", title: "Accommodation matching check", description: "Answer a few questions about location, age, support and funding to explore rooms that may suit you. Providers still confirm eligibility and suitability.", action: "Start the check" },
  { href: "/areas/birmingham", tag: "Local knowledge", symbol: "⌂", title: "Birmingham neighbourhood guides", description: "Explore Erdington, Handsworth, Aston, Sutton Coldfield, Small Heath and more: transport, GP finders, food support and available rooms in each area.", action: "Explore neighbourhoods" },
  { href: "/guides", tag: "Practical guidance", symbol: "≡", title: "Housing and referral guides", description: "Step-by-step help with finding an HMO room, preparing for a viewing and making a supported accommodation referral. Save guides as PDF for later.", action: "Browse guides" },
  { href: "/support-services", tag: "Help and support", symbol: "♡", title: "Support services directory", description: "Find housing advice, mental-health support, community services and crisis helplines. Check each organisation's eligibility and opening hours.", action: "Find support" },
];

export default function ToolsPage() {
  return (
    <>
      <section className="surface-home border-b border-line">
        <div className="shell py-12 sm:py-16">
          <span className="eyebrow">ROOMSNOW TOOLS</span>
          <h1 className="mt-4 max-w-[20ch] text-[36px] leading-tight sm:text-[48px]">Useful tools for your next move</h1>
          <p className="mt-4 max-w-[65ch] text-[17px] leading-relaxed text-ink-soft">Plan your rent, get to know an area and prepare for accommodation enquiries or referrals. These tools and guides are free to explore, with no account needed.</p>
        </div>
      </section>
      <div className="shell py-10 sm:py-14">
        <section aria-labelledby="work-tools" className="mb-14 overflow-hidden rounded-[20px] bg-[#1b2a44] text-white shadow-float">
          <div className="relative p-6 sm:p-9">
            <span aria-hidden="true" className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full border-[28px] border-[#8fd0ff]/10" />
            <p className="relative text-[12px] font-bold uppercase tracking-[0.08em] text-[#8fd0ff]">For support work · Tools &amp; audit</p>
            <h2 id="work-tools" className="relative mt-2 max-w-[24ch] text-[28px] leading-tight text-white sm:text-[34px]">{TOOLS.length} tools for support workers and providers</h2>
            <p className="relative mt-3 max-w-[68ch] text-[15.5px] leading-relaxed text-white/75">For anyone who writes support records: providers, support workers, managers, case workers and independent consultants. Sign in, and use your own credits or your organisation&apos;s. Nothing about residents is kept.</p>
            <div className="relative mt-6 flex flex-wrap gap-3">
              <Link href="/provider/tools" className="btn-primary buy-btn">Open Tools &amp; audit</Link>
              <Link href="/provider/file-assurance" className="inline-flex min-h-11 items-center rounded-pill border border-white/30 px-4 text-[14px] font-semibold text-white hover:bg-white/10">Try File Audit free</Link>
            </div>
          </div>
          <div className="grid gap-px bg-white/10 md:grid-cols-3">
            {TOOL_CATEGORIES.map((c) => (
              <div key={c.id} className="bg-[#1b2a44] p-6">
                <p className={`text-[12px] font-bold uppercase tracking-[0.08em] ${CATEGORY_TONE[c.id].text}`}>{c.name}</p>
                <p className="mt-1 text-[13.5px] text-white/65">{c.blurb}</p>
                <ul className="mt-4 space-y-1">
                  {toolsIn(c.id).map((t) => (
                    <li key={t.href}>
                      <Link href={t.href} className="group -mx-2 flex items-center gap-3 rounded-[12px] p-2 hover:bg-white/8">
                        <span aria-hidden="true" className={`grid h-9 w-9 shrink-0 place-items-center rounded-[10px] ${CATEGORY_TONE[c.id].tile}`}><ToolGlyph d={t.icon} className="h-5 w-5" /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[15px] font-semibold text-white">{t.name}</span>
                          <span className="block text-[12.5px] text-white/60">{t.price}</span>
                        </span>
                        <span aria-hidden="true" className="text-white/50 transition-transform group-hover:translate-x-0.5 group-hover:text-white">→</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className="border-t border-white/10 px-6 py-4 text-[13.5px] text-white/70 sm:px-9">Run a provider? <Link href="/provider/settings#team" className="font-semibold text-white underline">Invite your support workers</Link> so they use the tools on your credits, with no access to your adverts or billing.</p>
        </section>
        <h2 className="mb-5 text-[28px] leading-tight">Free housing tools</h2>
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {tools.map((tool) => (
            <Link key={tool.href} href={tool.href} className="card interactive-card group flex flex-col p-6 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-pine">
              <span aria-hidden="true" className="mb-5 grid h-12 w-12 place-items-center rounded-card bg-pine-light text-[26px] font-semibold text-pine-dark">{tool.symbol}</span>
              <p className="text-[12px] font-semibold uppercase tracking-wide text-pine-dark">{tool.tag}</p>
              <h2 className="mt-2 text-[23px] leading-tight group-hover:text-pine-dark">{tool.title}</h2>
              <p className="mt-3 text-[15px] leading-relaxed text-ink-soft">{tool.description}</p>
              <span className="mt-auto pt-6 text-[14px] font-semibold text-pine-dark">{tool.action} <span aria-hidden="true">→</span></span>
            </Link>
          ))}
        </div>
        <aside className="mt-8 rounded-card border border-line bg-paper-sunk p-5 text-[14px] leading-relaxed text-ink-soft">Tools provide guidance, not a housing offer or a benefit decision. Confirm room availability and support arrangements with the provider, and benefit entitlement with the relevant authority. If you are in immediate danger, call 999.</aside>
      </div>
    </>
  );
}
