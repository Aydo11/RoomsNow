import Link from "next/link";
import { requireFileAssurance } from "@/lib/file-assurance/access";
import type { RunResult } from "@/lib/file-assurance/run";
import { DashboardShell, DataTable, StatCard } from "@/components/dashboard-shell";
import { FormError, FormSuccess, SubmitButton } from "@/components/ui";
import { checkInboxNowAction, enableAiReadingAction } from "@/server/actions/file-assurance";
import { aiEnabled } from "@/lib/file-assurance/ai";
import { AuditMachine } from "@/components/file-assurance-machine";
import { londonDay } from "@/lib/file-assurance/execute";
import { AI_NOTE, FaPrivacyNote, FaTabs, Pill } from "@/components/file-assurance-ui";
import { freeText } from "@/lib/file-assurance/credits";
import { shortDate } from "@/lib/format";
import { faNav } from "./nav";
import { ToolTabs } from "@/components/tool-tabs";
import { ToolIntro } from "@/components/tool-intro";
import { TOOL_GUIDES } from "@/lib/tool-guides";

export const metadata = { title: "File Audit", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function FileAssurancePage({ searchParams }: { searchParams: Promise<{ deleted?: string; inbox?: string; ai?: string; credits?: string }> }) {
  const fa = await requireFileAssurance("WORKER");
  const manager = fa.role !== "WORKER";
  const query = await searchParams;
  const [nav, runs, open, onedrive, settings, wallet] = await Promise.all([faNav(fa), fa.store.listRuns(12, manager ? undefined : fa.user.id), manager ? fa.store.listActions({ status: "OPEN" }) : [], fa.store.connection("MICROSOFT"), fa.store.settings(), fa.store.credits(londonDay())]);
  const latest = runs[0] ? await fa.store.getRun(runs[0].id) : null;
  const result = latest?.result as unknown as RunResult | undefined;
  const overdueReviews = result?.residents.filter((r) => r.findings.some((f) => f.code === "star_overdue")).length ?? 0;
  const perWorker = [...open.reduce((m, a) => m.set(a.worker, { n: (m.get(a.worker)?.n ?? 0) + 1, late: (m.get(a.worker)?.late ?? 0) + (a.dueAt < new Date() ? 1 : 0) }), new Map<string, { n: number; late: number }>())].sort((a, b) => b[1].n - a[1].n);
  const trend = [...runs].reverse().slice(-8);
  const peak = Math.max(1, ...trend.map((r) => r.major + r.high + r.medium + r.ok));

  return (
    <DashboardShell title="File Audit" subtitle="Check support records before they go to the council or managing agent. Only your organisation can see this." nav={nav} active="/provider/file-assurance">
      <ToolTabs active="/provider/file-assurance" />
      <FaTabs role={fa.role} active="/provider/file-assurance" />
      <ToolIntro guide={TOOL_GUIDES["file-audit"]} price="Free daily check · credits for AI reviews" />
      {query.deleted && <div className="mb-5"><FormSuccess message="All File Audit data for your organisation has been deleted." /></div>}
      {query.credits === "complete" && <div className="mb-5"><FormSuccess message="Credits added. They'll show on the machine's meter (Stripe can take a few seconds)." /></div>}
      {query.credits === "failed" && <div className="mb-5"><FormError message="Payments aren't available right now. Try again later." /></div>}
      {query.ai === "on" && <div className="mb-5"><FormSuccess message="In-depth AI analysis is on. Upload the files again to get it for each resident." /></div>}
      {aiEnabled() && !settings.aiReading && (
        <section className="card mb-5 flex flex-wrap items-center justify-between gap-3 border-pine/40 p-4">
          <p className="max-w-[60ch] text-[14px]"><strong>Get an in-depth AI analysis of every resident&apos;s support notes and risk assessments.</strong> Claude reads the redacted notes, STAR and assessments and writes a full review for each resident: support given, note quality, risk-by-risk review, gaps, Housing Benefit evidence and actions.</p>
          {fa.role === "ADMIN" ? <form action={enableAiReadingAction}><SubmitButton>Turn it on</SubmitButton></form> : <span className="text-[13px] text-ink-soft">Ask an owner to turn it on in Settings.</span>}
        </section>
      )}
      {!aiEnabled() && <p className="mb-5 rounded-card border border-line p-3 text-[13.5px] text-ink-soft">AI analysis isn&apos;t available yet: an Anthropic API key needs adding to the server.</p>}
      {query.inbox && (
        <div className="mb-5">
          {query.inbox === "failed" ? <FormError message="Couldn't read your OneDrive inbox. Reconnect OneDrive in Settings and try again." /> : <FormSuccess message={query.inbox === "checked" ? "Your OneDrive inbox was checked. The new results are below." : "Your OneDrive inbox (Apps → RoomsNow → Inbox) is empty."} />}
        </div>
      )}
      {manager && onedrive && (
        <form action={checkInboxNowAction} className="mb-5 flex flex-wrap items-center gap-3">
          <SubmitButton className="btn-secondary">Check OneDrive inbox now</SubmitButton>
          <span className="text-[12.5px] text-ink-faint">Checks everything in Apps → RoomsNow → Inbox and saves the reports to your storage.</span>
        </form>
      )}
      {manager && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="MAJOR files" value={latest?.major ?? 0} hint={latest ? `Last check ${shortDate(latest.createdAt)}` : "No checks yet"} />
        <StatCard label="HIGH files" value={latest?.high ?? 0} />
        <StatCard label="Open actions" value={open.length} hint={`${open.filter((a) => a.dueAt < new Date()).length} overdue`} />
        <StatCard label="Risk reviews overdue" value={overdueReviews} />
      </div>}

      <div className="mt-6 space-y-4">
          <AuditMachine balance={wallet.balance} freeLeft={wallet.freeLeft} aiReady={aiEnabled() && settings.aiReading} unlimited={fa.siteAdmin} canBuy={manager} />
          {!fa.siteAdmin && (
            <section className="card flex flex-wrap items-center justify-between gap-3 p-4">
              <p className="text-[14px]"><strong>{wallet.balance} credits.</strong> <span className="text-ink-soft">Priced by what&apos;s in your files, never more than 100 credits a resident. {freeText(wallet.freeLeft)}. Intense is never free.</span></p>
              {manager ? <a href="/provider/file-assurance/credits" className="btn-primary buy-btn">Buy credits</a> : <span className="text-[13px] text-ink-soft">Credits come from {fa.companyName}. Ask a manager to top up.</span>}
            </section>
          )}
          <FaPrivacyNote compact />
          <p className="text-[14px]"><a href="/provider/file-assurance/guide" className="font-semibold text-pine-dark underline">New to File Audit? Read the step-by-step guide</a></p>
      </div>
      {manager && <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
          <section className="card p-5">
            <h2 className="text-[17px] font-semibold">Residents by rating, over time</h2>
            {trend.length ? (
              <div className="mt-4 flex h-40 items-end gap-2" role="img" aria-label="Ratings for the last checks">
                {trend.map((r) => {
                  const total = r.major + r.high + r.medium + r.ok;
                  return (
                    <div key={r.id} className="flex flex-1 flex-col items-center gap-1">
                      <div className="flex w-full flex-col-reverse overflow-hidden rounded-[6px]" style={{ height: `${(total / peak) * 120}px` }} title={`MAJOR ${r.major}, HIGH ${r.high}, MEDIUM ${r.medium}, OK ${r.ok}`}>
                        <span className="bg-positive" style={{ flex: r.ok }} />
                        <span className="bg-pine" style={{ flex: r.medium }} />
                        <span className="bg-caution" style={{ flex: r.high }} />
                        <span className="bg-clay" style={{ flex: r.major }} />
                      </div>
                      <span className="text-[11px] tabular-nums text-ink-faint">{shortDate(r.createdAt).replace(/ \d{4}$/, "")}</span>
                    </div>
                  );
                })}
              </div>
            ) : <p className="mt-2 text-[14px] text-ink-soft">Run your first check to see the trend.</p>}
            <p className="mt-3 flex flex-wrap gap-3 text-[12px] text-ink-soft"><span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-clay" />MAJOR</span><span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-caution" />HIGH</span><span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-pine" />MEDIUM</span><span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-positive" />OK</span></p>
          </section>
          <section className="card p-5">
            <h2 className="text-[17px] font-semibold">Open actions by worker</h2>
            {perWorker.length ? (
              <ul className="mt-3 space-y-2 text-[14px]">
                {perWorker.map(([w, v]) => <li key={w} className="flex justify-between gap-3"><span>{w}</span><span className="tabular-nums text-ink-soft">{v.n} open{v.late ? ` · ${v.late} overdue` : ""}</span></li>)}
              </ul>
            ) : <p className="mt-2 text-[14px] text-ink-soft">No open actions.</p>}
            <Link href="/provider/file-assurance/actions" className="mt-3 inline-block text-[14px] font-semibold text-pine-dark underline">All actions</Link>
          </section>
        </div>}

      <section className="mt-8">
        <h2 className="text-[20px]">{manager ? "Checks" : "Your checks"}</h2>
        <p className="mt-1 text-[13.5px] text-ink-soft">{AI_NOTE}</p>
        <div className="mt-3">
          {runs.length ? (
            <DataTable head={["Date", "MAJOR", "HIGH", "MEDIUM", "OK", "Files", "Signed off", ""]}>
              {runs.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3">{shortDate(r.createdAt)}</td>
                  <td className="px-4 py-3 tabular-nums">{r.major ? <Pill value="MAJOR" /> : 0}{r.major ? ` ${r.major}` : ""}</td>
                  <td className="px-4 py-3 tabular-nums">{r.high}</td>
                  <td className="px-4 py-3 tabular-nums">{r.medium}</td>
                  <td className="px-4 py-3 tabular-nums">{r.ok}</td>
                  <td className="px-4 py-3 tabular-nums">{r.filesChecked}{r.filesSkipped ? ` (+${r.filesSkipped} not checked)` : ""}</td>
                  <td className="px-4 py-3">{r.signedOffAt ? shortDate(r.signedOffAt) : "—"}</td>
                  <td className="px-4 py-3"><Link href={`/provider/file-assurance/runs/${r.id}`} className="font-semibold text-pine-dark underline">Open</Link></td>
                </tr>
              ))}
            </DataTable>
          ) : <p className="rounded-card border border-dashed border-line-strong p-5 text-[15px] text-ink-soft">No checks yet. Upload a resident&apos;s files above to run the first one.</p>}
        </div>
      </section>
    </DashboardShell>
  );
}
