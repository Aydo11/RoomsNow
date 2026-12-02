import Link from "next/link";
import { notFound } from "next/navigation";
import { requireFileAssurance } from "@/lib/file-assurance/access";
import { compareRuns, DOC_CHECK_TYPES, type RunResult } from "@/lib/file-assurance/run";
import { DOC_TYPE_LABEL } from "@/lib/file-assurance/records";
import { actionFor } from "@/lib/file-assurance/report-pdf";
import { DashboardShell, DataTable } from "@/components/dashboard-shell";
import { FormError, FormSuccess, SubmitButton } from "@/components/ui";
import { AI_NOTE, FaTabs, Pill } from "@/components/file-assurance-ui";
import { aiBreakdownAction, emailWorkersAction, saveRunToCloudAction, signOffRunAction } from "@/server/actions/file-assurance";
import { aiEnabled } from "@/lib/file-assurance/ai";
import { CLOUD_LABEL, type CloudProvider } from "@/lib/file-assurance/cloud";
import { shortDate } from "@/lib/format";
import { faNav } from "../../nav";

export const metadata = { title: "File check", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function RunPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ emailed?: string; cloud?: string; saved?: string; ai?: string }> }) {
  const fa = await requireFileAssurance("MANAGER");
  const { id } = await params;
  const query = await searchParams;
  const run = await fa.store.getRun(id);
  if (!run) notFound();
  const [nav, prev, settings, connections] = await Promise.all([faNav(fa), fa.store.previousRun(run.createdAt), fa.store.settings(), fa.store.connections()]);
  await fa.store.audit(fa.user.id, "run.viewed", { runId: id });
  const result = run.result as unknown as RunResult;
  const changes = prev ? compareRuns(prev.result as unknown as RunResult, result) : [];
  const workers = [...new Set(result.residents.map((r) => r.worker))];
  const skipped = result.files.filter((f) => f.status === "NOT_CHECKED");
  const pdf = (q: string) => `/api/file-assurance/runs/${id}/pdf?${q}`;

  return (
    <DashboardShell title={`File check · ${shortDate(run.createdAt)}`} subtitle={`${result.residents.length} residents · ${run.filesChecked} files read${run.filesSkipped ? ` · ${run.filesSkipped} not checked` : ""}${run.requestDate ? ` · request date ${shortDate(run.requestDate)}` : ""}`} nav={nav} active="/provider/file-assurance">
      <FaTabs role={fa.role} active="/provider/file-assurance" />
      {query.emailed !== undefined && <div className="mb-5"><FormSuccess message={`Emailed ${query.emailed} worker(s). Emails contain initials and a link only.`} /></div>}
      {query.saved && query.cloud && query.cloud in CLOUD_LABEL && <div className="mb-5"><FormSuccess message={`Saved ${query.saved} report(s) to ${CLOUD_LABEL[query.cloud as CloudProvider]}.`} /></div>}
      {query.cloud === "failed" && <div className="mb-5"><FormError message="Saving didn't work. Reconnect your storage in Settings and try again." /></div>}
      <p className="mb-4 rounded-card bg-pine-light/50 p-3 text-[13.5px] text-pine-dark">{AI_NOTE}</p>

      <section className="card p-5">
        <h2 className="text-[17px] font-semibold">Reports</h2>
        <p className="mt-1 text-[13.5px] text-ink-soft">PDFs are made when you download them and aren&apos;t stored by RoomsNow. Connect Google Drive or OneDrive in Settings to save them there in one go.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a className="btn-primary" href={pdf("kind=summary")}>Manager summary (PDF)</a>
          {workers.map((w) => <a key={w} className="btn-secondary" href={pdf(`kind=worker&worker=${encodeURIComponent(w)}`)}>{result.residents.some((r) => r.worker === w && r.rating === "MAJOR") ? "MAJOR · " : ""}Action plan: {w}</a>)}
        </div>
        <form action={emailWorkersAction} className="mt-3 flex flex-wrap items-center gap-3">
          <input type="hidden" name="runId" value={id} />
          <SubmitButton className="btn-secondary">Email workers their actions</SubmitButton>
          {connections.map((c) => (
            <button key={c.provider} formAction={saveRunToCloudAction} name="provider" value={c.provider} className="btn-secondary">Save all reports to {CLOUD_LABEL[c.provider as CloudProvider]}</button>
          ))}
          <span className="text-[12.5px] text-ink-faint">{Object.keys(settings.workerUsers).length ? "Goes to workers linked in Settings. No resident names in the email." : "Link workers to staff logins in Settings first."}</span>
        </form>
      </section>


      <section id="ai" className="card mt-6 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[17px] font-semibold">AI breakdown</h2>
          {aiEnabled() && (
            <form action={aiBreakdownAction}>
              <input type="hidden" name="runId" value={id} />
              <SubmitButton className="btn-secondary">{run.aiSummary ? "Write it again" : "Get AI breakdown"}</SubmitButton>
            </form>
          )}
        </div>
        {query.ai === "failed" && <div className="mt-3"><FormError message="Claude didn't answer. Try again in a minute." /></div>}
        {run.aiSummary ? (
          <>
            <AiText text={run.aiSummary} />
            <p className="mt-3 text-[12px] text-ink-faint">Written by Claude on {shortDate(run.aiSummaryAt ?? run.createdAt)} from these results (initials, ratings, findings and the per-resident analyses; no names). Check it before acting.</p>
          </>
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
                  <td className="px-4 py-3"><a href={pdf(`kind=resident&ref=${r.ref}`)} className="text-[13px] font-semibold text-pine-dark underline">Resident plan (PDF)</a></td>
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
                    <p className="mt-1 text-[13px] text-pine-dark">Next step: {actionFor(f.code)}</p>
                    {f.file && <p className="mt-0.5 text-[12px] text-ink-faint">Source: {f.file}</p>}
                  </li>
                ))}
              </ul>
            ) : <p className="mt-3 text-[14px] text-positive">No issues found.</p>}
            {r.working.length > 0 && <p className="mt-3 text-[13.5px] text-ink-soft"><strong className="text-ink">Working well:</strong> {r.working.join(" ")}</p>}
            {r.aiAnalysis && (
              <details className="mt-4 rounded-[12px] border border-line p-4" open={r.rating === "MAJOR"}>
                <summary className="cursor-pointer text-[15px] font-semibold">In-depth analysis of notes and risk assessments (AI)</summary>
                <AiText text={r.aiAnalysis} />
                <p className="mt-3 text-[12px] text-ink-faint">Written by Claude from this resident&apos;s redacted notes and risk assessments. Check it against the records before acting.</p>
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
        ) : (
          <form action={signOffRunAction} className="mt-3 space-y-3">
            <input type="hidden" name="runId" value={id} />
            <label className="label" htmlFor="fa-signoff-note">Note (optional)</label>
            <textarea id="fa-signoff-note" name="note" rows={2} maxLength={1000} className="field" placeholder="For example: fact-finding meetings held, late entries added, ready to send." />
            <SubmitButton>Sign off this check</SubmitButton>
            <p className="text-[12.5px] text-ink-faint">Sign off only once you&apos;ve reviewed every finding. Nothing should be sent before this.</p>
          </form>
        )}
        <Link href="/provider/file-assurance" className="mt-4 inline-block text-[14px] font-semibold text-pine-dark underline">Back to File Assurance</Link>
      </section>
    </DashboardShell>
  );
}

const AI_HEADING = /^(Overall|Fix first|Patterns|By worker|Before sending to the council|Bottom line|What's working|Support actually given|Quality of the notes|Risk assessment review|Risks not covered|Timeline and gaps|Housing Benefit evidence|Actions|Conversations to have):?$/i;

/** Claude's headed "- " lists as readable sections. */
function AiText({ text }: { text: string }) {
  return (
    <div className="mt-3 space-y-1.5 text-[14.5px] leading-relaxed">
      {text.split(/\n+/).map((raw, i) => {
        const line = raw.replace(/^#+\s*|\*\*/g, "").trim();
        if (!line) return null;
        if (AI_HEADING.test(line)) return <h4 key={i} className="pt-3 text-[15px] font-semibold text-pine-dark">{line.replace(/:$/, "")}</h4>;
        return <p key={i} className={line.startsWith("- ") ? "pl-4 -indent-3" : ""}>{line.startsWith("- ") ? `• ${line.slice(2)}` : line}</p>;
      })}
    </div>
  );
}
