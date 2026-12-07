import Link from "next/link";
import { requireFileAssurance } from "@/lib/file-assurance/access";
import { DashboardShell } from "@/components/dashboard-shell";
import { CATEGORY_TONE, ToolGlyph, ToolTabs } from "@/components/tool-tabs";
import { londonDay } from "@/lib/file-assurance/execute";
import { freeText } from "@/lib/file-assurance/credits";
import { TOOLS, TOOL_CATEGORIES, toolsIn } from "@/lib/file-assurance/tool-catalog";
import { TOOL_GUIDES } from "@/lib/tool-guides";
import { ToolDemo } from "@/components/tool-intro";
import { faNav } from "../file-assurance/nav";

/** The guide and demo for a catalogue entry: File Audit, or the last part of the tool's address. */
const guideFor = (href: string) => TOOL_GUIDES[href === "/provider/file-assurance" ? "file-audit" : href.split("/").at(-1)!];

export const metadata = { title: "Tools & audit", robots: { index: false } };
export const dynamic = "force-dynamic";

const STEPS = [
  { n: "1", title: "Pick a tool", text: "Choose the job: check, write or plan." },
  { n: "2", title: "Drop in the documents", text: "Virus-scanned, read in memory, then deleted." },
  { n: "3", title: "Check and use it", text: "Copy, print or download the result." },
];

/** Tools & audit: the machines a provider's team uses on their records, in one place. */
export default async function ToolsPage() {
  const fa = await requireFileAssurance("WORKER", "/provider/tools");
  const [nav, wallet] = await Promise.all([faNav(fa), fa.store.credits(londonDay())]);
  const manager = fa.role !== "WORKER";
  return (
    <DashboardShell title="Tools & audit" subtitle={`${TOOLS.length} tools for your team's records. Nothing about residents is kept.`} nav={nav} active="/provider/tools">
      <ToolTabs active="/provider/tools" />

      <section aria-label="Credits" className="relative overflow-hidden rounded-card bg-[#1b2a44] p-5 text-white shadow-float sm:p-6">
        <span aria-hidden="true" className="pointer-events-none absolute -right-14 -top-20 h-44 w-44 rounded-full border-[18px] border-[#8fd0ff]/15" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11.5px] font-bold uppercase tracking-[0.08em] text-[#8fd0ff]">{fa.kind === "team" ? `${fa.companyName}'s credits` : "Your credits"}</p>
            <p className="mt-1 font-display text-[34px] leading-none sm:text-[40px]">{fa.siteAdmin ? "Unlimited" : wallet.balance}</p>
            <p className="mt-2 text-[13.5px] text-white/75">{fa.siteAdmin ? "Admin: not charged" : freeText(wallet.freeLeft)} · every tool uses the same credits</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {manager && !fa.siteAdmin && <Link href="/provider/file-assurance/credits" className="btn-primary buy-btn">Buy credits</Link>}
            {manager && fa.kind === "provider" && <Link href="/provider/settings#team" className="inline-flex min-h-11 items-center rounded-pill border border-white/30 px-4 text-[14px] font-semibold text-white hover:bg-white/10">Invite support workers</Link>}
            {!manager && <p className="max-w-[32ch] text-[13px] text-white/75">Ask a manager at {fa.companyName} to top up if they run out.</p>}
          </div>
        </div>
        <ol className="relative mt-5 grid gap-3 border-t border-white/15 pt-4 sm:grid-cols-3">
          {STEPS.map((s) => (
            <li key={s.n} className="flex gap-3">
              <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/15 text-[13px] font-bold">{s.n}</span>
              <span className="text-[13.5px] leading-snug"><strong className="block">{s.title}</strong><span className="text-white/70">{s.text}</span></span>
            </li>
          ))}
        </ol>
      </section>

      {TOOL_CATEGORIES.map((c) => (
        <section key={c.id} aria-labelledby={`cat-${c.id}`} className="mt-9">
          <div className="mb-3 flex items-center gap-2.5">
            <span aria-hidden="true" className={`h-3 w-3 rounded-full ${CATEGORY_TONE[c.id].tile.split(" ")[0]}`} />
            <h2 id={`cat-${c.id}`} className="text-[20px] leading-tight">{c.name}</h2>
          </div>
          <p className="-mt-1 mb-4 text-[14px] text-ink-soft">{c.blurb}</p>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {toolsIn(c.id).map((t) => (
              <Link key={t.href} href={t.href} className="card interactive-card group flex flex-col p-5 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-pine">
                <span className="flex items-center gap-3">
                  <span aria-hidden="true" className={`grid h-11 w-11 shrink-0 place-items-center rounded-[12px] ${CATEGORY_TONE[c.id].tile}`}>
                    <ToolGlyph d={t.icon} className="h-6 w-6" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[11.5px] font-bold uppercase tracking-[0.08em] text-ink-faint">{t.tag}</span>
                    <span className="block text-[18px] font-semibold leading-tight text-ink group-hover:text-pine-dark">{t.name}</span>
                  </span>
                </span>
                <span className="mt-4 block"><ToolDemo demo={guideFor(t.href).demo} compact /></span>
                <span className="mt-3 text-[14px] leading-relaxed text-ink-soft">{t.blurb}</span>
                <span className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4">
                  <span className="flex flex-wrap gap-1.5">
                    <span className="rounded-pill bg-paper-sunk px-2.5 py-1 text-[12px] font-semibold text-ink-soft">{t.price}</span>
                    <span className="rounded-pill bg-pine-light px-2.5 py-1 text-[12px] font-semibold text-pine-dark">⏱ {guideFor(t.href).time}</span>
                  </span>
                  <span className="text-[14px] font-semibold text-pine-dark">Open <span aria-hidden="true" className="inline-block transition-transform group-hover:translate-x-0.5">→</span></span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </DashboardShell>
  );
}
