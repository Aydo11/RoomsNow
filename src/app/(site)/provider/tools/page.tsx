import Link from "next/link";
import { requireFileAssurance } from "@/lib/file-assurance/access";
import { DashboardShell } from "@/components/dashboard-shell";
import { ToolTabs } from "@/components/tool-tabs";
import { londonDay } from "@/lib/file-assurance/execute";
import { freeText } from "@/lib/file-assurance/credits";
import { ROADMAP_PRICE } from "@/lib/file-assurance/roadmap";
import { FORM_FILL_PRICE } from "@/lib/file-assurance/form-fill";
import { DOC_TOOLS } from "@/lib/file-assurance/doc-tools";
import { TOOL_GUIDES } from "@/lib/tool-guides";
import { ToolDemo } from "@/components/tool-intro";
import { faNav } from "../file-assurance/nav";

const DOC_ICON: Record<string, React.ReactNode> = {
  referral: <path d="M9 11l2 2 4-4M4 4h16v12H8l-4 4z" />,
  evidence: <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4" />,
  incident: <path d="M12 3l9 16H3zM12 10v4M12 17h.01" />,
  "move-on": <path d="M3 11l9-7 9 7M5 10v10h5v-6h4v6h5V10M17 4l3 3" />,
  policies: <path d="M5 4h11l3 3v13H5zM9 9h6M9 13h6M9 17h3" />,
};

export const metadata = { title: "Tools & audit", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Tools & audit: the machines a provider's team uses on their records, in one place. */
export default async function ToolsPage() {
  const fa = await requireFileAssurance("WORKER", "/provider/tools");
  const [nav, wallet] = await Promise.all([faNav(fa), fa.store.credits(londonDay())]);
  const manager = fa.role !== "WORKER";
  const credits = fa.siteAdmin ? "Admin: not charged" : `${wallet.balance} credits · ${freeText(wallet.freeLeft)}`;
  const tools = [
    {
      name: "File Audit",
      tag: "Audit machine",
      blurb: "Check support notes, risk assessments and support plans the way a council or Housing Benefit reviewer would. Get a rating for every resident and an action plan for each worker.",
      price: "2 free checks a day, then priced by your files",
      key: "file-audit",
      href: "/provider/file-assurance",
      guide: "/provider/file-assurance/guide",
      cta: "Open the audit machine",
      icon: <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 14l2 2 4-4" />,
    },
    {
      name: "Support Roadmap",
      tag: "Roadmap machine",
      blurb: "Turn a resident's risk assessment and support plan into weekly session guides: what to do, what to say, what to watch for, and a session note that passes File Audit.",
      price: `${ROADMAP_PRICE.NEW} credits a roadmap, ${ROADMAP_PRICE.UPDATE} to update`,
      key: "roadmap",
      href: "/provider/tools/roadmap",
      cta: "Open the roadmap machine",
      icon: <path d="M4 20c4-1 4-6 8-7s4-6 8-7M4 20h3M17 6h3M9 13h.01M15 9h.01" />,
    },
    {
      name: "Form Filler",
      tag: "Form machine",
      blurb: "Upload one of your own blank Word forms (needs assessment, risk assessment, licence, warning letter) and the resident's documents. Get the same form back filled in, ready to check and sign.",
      price: `${FORM_FILL_PRICE} credits a form`,
      key: "forms",
      href: "/provider/tools/forms",
      cta: "Open the form filler",
      icon: <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h4" />,
    },
    ...DOC_TOOLS.map((t) => ({
      name: t.name,
      tag: t.tag,
      blurb: t.blurb,
      price: `${t.price} credits a ${t.slug === "policies" ? "check" : t.slug === "incident" ? "report" : "resident"}`,
      key: t.slug,
      href: `/provider/tools/${t.slug}`,
      cta: `Open the ${t.tag.toLowerCase()}`,
      icon: DOC_ICON[t.slug],
    })),
  ];
  const whose = fa.kind === "team" ? ` Using ${fa.companyName}'s credits.` : "";
  return (
    <DashboardShell title="Tools & audit" subtitle={`Tools for your team's records. Nothing about residents is kept. ${credits}.${whose}`} nav={nav} active="/provider/tools">
      <ToolTabs active="/provider/tools" />
      <ol className="tool-rise mb-5 grid gap-3 sm:grid-cols-3" aria-label="How every tool works">
        {[
          ["📄", "Upload", "Drop in your own documents and forms. Scans are read too."],
          ["🔒", "AI reads, safely", "Names and addresses are taken out first. Nothing about residents is kept."],
          ["✅", "Check and use", "Edit the result, then download, copy or print it."],
        ].map(([icon, title, text], i) => (
          <li key={title} className="flex items-start gap-3 rounded-card border border-line bg-paper-card p-4">
            <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-pine-light text-[19px]">{icon}</span>
            <span>
              <span className="block text-[14.5px] font-semibold text-ink">{i + 1}. {title}</span>
              <span className="block text-[13px] text-ink-soft">{text}</span>
            </span>
          </li>
        ))}
      </ol>
      <div className="grid gap-5 md:grid-cols-2">
        {tools.map((t, i) => (
          <section key={t.name} style={{ animationDelay: `${i * 60}ms` }} className="tool-rise card flex flex-col overflow-hidden border-ink/15">
            <div className="flex items-center gap-3 bg-[#23303f] p-4 text-white">
              <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-card bg-[#ffc857] text-[#1d2633]">
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{t.icon}</svg>
              </span>
              <div>
                <p className="text-[11.5px] font-bold uppercase tracking-[0.08em] text-[#7cf2a5]">{t.tag}</p>
                <h2 className="text-[19px] font-semibold text-white">{t.name}</h2>
              </div>
            </div>
            <div className="flex flex-1 flex-col gap-3 p-4">
              <ToolDemo demo={TOOL_GUIDES[t.key].demo} compact />
              <p className="text-[14.5px] text-ink-soft">{t.blurb}</p>
              <p className="flex flex-wrap gap-2 text-[12.5px] font-semibold">
                <span className="rounded-pill bg-[#ffc857]/25 px-2.5 py-0.5 text-ink">◎ {t.price}</span>
                <span className="rounded-pill bg-pine-light px-2.5 py-0.5 text-pine-dark">⏱ {TOOL_GUIDES[t.key].time}</span>
              </p>
              <div className="mt-auto flex flex-wrap items-center gap-3">
                <Link href={t.href} className="btn-primary w-fit">{t.cta}</Link>
                <Link href={"guide" in t && t.guide ? t.guide : `${t.href}#guide`} className="text-[14px] font-semibold text-pine-dark hover:underline">📘 Guide</Link>
              </div>
            </div>
          </section>
        ))}
      </div>
      {manager ? (
        <p className="mt-5 text-[13.5px] text-ink-soft">
          All tools use your File Audit credits. <Link href="/provider/file-assurance/credits" className="font-semibold text-pine-dark hover:underline">Buy credits</Link>
          {fa.kind === "provider" && <> · <Link href="/provider/settings#team" className="font-semibold text-pine-dark hover:underline">Invite support workers</Link> to use them on your credits</>}
        </p>
      ) : (
        <p className="mt-5 text-[13.5px] text-ink-soft">All tools use {fa.companyName}&apos;s credits. Ask a manager to top up if they run out.</p>
      )}
    </DashboardShell>
  );
}
