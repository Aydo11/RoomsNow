import { requireFileAssurance } from "@/lib/file-assurance/access";
import { TODAYS_RULES } from "@/lib/file-assurance/report-pdf";
import { DashboardShell } from "@/components/dashboard-shell";
import { SubmitButton } from "@/components/ui";
import { FaTabs, Pill } from "@/components/file-assurance-ui";
import { completeActionAction, reopenActionAction } from "@/server/actions/file-assurance";
import { shortDate } from "@/lib/format";
import { providerNav } from "../../nav";

export const metadata = { title: "File Assurance actions", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Managers see every action; support workers see only the ones assigned to them. */
export default async function ActionsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const fa = await requireFileAssurance("WORKER");
  const { show } = await searchParams;
  const worker = fa.role === "WORKER";
  const [nav, actions, runs] = await Promise.all([
    providerNav(fa.companyId),
    fa.store.listActions({ ...(worker ? { assigneeUserId: fa.user.id } : {}), ...(show === "done" ? {} : { status: "OPEN" }) }),
    fa.store.listRuns(1),
  ]);
  const latestRun = runs[0]?.id;
  const groups = [...actions.reduce((m, a) => m.set(a.worker, [...(m.get(a.worker) ?? []), a]), new Map<string, typeof actions>())];
  const now = new Date();

  return (
    <DashboardShell title="File Assurance actions" subtitle={worker ? "Actions for the residents you support." : "Every open action, by worker."} nav={nav} active="/provider/file-assurance">
      <FaTabs role={fa.role} active="/provider/file-assurance/actions" />
      <section className="card mb-5 p-5">
        <h2 className="text-[16px] font-semibold">Today&apos;s rules</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-[14px] text-ink">{TODAYS_RULES.map((r) => <li key={r}>{r}</li>)}</ul>
      </section>
      <div className="mb-4 flex gap-3 text-[14px]">
        <a href="?" className={show === "done" ? "text-pine-dark underline" : "font-semibold"}>Open</a>
        <a href="?show=done" className={show === "done" ? "font-semibold" : "text-pine-dark underline"}>Include done</a>
      </div>
      {!actions.length && <p className="rounded-card border border-dashed border-line-strong p-5 text-[15px] text-ink-soft">{worker ? "No actions for you right now. If you expected some, ask your manager to link your login to your name in File Assurance settings." : "No actions to show."}</p>}
      <div className="space-y-6">
        {groups.map(([w, list]) => (
          <section key={w}>
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-[18px] font-semibold">{w}</h2>
              <span className="text-[13px] text-ink-soft">{list.filter((a) => a.status === "OPEN").length} open</span>
              {latestRun && <a href={`/api/file-assurance/runs/${latestRun}/pdf?kind=worker&worker=${encodeURIComponent(w)}`} className="text-[13px] font-semibold text-pine-dark underline">Action plan (PDF)</a>}
            </div>
            <ul className="mt-3 space-y-3">
              {list.map((a) => (
                <li key={a.id} className="card p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{a.residentLabel}</span>
                    <Pill value={a.severity} />
                    <span className="font-semibold text-ink">{a.title}</span>
                    <span className={a.status === "OPEN" && a.dueAt < now ? "text-[13px] font-semibold text-clay" : "text-[13px] text-ink-soft"}>Due {shortDate(a.dueAt)}</span>
                  </div>
                  <p className="mt-1 text-[14px] text-ink-soft">{a.detail}</p>
                  {a.status === "OPEN" ? (
                    <form action={completeActionAction} className="mt-3 flex flex-wrap items-end gap-3">
                      <input type="hidden" name="id" value={a.id} />
                      <div className="min-w-[220px] flex-1">
                        <label className="label" htmlFor={`exp-${a.id}`}>What you did, or why it happened</label>
                        <input id={`exp-${a.id}`} name="explanation" maxLength={2000} className="field" placeholder="e.g. LATE ENTRY note added on 2 Dec for the 14 Nov session" />
                      </div>
                      <SubmitButton className="btn-secondary">Mark done</SubmitButton>
                    </form>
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
    </DashboardShell>
  );
}
