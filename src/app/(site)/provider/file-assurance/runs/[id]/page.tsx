import Link from "next/link";
import { notFound } from "next/navigation";
import { canSeeRun, requireFileAssurance } from "@/lib/file-assurance/access";
import { compareRuns, DOC_CHECK_TYPES, type ResidentResult, type RunResult } from "@/lib/file-assurance/run";
import { AREAS, scoreOf } from "@/lib/file-assurance/score";
import { DOC_TYPE_LABEL } from "@/lib/file-assurance/records";
import { actionFor } from "@/lib/file-assurance/report-pdf";
import { DashboardShell, DataTable } from "@/components/dashboard-shell";
import { FormError, FormSuccess, SubmitButton } from "@/components/ui";
import { AI_NOTE, FaTabs, Pill } from "@/components/file-assurance-ui";
import { aiBreakdownAction, buyCreditsAction, emailWorkersAction, saveRunToCloudAction, signOffRunAction, unlockRunAction } from "@/server/actions/file-assurance";
import { accessOf, FREE_MAX_FILES, PACKS, price, TIERS, unlockQuote, workOf, type Work } from "@/lib/file-assurance/credits";
import { londonDay } from "@/lib/file-assurance/execute";
import { aiEnabled, readOverview, type AiReview } from "@/lib/file-assurance/ai";
import { CLOUD_LABEL, type CloudProvider } from "@/lib/file-assurance/cloud";
import { shortDate } from "@/lib/format";
import { faNav } from "../../nav";

