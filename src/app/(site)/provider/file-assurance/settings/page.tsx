import { db } from "@/lib/db";
import { requireFileAssurance } from "@/lib/file-assurance/access";
import { DEFAULT_COLUMNS, type Field } from "@/lib/file-assurance/records";
import { DashboardShell } from "@/components/dashboard-shell";
import { FormError, FormSuccess, SubmitButton } from "@/components/ui";
import { FaTabs } from "@/components/file-assurance-ui";
import { deleteAllFileAssuranceAction, disconnectCloudAction, saveSettingsAction } from "@/server/actions/file-assurance";
import { CLOUD_LABEL, cloudConfigured, type CloudProvider } from "@/lib/file-assurance/cloud";
import { aiEnabled } from "@/lib/file-assurance/ai";
import { clamavEnabled } from "@/lib/file-assurance/safety";
import { faNav } from "../nav";

export const metadata = { title: "File Audit settings", robots: { index: false } };
export const dynamic = "force-dynamic";

const THRESHOLDS = [
  ["lateNoteDays", "Notes count as late after (days)"],
  ["sameDayNotes", "Flag this many notes created on one day"],
  ["noInPersonDays", "Flag no in-person session for (days)"],
  ["starWithinDays", "Risk assessment due within (days of moving in)"],
  ["gapDays", "Flag gaps in the claim period over (days)"],
  ["repeatedOneLiners", "Flag a one-line note repeated this many times"],
  ["minWords", "Flag notes under (words)"],
  ["disclosureFollowUpDays", "Disclosures need a follow-up within (days)"],
] as const;

