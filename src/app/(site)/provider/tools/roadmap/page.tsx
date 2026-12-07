import { requireFileAssurance } from "@/lib/file-assurance/access";
import { DashboardShell } from "@/components/dashboard-shell";
import { ToolTabs } from "@/components/tool-tabs";
import { ToolIntro } from "@/components/tool-intro";
import { TOOL_GUIDES } from "@/lib/tool-guides";
import { SupportRoadmap } from "@/components/support-roadmap";
import { aiEnabled } from "@/lib/file-assurance/ai";
import { londonDay } from "@/lib/file-assurance/execute";
import { ROADMAP_PRICE } from "@/lib/file-assurance/roadmap";
import { faNav } from "../../file-assurance/nav";

export const metadata = { title: "Support Roadmap", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function SupportRoadmapPage() {
  const fa = await requireFileAssurance("WORKER", "/provider/tools/roadmap");
  const [nav, wallet] = await Promise.all([faNav(fa), fa.store.credits(londonDay())]);
  return (
    <DashboardShell title="Support Roadmap" subtitle="Turn a resident's risk assessment and support plan into practical weekly sessions: what to do, what to say and what to watch for." nav={nav} active="/provider/tools/roadmap">
      <ToolTabs active="/provider/tools/roadmap" />
      <ToolIntro guide={TOOL_GUIDES["roadmap"]} price={`${ROADMAP_PRICE.NEW} credits a roadmap, ${ROADMAP_PRICE.UPDATE} to update`} />
      {!aiEnabled() && <p className="mb-5 rounded-card border border-line p-3 text-[13.5px] text-ink-soft">Support Roadmap isn&apos;t available yet: an Anthropic API key needs adding to the server.</p>}
      <section className="mb-5 rounded-card border border-line bg-paper-sunk/60 p-4 text-[13.5px] leading-relaxed text-ink-soft">
        <p className="font-semibold text-ink">Nothing about the resident is saved.</p>
        <p className="mt-1">Documents are virus-scanned, read in memory and deleted straight away. The name and address are removed before the text goes to our AI supplier, Anthropic, which doesn&apos;t use it to train its models. No resident record is created. The roadmap stays on this page until you download it.</p>
        <p className="mt-1">The guidance is a set of suggestions to agree with the resident. It isn&apos;t medical, legal or benefits advice, and AI can be wrong: check every risk control against the original risk assessment.</p>
      </section>
      <SupportRoadmap prices={ROADMAP_PRICE} balance={fa.siteAdmin ? null : wallet.balance} worker={`${fa.user.firstName} ${fa.user.lastName}`.trim()} />
    </DashboardShell>
  );
}