export const metadata = { title: "File check", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function RunPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ emailed?: string; cloud?: string; saved?: string; ai?: string; unlock?: string }> }) {
  const fa = await requireFileAssurance("WORKER");
  const { id } = await params;
  const query = await searchParams;
  const run = await fa.store.getRun(id);
  if (!run || !canSeeRun(fa, run)) notFound();
  const manager = fa.role !== "WORKER";
  const [nav, prev, settings, connections] = await Promise.all([faNav(fa), fa.store.previousRun(run.createdAt), fa.store.settings(), fa.store.connections()]);
  await fa.store.audit(fa.user.id, "run.viewed", { runId: id });
  const result = run.result as unknown as RunResult;
  const access = accessOf(result);
  const wallet = await fa.store.credits(londonDay());
  const n = result.residents.length;
  const planCost = unlockQuote({ ...access, locked: false }, true, n);
  const unlockMsg = query.unlock === "no_credits" && <div className="mb-5"><FormError message="You don't have enough credits for that. Buy a pack below." /></div>;
  if (access.locked) {
    return (
      <DashboardShell title={`File check · ${shortDate(run.createdAt)}`} subtitle={`${n} residents · ${run.filesChecked} files read · locked`} nav={nav} active="/provider/file-assurance">
        <FaTabs role={fa.role} active="/provider/file-assurance" />
        {unlockMsg}
        <LockedCheck runId={id} counts={run} residents={n} wanted={`${TIERS[access.tier].label}${access.plan ? " with action plan" : ""}`} cost={access.cost} work={workOf(access, n)} balance={wallet.balance} freeLeft={wallet.freeLeft.OVERSIGHT > 0 && result.files.length <= FREE_MAX_FILES} canBuy={manager} />
      </DashboardShell>
    );
  }
  const changes = prev ? compareRuns(prev.result as unknown as RunResult, result) : [];
  const workers = [...new Set(result.residents.map((r) => r.worker))];
  const skipped = result.files.filter((f) => f.status === "NOT_CHECKED");
  const overview = readOverview(run.aiSummary);
  const pdf = (q: string) => `/api/file-assurance/runs/${id}/pdf?${q}`;

  return (
    <DashboardShell title={`File check · ${shortDate(run.createdAt)}`} subtitle={`${result.residents.length} residents · ${run.filesChecked} files read${run.filesSkipped ? ` · ${run.filesSkipped} not checked` : ""}${run.requestDate ? ` · request date ${shortDate(run.requestDate)}` : ""}`} nav={nav} active="/provider/file-assurance">
      <FaTabs role={fa.role} active="/provider/file-assurance" />
      {query.emailed !== undefined && <div className="mb-5"><FormSuccess message={`Emailed ${query.emailed} worker(s). Emails contain initials and a link only.`} /></div>}
      {query.saved && query.cloud && query.cloud in CLOUD_LABEL && <div className="mb-5"><FormSuccess message={`Saved ${query.saved} report(s) to ${CLOUD_LABEL[query.cloud as CloudProvider]}.`} /></div>}
      {query.cloud === "failed" && <div className="mb-5"><FormError message="Saving didn't work. Reconnect your storage in Settings and try again." /></div>}
      {unlockMsg}
      {query.unlock === "unlocked" && <div className="mb-5"><FormSuccess message="Unlocked. Everything for this check is below." /></div>}
      {access.tier !== "OVERSIGHT" && !result.residents.some((r) => r.ai) && <div className="mb-4"><FormError message={`Claude's review didn't run for this ${access.tier === "INTENSE" ? "Intense" : "Mild"} audit, so you're seeing the automatic rule checks only. The AI part of the price was refunded as credits. Run the check again for the full review.`} /></div>}
      <p className="mb-4 rounded-card bg-pine-light/50 p-3 text-[13.5px] text-pine-dark">{AI_NOTE} <span className="font-semibold">{TIERS[access.tier].label}{access.plan ? " with action plan" : ""}{access.free ? " (today's free audit)" : access.cost ? ` · ${access.cost} credits` : ""}.</span></p>
      {!access.plan && (
        <section className="card mb-5 flex flex-wrap items-center justify-between gap-3 border-pine/40 p-4">
          <p className="max-w-[62ch] text-[14px]"><strong>Add the action plan</strong> for {planCost} credits: what to do for every finding, worker action plans and resident plans (PDF), actions on the Actions tab, and emails to workers. You have {wallet.balance} credits.</p>
          <form action={unlockRunAction}><input type="hidden" name="runId" value={id} /><input type="hidden" name="plan" value="1" /><SubmitButton>Add action plan · {planCost} credits</SubmitButton></form>
        </section>
      )}

      <section className="card p-5">
        <h2 className="text-[17px] font-semibold">Reports</h2>
        <p className="mt-1 text-[13.5px] text-ink-soft">PDFs are made when you download them and aren&apos;t stored by RoomsNow. Connect Google Drive or OneDrive in Settings to save them there in one go.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a className="btn-primary" href={pdf("kind=summary")}>Manager summary (PDF)</a>
          {access.plan && <a className="btn-secondary" href={`/provider/file-assurance/actions?run=${id}`}>Actions by worker</a>}
          {access.plan && workers.map((w) => <a key={w} className="btn-secondary" href={pdf(`kind=worker&worker=${encodeURIComponent(w)}`)}>{result.residents.some((r) => r.worker === w && r.rating === "MAJOR") ? "MAJOR · " : ""}Action plan: {w}</a>)}
        </div>
        {manager && <form action={emailWorkersAction} className="mt-3 flex flex-wrap items-center gap-3">
          <input type="hidden" name="runId" value={id} />
          {access.plan && <SubmitButton className="btn-secondary">Email workers their actions</SubmitButton>}
          {connections.map((c) => (
            <button key={c.provider} formAction={saveRunToCloudAction} name="provider" value={c.provider} className="btn-secondary">Save all reports to {CLOUD_LABEL[c.provider as CloudProvider]}</button>
          ))}
          <span className="text-[12.5px] text-ink-faint">{Object.keys(settings.workerUsers).length ? "Goes to workers linked in Settings. No resident names in the email." : "Link workers to staff logins in Settings first."}</span>
        </form>}
      </section>


      <section id="ai" className="card mt-6 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[17px] font-semibold">Summary (AI)</h2>
          {aiEnabled() && (access.tier !== "OVERSIGHT" || fa.siteAdmin) && (
            <form action={aiBreakdownAction}>
              <input type="hidden" name="runId" value={id} />
              <SubmitButton className="btn-secondary">{run.aiSummary ? "Write it again" : "Get AI summary"}</SubmitButton>
            </form>
          )}
        </div>
        {query.ai === "failed" && <div className="mt-3"><FormError message="Claude didn't answer. Try again in a minute." /></div>}
        {overview ? (
          <>
            <p className="mt-3 rounded-[12px] bg-paper-sunk p-4 text-[14.5px] leading-relaxed">{overview.summary}</p>
            {overview.issues.length > 0 && (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-[13.5px]">
                  <thead><tr className="border-b border-line text-ink-soft"><th className="py-2 pr-3">Issue</th><th className="py-2 pr-3">Residents</th><th className="py-2">Fix before anything is sent</th></tr></thead>
                  <tbody>{overview.issues.map((i, k) => <tr key={k} className="border-b border-line align-top"><td className="py-2 pr-3 font-semibold">{i.issue}</td><td className="py-2 pr-3">{i.residents}</td><td className="py-2">{i.fix}</td></tr>)}</tbody>
                </table>
              </div>
            )}
            <p className="mt-3 text-[12px] text-ink-faint">Written by Claude on {shortDate(run.aiSummaryAt ?? run.createdAt)} from these results. Check it before acting.</p>
          </>
        ) : access.tier === "OVERSIGHT" && !fa.siteAdmin ? (
          <p className="mt-2 text-[14px] text-ink-soft">The AI summary comes with Mild and Intense audits. Pick one on the machine next time.</p>
        ) : aiEnabled() ? (
          <p className="mt-2 text-[14px] text-ink-soft">Get a plain-English summary of this check: what to fix first, patterns across workers, and what to do before sending anything to the council.</p>
        ) : (
          <p className="mt-2 text-[14px] text-ink-soft">AI isn&apos;t switched on for RoomsNow yet. It needs an Anthropic API key added to the server.</p>
        )}
      </section>

      <section className="mt-6">
        <h2 className="text-[20px]">Residents</h2>
        <div className="mt-3">
          <DataTable head={["Resident", "Worker", "Moved in", "Rating", "Main issue", changes.length ? "Since last check" : "", ""]}>
            {result.residents.map((r) => {
              const c = changes.find((x) => x.ref === r.ref);
              return (
                <tr key={r.ref}>
                  <td className="px-4 py-3 font-semibold"><a href={`#r-${r.ref}`} className="underline">{r.initials}</a></td>
                  <td className="px-4 py-3">{r.worker}</td>
                  <td className="px-4 py-3">{r.movedIn ?? "—"}</td>
                  <td className="px-4 py-3"><Pill value={r.rating} /></td>
                  <td className="px-4 py-3 text-[14px]">{r.findings[0]?.title ?? "No issues"}</td>
                  <td className="px-4 py-3 text-[13px] text-ink-soft">{c ? `${c.was ?? "new"} → ${c.now}${c.fixed ? `, ${c.fixed} fixed` : ""}${c.added ? `, ${c.added} new` : ""}` : ""}</td>
                  <td className="px-4 py-3">{access.plan && <a href={pdf(`kind=resident&ref=${r.ref}`)} className="text-[13px] font-semibold text-pine-dark underline">Resident plan (PDF)</a>}</td>
                </tr>
              );
            })}
          </DataTable>
        </div>
      </section>

      <div className="mt-6 space-y-5">
        {result.residents.map((r) => (
          <section key={r.ref} id={`r-${r.ref}`} className="card scroll-mt-24 p-5">
            <div className="flex flex-wrap items-center gap-3">
              <h3 className="text-[18px] font-semibold">{r.initials}</h3>
              <Pill value={r.rating} />
              <ScoreChip r={r} />
              <span className="text-[13.5px] text-ink-soft">Worker {r.worker} · {r.notes} notes · moved in {r.movedIn ?? "unknown"}</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2 text-[12.5px]">
              {DOC_CHECK_TYPES.map((k) => <span key={k} className="inline-flex items-center gap-1.5 rounded-pill border border-line px-2.5 py-1">{DOC_TYPE_LABEL[k]} <Pill value={r.docCheck[k]} /></span>)}
            </div>
            {r.findings.length ? (
              <ul className="mt-4 space-y-3">
                {r.findings.map((f, i) => (
                  <li key={i} className="rounded-[12px] border border-line p-3">
                    <div className="flex flex-wrap items-center gap-2"><Pill value={f.sev} /><span className="font-semibold text-ink">{f.title}</span></div>
                    <p className="mt-1 text-[14px] text-ink">{f.detail}</p>
                    {f.evidence && <p className="mt-1 text-[13px] text-ink-soft">Evidence: &ldquo;{f.evidence}&rdquo;</p>}
                    {access.plan && <p className="mt-1 text-[13px] text-pine-dark">Next step: {actionFor(f.code)}</p>}
                    {f.file && <p className="mt-0.5 text-[12px] text-ink-faint">Source: {f.file}</p>}
                  </li>
                ))}
              </ul>
            ) : <p className="mt-3 text-[14px] text-positive">No issues found.</p>}
            {r.working.length > 0 && <p className="mt-3 text-[13.5px] text-ink-soft"><strong className="text-ink">Working well:</strong> {r.working.join(" ")}</p>}
            {r.ai && (
              <details className="mt-4 rounded-[12px] border border-line p-4" open={r.rating === "MAJOR"}>
                <summary className="cursor-pointer text-[15px] font-semibold">Full review of notes, risk assessments and documents (AI)</summary>
                <AiReviewView review={r.ai} />
              </details>
            )}
          </section>
        ))}
      </div>

      <section className="mt-8">
        <h2 className="text-[20px]">Files</h2>
        <p className="mt-1 text-[13.5px] text-ink-soft">Each file&apos;s SHA-256 fingerprint ties these findings to the exact version checked. Resident names in file names are shown as initials.</p>
        {skipped.length > 0 && <p className="mt-2 text-[14px] font-semibold text-caution">{skipped.length} file(s) were not checked. See the reasons below.</p>}
        <div className="mt-3">
          <DataTable head={["File", "Type", "Resident", "Modified", "Status", "Fingerprint"]}>
            {result.files.map((f, i) => (
              <tr key={i}>
                <td className="max-w-[260px] break-words px-4 py-3 text-[13.5px]">{f.name}</td>
                <td className="px-4 py-3 text-[13px]">{f.docType ?? f.type}</td>
                <td className="px-4 py-3">{f.resident ?? "—"}</td>
                <td className="px-4 py-3 text-[13px]">{f.modified ? `${shortDate(f.modified)} (${f.modifiedSource})` : "—"}</td>
                <td className="px-4 py-3 text-[13px]">{f.status === "CHECKED" ? (f.readBy === "OCR" ? "Checked (text read from a scan: check spellings against the original)" : "Checked") : <span className="text-caution">Not checked: {f.reason}</span>}</td>
                <td className="px-4 py-3 font-mono text-[11px] text-ink-faint">{f.sha256.slice(0, 16)}…</td>
              </tr>
            ))}
          </DataTable>
        </div>
      </section>

      <section className="card mt-8 p-5">
        <h2 className="text-[17px] font-semibold">Manager sign-off</h2>
        {run.signedOffAt ? (
          <p className="mt-2 text-[14.5px] text-positive">Signed off on {shortDate(run.signedOffAt)}.{run.signOffNote ? ` Note: ${run.signOffNote}` : ""}</p>
        ) : !manager ? (
          <p className="mt-2 text-[14px] text-ink-soft">A manager signs this check off once they&apos;ve reviewed it.</p>
        ) : (
          <form action={signOffRunAction} className="mt-3 space-y-3">
            <input type="hidden" name="runId" value={id} />
            <label className="label" htmlFor="fa-signoff-note">Note (optional)</label>
            <textarea id="fa-signoff-note" name="note" rows={2} maxLength={1000} className="field" placeholder="For example: fact-finding meetings held, late entries added, ready to send." />
            <SubmitButton>Sign off this check</SubmitButton>
            <p className="text-[12.5px] text-ink-faint">Sign off only once you&apos;ve reviewed every finding. Nothing should be sent before this.</p>
          </form>
        )}
        <Link href="/provider/file-assurance" className="mt-4 inline-block text-[14px] font-semibold text-pine-dark underline">Back to File Audit</Link>
      </section>
    </DashboardShell>
  );
}