const FIELD_LABEL: Record<Field, string> = {
  resident: "Resident", sessionAt: "Session date", createdAt: "Date the note was created", type: "Support type", mode: "Mode", createdBy: "Worker / created by",
  assignedTo: "Assigned to", details: "Note text", area: "Risk area", level: "Risk score", dueAt: "Review due date", updatedAt: "Risk updated on", updatedBy: "Risk updated by",
};

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string; cloud?: string }> }) {
  const fa = await requireFileAssurance("ADMIN");
  const query = await searchParams;
  const [nav, s, connections, staff] = await Promise.all([
    faNav(fa),
    fa.store.settings(),
    fa.store.connections(),
    db.companyStaff.findMany({ where: { companyId: fa.companyId }, select: { userId: true, staffRole: true, user: { select: { firstName: true, lastName: true, email: true } } } }),
    db.toolMember.findMany({ where: { companyId: fa.companyId, acceptedAt: { not: null } }, select: { user: { select: { id: true, firstName: true, lastName: true, email: true } } } }),
  ]).then(([nav, s, connections, companyStaff, toolMembers]) => [nav, s, connections, [
    ...companyStaff,
    ...toolMembers.flatMap((m) => (m.user ? [{ userId: m.user.id, staffRole: "SUPPORT WORKER", user: m.user }] : [])),
  ]] as const);
  const workers = Object.entries(s.workerUsers);

  return (
    <DashboardShell title="File Audit settings" subtitle="Thresholds, your export column names, worker logins and how long results are kept." nav={nav} active="/provider/file-assurance">
      <FaTabs role={fa.role} active="/provider/file-assurance/settings" />
      {query.saved && <div className="mb-5"><FormSuccess message="Settings saved." /></div>}
      {query.cloud === "connected" && <div className="mb-5"><FormSuccess message="Connected. Reports can now be saved there." /></div>}
      {query.cloud === "disconnected" && <div className="mb-5"><FormSuccess message="Disconnected. RoomsNow can no longer reach that storage." /></div>}
      {query.cloud === "failed" && <div className="mb-5"><FormError message="Connecting didn't work. Try again, and allow access when asked." /></div>}
      {query.cloud === "unavailable" && <div className="mb-5"><FormError message="That storage isn't set up on RoomsNow yet." /></div>}
      {query.error === "confirm" && <div className="mb-5"><FormError message="Type DELETE to confirm." /></div>}

      <section className="card mb-6 p-5">
        <h2 className="text-[17px] font-semibold">Your storage</h2>
        <p className="mt-1 text-[13.5px] text-ink-soft">Connect your own Google Drive or OneDrive to save reports there. RoomsNow only sees the folder it creates (Google: &quot;RoomsNow File Audit&quot;; OneDrive: Apps → RoomsNow), never the rest of your files.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {(["GOOGLE", "MICROSOFT"] as CloudProvider[]).map((p) => {
            const c = connections.find((x) => x.provider === p);
            return (
              <div key={p} className="rounded-card border border-line p-4">
                <p className="font-semibold">{CLOUD_LABEL[p]}</p>
                {c ? (
                  <>
                    <p className="mt-1 text-[13px] text-ink-soft">Connected to {c.accountEmail}.{p === "MICROSOFT" ? " Put files in Apps → RoomsNow → Inbox for the weekly check." : ""}</p>
                    <form action={disconnectCloudAction} className="mt-3"><input type="hidden" name="provider" value={p} /><SubmitButton className="btn-secondary">Disconnect</SubmitButton></form>
                  </>
                ) : cloudConfigured(p) ? (
                  <a className="btn-secondary mt-3 inline-flex" href={`/api/file-assurance/cloud/connect?provider=${p}`}>Connect {CLOUD_LABEL[p]}</a>
                ) : (
                  <p className="mt-1 text-[13px] text-ink-faint">Not available yet.</p>
                )}
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-[12.5px] text-ink-faint">Virus scanning: {clamavEnabled() ? "every file is scanned with ClamAV before it's read." : "files with macros, scripts or embedded programs are refused. Files are only read as data and never opened or stored."}</p>
      </section>
      <form action={saveSettingsAction} className="space-y-6">
        <section className="card p-5">
          <h2 className="text-[17px] font-semibold">Extra checks</h2>
          <label className="mt-3 flex items-start gap-3 text-[14px]">
            <input type="checkbox" name="aiReading" defaultChecked={s.aiReading} disabled={!aiEnabled()} className="mt-1" />
            <span><strong>Read notes with AI.</strong> After the rule checks, recent notes are redacted (names to initials; NI numbers, dates of birth and bank details removed) and read by Claude (Anthropic) to spot vague notes, risks missing from the STAR and missed disclosures. Shown as &quot;AI suggests&quot;, never rated critical. Anthropic doesn&apos;t train on this data. Record it in your DPIA before switching on.{aiEnabled() ? "" : " (Not available yet.)"}</span>
          </label>
          <label className="mt-3 flex items-start gap-3 text-[14px]">
            <input type="checkbox" name="weeklyRun" defaultChecked={s.weeklyRun} className="mt-1" />
            <span><strong>Weekly check, Monday mornings.</strong> With OneDrive connected, everything in Apps → RoomsNow → Inbox is checked and the reports saved back to your storage. Without it, owners and managers get a reminder to upload.</span>
          </label>
        </section>
        <section className="card p-5">
          <h2 className="text-[17px] font-semibold">Check thresholds</h2>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            {THRESHOLDS.map(([key, label]) => (
              <div key={key}>
                <label className="label" htmlFor={`t-${key}`}>{label}</label>
                <input id={`t-${key}`} name={key} type="number" min={1} defaultValue={s.thresholds[key]} className="field" />
              </div>
            ))}
            <div className="sm:col-span-2">
              <label className="label" htmlFor="t-shared">Shared login names (comma separated)</label>
              <input id="t-shared" name="sharedLogins" defaultValue={s.thresholds.sharedLogins.join(", ")} className="field" />
            </div>
          </div>
        </section>

        {fa.kind === "provider" && <section className="card p-5">
          <h2 className="text-[17px] font-semibold">Worker logins</h2>
          <p className="mt-1 text-[13.5px] text-ink-soft">Match each worker name as it appears in your records to their RoomsNow login, so they see their own actions and get emails. Staff with the Staff role are support workers; Managers and Owners see everything.</p>
          <div className="mt-3 space-y-3">
            {workers.map(([name, userId], i) => (
              <div key={name} className="grid gap-3 sm:grid-cols-2">
                <input aria-label="Name in records" name={`workerName_${i}`} defaultValue={name} className="field" />
                <select aria-label="RoomsNow login" name={`worker_${i}`} defaultValue={userId} className="field">
                  <option value="">Remove</option>
                  {staff.map((m) => <option key={m.userId} value={m.userId}>{m.user.firstName} {m.user.lastName} ({m.user.email}) · {m.staffRole.toLowerCase()}</option>)}
                </select>
              </div>
            ))}
            <div className="grid gap-3 sm:grid-cols-2">
              <input aria-label="New worker name in records" name="newWorkerName" placeholder="Name as it appears in records, e.g. Amy Lee" className="field" />
              <select aria-label="New worker login" name="newWorkerUser" defaultValue="" className="field">
                <option value="">Choose a login</option>
                {staff.map((m) => <option key={m.userId} value={m.userId}>{m.user.firstName} {m.user.lastName} ({m.user.email})</option>)}
              </select>
            </div>
            <p className="text-[12.5px] text-ink-faint">To add a worker who doesn&apos;t have a login yet, <a href="/provider/settings#team" className="underline">invite them as a support worker</a> first.</p>
          </div>
        </section>}

        <section className="card p-5">
          <h2 className="text-[17px] font-semibold">Column names in your exports</h2>
          <p className="mt-1 text-[13.5px] text-ink-soft">RMS exports are recognised automatically. If another system&apos;s CSV or Excel file wasn&apos;t checked, enter its column headings here once (comma separated if there are several).</p>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            {(Object.keys(DEFAULT_COLUMNS) as Field[]).map((f) => (
              <div key={f}>
                <label className="label" htmlFor={`col-${f}`}>{FIELD_LABEL[f]}</label>
                <input id={`col-${f}`} name={`col_${f}`} defaultValue={(s.columns[f] ?? []).join(", ")} placeholder={DEFAULT_COLUMNS[f].slice(0, 2).join(", ")} className="field" />
              </div>
            ))}
          </div>
        </section>

        <section className="card p-5">
          <h2 className="text-[17px] font-semibold">Retention and replies</h2>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="ret">Keep results for (years)</label>
              <input id="ret" name="retentionYears" type="number" min={1} max={15} defaultValue={s.retentionYears} className="field" />
              <p className="mt-1 text-[12px] text-ink-faint">7 years matches Housing Benefit evidence needs. Older results are deleted automatically.</p>
            </div>
            <div>
              <label className="label" htmlFor="reply">Reply-to email for action plans</label>
              <input id="reply" name="replyTo" type="email" defaultValue={s.replyTo ?? ""} className="field" placeholder="manager@yourorganisation.org" />
            </div>
          </div>
        </section>
        <SubmitButton>Save settings</SubmitButton>
      </form>

      <section className="card mt-8 border-clay/40 p-5">
        <h2 className="text-[17px] font-semibold text-clay">Delete all File Audit data</h2>
        <p className="mt-1 text-[14px] text-ink-soft">Removes every check, action, setting and the audit trail for your organisation. This can&apos;t be undone. Your own records are never touched.</p>
        <form action={deleteAllFileAssuranceAction} className="mt-3 flex flex-wrap items-end gap-3">
          <div>
            <label className="label" htmlFor="confirm-del">Type DELETE to confirm</label>
            <input id="confirm-del" name="confirm" className="field" autoComplete="off" />
          </div>
          <SubmitButton className="btn-secondary">Delete everything</SubmitButton>
        </form>
      </section>
    </DashboardShell>
  );
}
