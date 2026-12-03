import { requireFileAssurance } from "@/lib/file-assurance/access";
import { actionFor, TODAYS_RULES } from "@/lib/file-assurance/report-pdf";
import { DashboardShell } from "@/components/dashboard-shell";
import { SubmitButton } from "@/components/ui";
import { FaTabs, Pill } from "@/components/file-assurance-ui";
import { completeActionAction, reopenActionAction } from "@/server/actions/file-assurance";
import { shortDate } from "@/lib/format";
import { faNav } from "../nav";

export const metadata = { title: "File Audit actions", robots: { index: false } };
export const dynamic = "force-dynamic";

const SEV_RANK: Record<string, number> = { CRITICAL: 0, MAJOR: 0, HIGH: 1, MEDIUM: 2 };

/** Managers see every action; support workers see only the ones assigned to them. */
export default async function ActionsPage({ searchParams }: { searchParams: Promise<{ show?: string; worker?: string; sev?: string; late?: string; run?: string }> }) {
  const fa = await requireFileAssurance("WORKER");
  const q = await searchParams;
  const worker = fa.role === "WORKER";
  const [nav, all] = await Promise.all([
    faNav(fa),
    fa.store.listActions({ ...(worker ? { assigneeUserId: fa.user.id } : {}), ...(q.show === "done" ? {} : { status: "OPEN" }) }),
  ]);
  const now = new Date();
  const late = (a: (typeof all)[number]) => a.status === "OPEN" && a.dueAt < now;
  const actions = all
    .filter((a) => (!q.run || a.runId === q.run) && (!q.worker || a.worker === q.worker) && (!q.sev || a.severity === q.sev) && (!q.late || late(a)))
    .sort((a, b) => (SEV_RANK[a.severity] ?? 3) - (SEV_RANK[b.severity] ?? 3) || +a.dueAt - +b.dueAt);
  const byKey = <T,>(list: T[], key: (x: T) => string) => [...list.reduce((m, x) => m.set(key(x), [...(m.get(key(x)) ?? []), x]), new Map<string, T[]>())];
  const groups = byKey(actions, (a) => a.worker).sort((a, b) => b[1].length - a[1].length);
  const open = all.filter((a) => a.status === "OPEN");
  const count = (sev: string) => open.filter((a) => a.severity === sev).length;
  const workers = [...new Set(all.map((a) => a.worker))].sort();
  const filtered = Boolean(q.worker || q.sev || q.late || q.run);

  return (
    <DashboardShell title="File Audit actions" subtitle={worker ? "Actions for the residents you support." : "Every open action, by worker. Work top to bottom: the most serious come first."} nav={nav} active="/provider/file-assurance">
      <FaTabs role={fa.role} active="/provider/file-assurance/actions" />

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[["Open", open.length, ""], ["Overdue", open.filter(late).length, "late=1"], ["Critical", count("CRITICAL"), "sev=CRITICAL"], ["High", count("HIGH"), "sev=HIGH"]].map(([label, n, href]) => (
          <a key={label as string} href={`?${href}`} className="card p-4 hover:border-pine">
            <span className="block text-[12.5px] font-semibold uppercase tracking-wide text-ink-soft">{label}</span>
            <span className={`block text-[26px] font-bold tabular-nums ${label === "Overdue" && n ? "text-clay" : ""}`}>{n}</span>
          </a>
        ))}
      </div>

      <form method="get" className="card mb-4 flex flex-wrap items-end gap-3 p-4">
        {!worker && (
          <div><label className="label" htmlFor="f-worker">Worker</label>
            <select id="f-worker" name="worker" defaultValue={q.worker ?? ""} className="field"><option value="">Everyone</option>{workers.map((w) => <option key={w} value={w}>{w}</option>)}</select></div>
        )}
        <div><label className="label" htmlFor="f-sev">How serious</label>
          <select id="f-sev" name="sev" defaultValue={q.sev ?? ""} className="field"><option value="">All</option><option value="CRITICAL">Critical</option><option value="HIGH">High</option><option value="MEDIUM">Medium</option></select></div>
        <label className="flex items-center gap-2 pb-2 text-[14px]"><input type="checkbox" id="f-late" name="late" value="1" defaultChecked={Boolean(q.late)} /> Overdue only</label>
        <label className="flex items-center gap-2 pb-2 text-[14px]"><input type="checkbox" id="f-done" name="show" value="done" defaultChecked={q.show === "done"} /> Include done</label>
        {q.run && <input type="hidden" name="run" value={q.run} />}
        <button className="btn-primary">Show</button>
        {filtered && <a href="?" className="pb-2 text-[14px] font-semibold text-pine-dark underline">Clear filters</a>}
      </form>

      {q.run && <p className="mb-4 text-[14px] text-ink-soft">Showing the actions from one check. <a href="?" className="font-semibold text-pine-dark underline">Show all checks</a></p>}
      {groups.length > 1 && <p className="mb-3 text-[13.5px] text-ink-soft">Click a worker to open their actions.</p>}
      <details className="card mb-5 p-4">
        <summary className="cursor-pointer text-[15px] font-semibold">Today&apos;s rules (read before fixing anything)</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-[14px] text-ink">{TODAYS_RULES.map((r) => <li key={r}>{r}</li>)}</ul>
      </details>

      {!actions.length && <p className="rounded-card border border-dashed border-line-strong p-5 text-[15px] text-ink-soft">{filtered ? "Nothing matches these filters." : worker ? "No actions for you right now. If you expected some, ask your manager to link your login to your name in File Audit settings." : "No actions to show. Actions appear when a check is run with the action plan."}</p>}
      <div className="space-y-4">
        {groups.map(([w, list]) => {
          const residents = byKey(list, (a) => a.residentLabel);
          const wl = list.filter(late).length;
          const crit = list.filter((a) => a.severity === "CRITICAL").length;
          // Their plan comes from the check their newest action came from, not just the latest check.
          const planRun = q.run || list.reduce((x, a) => (a.createdAt > x.createdAt ? a : x)).runId;
          return (
            <details key={w} className="card overflow-hidden" open={groups.length === 1 || Boolean(q.worker)}>
              <summary className="fa-worker flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-paper-sunk">
                <span aria-hidden className="fa-chevron text-ink-soft">▸</span>
                <span className="text-[17px] font-semibold">{w}</span>
                <span className="text-[13px] text-ink-soft">{list.filter((a) => a.status === "OPEN").length} open · {residents.length} resident{residents.length === 1 ? "" : "s"}</span>
                {crit > 0 && <span className="text-[13px] font-semibold text-clay">{crit} critical</span>}
                {wl > 0 && <span className="text-[13px] font-semibold text-clay">{wl} overdue</span>}
                {planRun && <a href={`/api/file-assurance/runs/${planRun}/pdf?kind=worker&worker=${encodeURIComponent(w)}`} className="ml-auto text-[13px] font-semibold text-pine-dark underline">Action plan (PDF)</a>}
              </summary>
              <div className="space-y-4 border-t border-line p-4">
                {residents.map(([r, items]) => (
                  <section key={r}>
                    <h3 className="mb-2 text-[14px] font-semibold text-ink-soft">Resident {r} · {items.length} action{items.length === 1 ? "" : "s"}</h3>
                    <ul className="divide-y divide-line rounded-[12px] border border-line">
                      {items.map((a) => (
                        <li key={a.id} className="p-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <Pill value={a.severity} />
                            <span className="font-semibold text-ink">{a.title}</span>
                            <span className={late(a) ? "text-[12.5px] font-semibold text-clay" : "text-[12.5px] text-ink-soft"}>{late(a) ? "Overdue · was due" : "Due"} {shortDate(a.dueAt)}</span>
                          </div>
                          <p className="mt-1 text-[13.5px] text-ink-soft">{a.detail}</p>
                          <p className="mt-1 text-[13.5px] text-pine-dark"><strong>What to do:</strong> {actionFor(a.code)}</p>
                          {a.status === "OPEN" ? (
                            <details className="mt-2">
                              <summary className="inline-flex cursor-pointer rounded-pill bg-pine px-3 py-1 text-[13px] font-semibold text-white">Mark done</summary>
                              <form action={completeActionAction} className="mt-2 flex flex-wrap items-end gap-3">
                                <input type="hidden" name="id" value={a.id} />
                                <div className="min-w-[220px] flex-1">
                                  <label className="label" htmlFor={`exp-${a.id}`}>What you did, or why it happened</label>
                                  <input id={`exp-${a.id}`} name="explanation" maxLength={2000} className="field" placeholder="e.g. LATE ENTRY note added on 2 Dec for the 14 Nov session" />
                                </div>
                                <SubmitButton>Save as done</SubmitButton>
                              </form>
                            </details>
                          ) : (
                            <div className="mt-2 flex flex-wrap items-center gap-3 text-[13.5px] text-positive">
                              <span>Done {a.doneAt ? shortDate(a.doneAt) : ""}{a.explanation ? `: ${a.explanation}` : ""}</span>
                              {!worker && (
                                <form action={reopenActionAction}><input type="hidden" name="id" value={a.id} /><button className="text-[13px] font-semibold text-pine-dark underline">Reopen</button></form>
                              )}
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            </details>
          );
        })}
      </div>
    </DashboardShell>
  );
}