const STATUS_CLASS: Record<string, string> = { OK: "text-positive", Issues: "text-caution", Unreliable: "text-clay", Missing: "text-clay", "N/A": "text-ink-faint" };
const SEV_CLASS: Record<string, string> = { Critical: "text-clay", High: "text-caution", Medium: "text-pine-dark" };

/** Claude's review, in the same order as the resident PDF. */
function AiReviewView({ review }: { review: AiReview }) {
  const h = "mt-4 text-[15px] font-semibold text-pine-dark";
  return (
    <div className="mt-3 text-[14px] leading-relaxed">
      {review.headline && <p className="rounded-[12px] bg-paper-sunk p-3">{review.headline}</p>}
      {review.documents.length > 0 && (<>
        <h4 className={h}>Document check</h4>
        <ul className="mt-1 space-y-1.5">{review.documents.map((d, i) => <li key={i}><strong>{d.doc}</strong> · <span className={`font-semibold ${STATUS_CLASS[d.status] ?? ""}`}>{d.status}</span> — {d.found}</li>)}</ul>
      </>)}
      {review.findings.length > 0 && (<>
        <h4 className={h}>Findings</h4>
        <ol className="mt-1 list-decimal space-y-1.5 pl-5">{review.findings.map((f, i) => <li key={i}><span className={`font-semibold ${SEV_CLASS[f.severity] ?? ""}`}>{f.severity}:</span> {f.text}</li>)}</ol>
      </>)}
      {review.riskReview.length > 0 && (<>
        <h4 className={h}>Risk assessment review</h4>
        <ul className="mt-1 space-y-1.5">{review.riskReview.map((x, i) => <li key={i}>{x.link && <span className={`mr-1.5 rounded-pill px-2 py-0.5 text-[11.5px] font-bold ${LINK_CLASS[x.link]}`}>{x.link}</span>}<strong>{x.area}</strong> ({x.score}): {x.verdict}</li>)}</ul>
      </>)}
      {review.working.length > 0 && (<>
        <h4 className={h}>What is working</h4>
        <ul className="mt-1 list-disc space-y-1 pl-5">{review.working.map((w, i) => <li key={i}>{w}</li>)}</ul>
      </>)}
      {review.actions.length > 0 && (<>
        <h4 className={h}>Action plan</h4>
        <ul className="mt-1 space-y-1.5">{review.actions.map((a, i) => <li key={i}>{a.action} <span className="text-ink-soft">— {a.owner}, {a.by}</span></li>)}</ul>
      </>)}
      {review.conversations.map((c, i) => (
        <div key={i}>
          <h4 className={h}>{c.with}</h4>
          {c.why && <p className="text-ink-soft">Why: {c.why}</p>}
          <ul className="mt-1 list-disc space-y-1 pl-5">{c.questions.map((q, k) => <li key={k}>{q}</li>)}</ul>
          {c.record && <p className="mt-1 text-ink-soft">Record: {c.record}</p>}
        </div>
      ))}
      <p className="mt-3 text-[12px] text-ink-faint">Written by Claude from this resident&apos;s redacted notes, risk assessments and documents. Check it against the records before acting.</p>
    </div>
  );
}

