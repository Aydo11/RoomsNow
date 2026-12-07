import { notFound } from "next/navigation";
import { requireFileAssurance } from "@/lib/file-assurance/access";
import { DashboardShell } from "@/components/dashboard-shell";
import { ToolTabs } from "@/components/tool-tabs";
import { ToolIntro } from "@/components/tool-intro";
import { TOOL_GUIDES } from "@/lib/tool-guides";
import { DocToolForm } from "@/components/doc-tool";
import { aiEnabled } from "@/lib/file-assurance/ai";
import { londonDay } from "@/lib/file-assurance/execute";
import { docTool } from "@/lib/file-assurance/doc-tools";
import { faNav } from "../../file-assurance/nav";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ tool: string }> }) {
  return { title: docTool((await params).tool)?.name ?? "Tools & audit", robots: { index: false } };
}

/** Referral Checker, Support Evidence Pack, Incident Report Writer, Move-on Readiness, Policy Pack Checker. */
export default async function DocToolPage({ params }: { params: Promise<{ tool: string }> }) {
  const found = docTool((await params).tool);
  if (!found) notFound();
  const { task: _task, ...tool } = found;
  const href = `/provider/tools/${tool.slug}`;
  const fa = await requireFileAssurance("WORKER", href);
  const [nav, wallet] = await Promise.all([faNav(fa), fa.store.credits(londonDay())]);
  return (
    <DashboardShell title={tool.name} subtitle={tool.blurb} nav={nav} active={href}>
      <ToolTabs active={href} />
      <ToolIntro guide={TOOL_GUIDES[tool.slug]} price={`${tool.price} credits a run`} />
      {!aiEnabled() && <p className="mb-5 rounded-card border border-line p-3 text-[13.5px] text-ink-soft">{tool.name} isn&apos;t available yet: an Anthropic API key needs adding to the server.</p>}
      <section className="mb-5 rounded-card border border-line bg-paper-sunk/60 p-4 text-[13.5px] leading-relaxed text-ink-soft print:hidden">
        <p className="font-semibold text-ink">Nothing {tool.resident ? "about the resident " : ""}is saved.</p>
        <p className="mt-1">Documents are virus-scanned, read in memory and deleted straight away.{tool.resident && " The resident's name and address are taken out before the text goes to our AI supplier, Anthropic, and put back here."} Anthropic doesn&apos;t use it to train its models. The report stays on this page until you copy or print it.</p>
        <p className="mt-1">AI can be wrong, and this isn&apos;t legal, medical or benefits advice. Check every point against the documents before you rely on it.</p>
      </section>
      <DocToolForm tool={tool} balance={fa.siteAdmin ? null : wallet.balance} />
    </DashboardShell>
  );
}
