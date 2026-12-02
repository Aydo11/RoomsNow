import { requireFileAssurance } from "@/lib/file-assurance/access";
import { DashboardShell, DataTable } from "@/components/dashboard-shell";
import { FaTabs } from "@/components/file-assurance-ui";
import { db } from "@/lib/db";
import { providerNav } from "../../nav";

export const metadata = { title: "File Assurance audit trail", robots: { index: false } };
export const dynamic = "force-dynamic";

const LABEL: Record<string, string> = {
  "run.created": "Ran a check", "run.viewed": "Viewed a check", "run.signed_off": "Signed off a check", "report.exported": "Downloaded a report",
  "action.completed": "Marked an action done", "action.reopened": "Reopened an action", "settings.changed": "Changed settings", "workers.emailed": "Emailed workers",
};

export default async function AuditPage() {
  const fa = await requireFileAssurance("ADMIN");
  const [nav, { rows, intact }] = await Promise.all([providerNav(fa.companyId), fa.store.listAudit(300)]);
  const people = await db.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.actorId).filter(Boolean) as string[])] } }, select: { id: true, firstName: true, lastName: true } });
  const who = (id: string | null) => people.find((p) => p.id === id) ?? null;

  return (
    <DashboardShell title="File Assurance audit trail" subtitle="Who ran, viewed, signed off and downloaded what, and when." nav={nav} active="/provider/file-assurance">
      <FaTabs role={fa.role} active="/provider/file-assurance/audit" />
      <p className={`mb-4 rounded-card p-3 text-[14px] font-semibold ${intact ? "bg-positive-surface text-positive" : "bg-clay-light text-clay"}`}>
        {intact ? "Audit trail intact: every entry's fingerprint matches the one before it." : "Warning: the audit trail doesn't match its fingerprints. Contact RoomsNow support."}
      </p>
      <DataTable head={["When", "Who", "What", "Details"]}>
        {rows.map((r) => {
          const p = who(r.actorId);
          const d = (r.detail ?? {}) as Record<string, unknown>;
          return (
            <tr key={r.id}>
              <td className="px-4 py-3 text-[13px] tabular-nums">{r.createdAt.toLocaleString("en-GB", { timeZone: "Europe/London", dateStyle: "medium", timeStyle: "short" })}</td>
              <td className="px-4 py-3">{p ? `${p.firstName} ${p.lastName}` : "System"}</td>
              <td className="px-4 py-3">{LABEL[r.action] ?? r.action}</td>
              <td className="px-4 py-3 text-[12.5px] text-ink-soft">{[d.kind, d.worker, Array.isArray(d.files) ? `${d.files.length} files` : null, d.runId ? `check ${String(d.runId).slice(-6)}` : null].filter(Boolean).join(" · ")}</td>
            </tr>
          );
        })}
      </DataTable>
      <p className="mt-3 font-mono text-[11px] text-ink-faint">Latest fingerprint: {rows[0]?.hash ?? "none"}</p>
    </DashboardShell>
  );
}