/**
 * A locked check. Only the rating counts are real: the resident cards are
 * placeholders, so nothing locked ever reaches the browser.
 */
function LockedCheck({ runId, counts, residents, wanted, cost, work, balance, freeLeft, canBuy }: { runId: string; counts: { major: number; high: number; medium: number; ok: number }; residents: number; wanted: string; cost: number; work: Work; balance: number; freeLeft: boolean; canBuy: boolean }) {
  const oversight = price("OVERSIGHT", false, work);
  const withPlan = price("OVERSIGHT", true, work);
  return (
    <div className="space-y-5">
      <section className="card p-5">
        <h2 className="text-[18px] font-semibold">This check is locked</h2>
        <p className="mt-1 max-w-[65ch] text-[14px] text-ink-soft">The machine read {residents} resident{residents === 1 ? "" : "s"}. A {wanted} needed {cost} credits and you had {balance}. Here&apos;s what it found:</p>
        <div className="mt-3 flex flex-wrap gap-2 text-[14px]">
          <span className="inline-flex items-center gap-1.5"><Pill value="MAJOR" /> {counts.major}</span>
          <span className="inline-flex items-center gap-1.5"><Pill value="HIGH" /> {counts.high}</span>
          <span className="inline-flex items-center gap-1.5"><Pill value="MEDIUM" /> {counts.medium}</span>
          <span className="inline-flex items-center gap-1.5"><Pill value="OK" /> {counts.ok}</span>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <form action={unlockRunAction}><input type="hidden" name="runId" value={runId} /><SubmitButton>{freeLeft ? "Unlock as Oversight · free today" : `Unlock as Oversight · ${oversight} credits`}</SubmitButton></form>
          <form action={unlockRunAction}><input type="hidden" name="runId" value={runId} /><input type="hidden" name="plan" value="1" /><SubmitButton className="btn-secondary">Oversight + action plan · {withPlan} credits</SubmitButton></form>
        </div>
        <p className="mt-2 text-[12.5px] text-ink-faint">Mild and Intense audits read the notes themselves, so for those, buy credits and drop the files into the machine again.</p>
      </section>
      {canBuy ? <section className="card p-5">
        <h2 className="text-[17px] font-semibold">Buy credits</h2>
        <p className="mt-1 text-[13.5px] text-ink-soft">You have {balance} credits. Credits don&apos;t expire.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {Object.entries(PACKS).map(([k, p]) => (
            <form key={k} action={buyCreditsAction}><input type="hidden" name="pack" value={k} /><SubmitButton className="btn-secondary buy-btn" pendingLabel="Opening checkout…">{p.label} · £{p.amount / 100}</SubmitButton></form>
          ))}
        </div>
      </section> : <p className="text-[13.5px] text-ink-soft">Credits come from your organisation. Ask a manager to top up if you run out.</p>}
      <div aria-hidden className="pointer-events-none select-none space-y-4">
        {Array.from({ length: Math.min(residents, 4) }, (_, i) => (
          <div key={i} className="fa-locked card p-5">
            <div className="h-5 w-24 rounded bg-ink/15" />
            <div className="mt-4 space-y-2">{[92, 78, 85, 60].map((w) => <div key={w} className="h-3 rounded bg-ink/10" style={{ width: `${w - i * 3}%` }} />)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

const RAG_CLASS = { RED: "bg-clay-light text-clay", AMBER: "bg-caution-surface text-caution", GREEN: "bg-pine-light text-pine-dark" } as const;
const LINK_CLASS = { Linked: RAG_CLASS.GREEN, Partly: RAG_CLASS.AMBER, GAP: RAG_CLASS.RED } as const;

/** Support quality score out of 20 and its RAG, as in the reports. */
function ScoreChip({ r }: { r: ResidentResult }) {
  const s = scoreOf(r);
  const tip = `${AREAS.map((a) => `${a.label} ${s.areas[a.key]}/4`).join(" · ")}${s.autoRed ? ` · Automatic RED: ${s.autoRed}` : ""}${s.estimated ? " · estimated from the automatic checks" : ""}`;
  return <span title={tip} className={`rounded-pill px-2.5 py-0.5 text-[12.5px] font-bold ${RAG_CLASS[s.rag]}`}>{s.total}/20 {s.rag}{s.estimated ? " (est.)" : ""}</span>;
}
