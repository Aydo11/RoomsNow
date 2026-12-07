import Link from "next/link";
import { pageMetadata } from "@/lib/seo";
import { FREE_DAILY } from "@/lib/file-assurance/credits";
import { ROADMAP_PRICE } from "@/lib/file-assurance/roadmap";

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

const workTools = [
  { href: "/provider/file-assurance", tag: "Audit machine", title: "File Audit", description: "Check support notes, risk assessments and support plans the way a council or Housing Benefit reviewer would. Get a rating for each resident and an action plan for each worker.", price: `${FREE_DAILY.OVERSIGHT} free checks a day, then priced by your files`, action: "Try it free" },
  { href: "/provider/tools/roadmap", tag: "Roadmap machine", title: "Support Roadmap", description: "Turn a resident's risk assessment and support plan into weekly session guides: what to do, what to say, what to watch for, and a session note that passes File Audit.", price: `From ${ROADMAP_PRICE[4]} credits a roadmap`, action: "Build a roadmap" },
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
        <section aria-labelledby="work-tools" className="mb-12">
          <p className="text-[12px] font-semibold uppercase tracking-wide text-pine-dark">For support work</p>
          <h2 id="work-tools" className="mt-2 text-[28px] leading-tight">Tools for support workers and providers</h2>
          <p className="mt-2 max-w-[70ch] text-[15.5px] leading-relaxed text-ink-soft">Open to anyone who writes support records: providers, support workers, managers, case workers and independent consultants. Sign in, and use your own credits or your organisation&apos;s. Nothing about residents is kept.</p>
          <div className="mt-5 grid gap-5 md:grid-cols-2">
            {workTools.map((t) => (
              <Link key={t.title} href={t.href} className="card interactive-card group flex flex-col overflow-hidden border-ink/15">
                <span className="bg-[#23303f] px-6 py-4 text-white">
                  <span className="block text-[11.5px] font-bold uppercase tracking-[0.08em] text-[#7cf2a5]">{t.tag}</span>
                  <span className="mt-1 block text-[22px] font-semibold">{t.title}</span>
                </span>
                <span className="flex flex-1 flex-col p-6">
                  <span className="text-[15px] leading-relaxed text-ink-soft">{t.description}</span>
                  <span className="mt-3 text-[13px] font-semibold text-ink-faint">{t.price}</span>
                  <span className="mt-auto pt-5 text-[14px] font-semibold text-pine-dark">{t.action} <span aria-hidden="true">→</span></span>
                </span>
              </Link>
            ))}
          </div>
          <p className="mt-4 text-[13.5px] text-ink-soft">Run a provider? <Link href="/provider/settings#team" className="font-semibold text-pine-dark underline">Invite your support workers</Link> so they use the tools on your credits, with no access to your adverts or billing.</p>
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
