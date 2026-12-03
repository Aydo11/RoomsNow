import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/rbac";
import { faStore } from "@/lib/file-assurance/store";
import { londonDay } from "@/lib/file-assurance/execute";
import { DashboardShell, DataTable } from "@/components/dashboard-shell";
import { FormError, FormSuccess, SubmitButton } from "@/components/ui";
import { giveFaCreditsAction } from "@/server/actions/admin-fa-credits";
import { GIFT_MAX } from "@/lib/file-assurance/credits";
import { adminNav } from "../nav";

export const metadata = { title: "Give File Audit credits" };
export const dynamic = "force-dynamic";

export default async function FileAuditCreditsPage({ searchParams }: { searchParams: Promise<{ q?: string; given?: string }> }) {
  await requireAdmin();
  const { q: rawQ, given } = await searchParams;
  const q = rawQ?.trim().slice(0, 100);
  const day = londonDay();
  const [nav, active, companies] = await Promise.all([
    adminNav(),
    db.company.count({ where: { status: "ACTIVE" } }),
    db.company.findMany({
      where: q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { tradingName: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }] } : undefined,
      orderBy: q ? { name: "asc" } : { createdAt: "desc" },
      take: q ? 50 : 15,
      select: { id: true, name: true, email: true, status: true },
    }),
  ]);
  const balances = await Promise.all(companies.map((c) => faStore(db, c.id).credits(day).then((w) => w.balance)));
  const [each, count] = given?.includes("x") ? given.split("x").map(Number) : [];

  return (
    <DashboardShell title="Give File Audit credits" subtitle="Add free credits to a provider's File Audit balance. No payment is taken and credits don't expire." nav={nav} active="/admin/file-audit-credits">
      {each ? <div className="mb-5"><FormSuccess message={`Gave ${each} credit${each === 1 ? "" : "s"} to ${count} provider${count === 1 ? "" : "s"}.`} /></div> : null}
      {given === "invalid" && <div className="mb-5"><FormError message={`Enter a whole number of credits from 1 to ${GIFT_MAX}.`} /></div>}
      {given === "none" && <div className="mb-5"><FormError message="No provider matched, so no credits were given." /></div>}

      <form action={giveFaCreditsAction} className="card mb-6 flex flex-wrap items-end gap-3 p-5">
        <input type="hidden" name="scope" value="all" />
        <div>
          <label className="label" htmlFor="gift-all">Give every active provider ({active})</label>
          <input id="gift-all" name="credits" type="number" min={1} max={GIFT_MAX} step={1} defaultValue={20} required className="field w-32" />
        </div>
        <p className="pb-2 text-[13.5px] text-ink-soft">credits each. Good for a launch offer, e.g. after the File Audit mailshot.</p>
        <SubmitButton className="btn-primary" pendingLabel="Giving credits…">Give to all {active}</SubmitButton>
      </form>

      <form className="mb-3 flex max-w-xl gap-2" method="get">
        <label className="sr-only" htmlFor="credit-search">Find a provider</label>
        <input id="credit-search" className="field" type="search" name="q" defaultValue={q} placeholder="Search provider name or email" />
        <button className="btn-secondary" type="submit">Search</button>
      </form>
      {companies.length ? (
        <DataTable head={["Provider", "Balance", "Give credits"]}>
          {companies.map((c, i) => (
            <tr key={c.id}>
              <td className="px-4 py-3 font-medium">{c.name}<div className="text-[12px] font-normal text-ink-faint">{c.email}{c.status !== "ACTIVE" ? ` · ${c.status.toLowerCase()}` : ""}</div></td>
              <td className="px-4 py-3 tabular-nums">{balances[i]}</td>
              <td className="px-4 py-3">
                <form action={giveFaCreditsAction} className="flex items-center gap-2">
                  <input type="hidden" name="companyId" value={c.id} />
                  {q && <input type="hidden" name="q" value={q} />}
                  <label className="sr-only" htmlFor={`gift-${c.id}`}>Credits for {c.name}</label>
                  <input id={`gift-${c.id}`} name="credits" type="number" min={1} max={GIFT_MAX} step={1} defaultValue={20} required className="field w-24" />
                  <SubmitButton className="btn-secondary" pendingLabel="Giving…">Give</SubmitButton>
                </form>
              </td>
            </tr>
          ))}
        </DataTable>
      ) : <p className="text-[14px] text-ink-faint">{q ? "No providers matched that search." : "No providers yet."}</p>}
    </DashboardShell>
  );
}
