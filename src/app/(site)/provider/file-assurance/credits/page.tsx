import { requireFileAssurance } from "@/lib/file-assurance/access";
import { CUSTOM, EXAMPLES, freeText, MAX_PRICE, PACKS, price, TIERS } from "@/lib/file-assurance/credits";
import { londonDay } from "@/lib/file-assurance/execute";
import { DashboardShell } from "@/components/dashboard-shell";
import { FormError, FormSuccess, SubmitButton } from "@/components/ui";
import { FaTabs } from "@/components/file-assurance-ui";
import { SuccessCelebration } from "@/components/success-celebration";
import { buyCreditsAction } from "@/server/actions/file-assurance";
import { shortDate } from "@/lib/format";
import { faNav } from "../nav";
import { docTool } from "@/lib/file-assurance/doc-tools";

export const metadata = { title: "Buy audit credits", robots: { index: false } };
export const dynamic = "force-dynamic";

const pounds = (pence: number) => `£${(pence / 100).toFixed(pence % 100 ? 2 : 0)}`;
const REASON: Record<string, string> = { admin_gift: "Free credits from RoomsNow", free_daily: "Free daily audit", unlock: "Unlocked a check", add_plan: "Added an action plan", "refund:ai_unavailable": "Refund (AI didn't answer)" };
const reasonLabel = (r: string) => REASON[r] ?? (r.startsWith("free_daily") ? `Free ${r.split(":")[1] ?? ""} audit` : r.startsWith("purchase") ? "Bought credits" : r.startsWith("doc_tool:") ? (docTool(r.slice(9))?.name ?? "Document tool") : r.startsWith("audit:") ? `Audit: ${r.slice(6).replace("+plan", " + action plan")}` : r);

export default async function CreditsPage({ searchParams }: { searchParams: Promise<{ credits?: string }> }) {
  const fa = await requireFileAssurance("MANAGER");
  const q = await searchParams;
  const [nav, wallet, history] = await Promise.all([faNav(fa), fa.store.credits(londonDay()), fa.store.creditHistory(20)]);

  return (
    <DashboardShell title="Audit credits" subtitle="Buy as many as you need. Credits don't expire." nav={nav} active="/provider/file-assurance">
      <FaTabs role={fa.role} active="/provider/file-assurance/credits" />
      {q.credits === "complete" && <><SuccessCelebration kind="credits-purchase" clearQueryParam="credits" /><div className="mb-5"><FormSuccess message="Payment received. Your credits will appear below in a few seconds (refresh if not)." /></div></>}
      {q.credits === "failed" && <div className="mb-5"><FormError message="Payments aren't available right now. Try again later." /></div>}
      {q.credits === "invalid" && <div className="mb-5"><FormError message={`Choose a pack, or between ${CUSTOM.min} and ${CUSTOM.max} credits.`} /></div>}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="card p-5">
          <span className="text-[12.5px] font-semibold uppercase tracking-wide text-ink-soft">Your balance</span>
          <p className="mt-1 text-[36px] font-bold tabular-nums">{fa.siteAdmin ? "Unlimited" : wallet.balance}</p>
          <p className="text-[13.5px] text-ink-soft">{fa.siteAdmin ? "RoomsNow admins aren't charged." : freeText(wallet.freeLeft)}</p>
        </div>
        <div className="card p-5">
          <span className="text-[12.5px] font-semibold uppercase tracking-wide text-ink-soft">How audits are priced</span>
          <p className="mt-2 text-[14px] text-ink-soft">The machine weighs your files first: residents, support notes, risk assessment entries, documents and words. You see the exact price before you pull the lever. One resident's whole file, however many years, never costs more than {MAX_PRICE} credits (about {pounds(MAX_PRICE * CUSTOM.pencePerCredit)}) with the action plan.</p>
        </div>
      </div>

      <div className="card mt-3 overflow-x-auto">
        <table className="w-full text-[14px]">
          <thead><tr className="border-b border-line text-left text-[12.5px] text-ink-soft"><th className="px-4 py-2 font-semibold">Example</th>{Object.values(TIERS).map((t) => <th key={t.label} className="px-3 py-2 text-right font-semibold">{t.label.replace(" audit", "")}</th>)}<th className="px-4 py-2 text-right font-semibold">Intense + plan</th></tr></thead>
          <tbody className="divide-y divide-line tabular-nums">
            {EXAMPLES.map((e) => (
              <tr key={e.label}>
                <td className="px-4 py-2">{e.label}</td>
                {(Object.keys(TIERS) as (keyof typeof TIERS)[]).map((t) => <td key={t} className="px-3 py-2 text-right">{pounds(price(t, false, e.work) * CUSTOM.pencePerCredit)}</td>)}
                <td className="px-4 py-2 text-right font-semibold">{pounds(price("INTENSE", true, e.work) * CUSTOM.pencePerCredit)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="border-t border-line px-4 py-2 text-[12.5px] text-ink-soft">At {pounds(CUSTOM.pencePerCredit)} a credit. Packs bring the price down. Up to {TIERS.OVERSIGHT.maxFiles} files for Oversight, {TIERS.MILD.maxFiles} for Mild and {TIERS.INTENSE.maxFiles} for Intense in one go.</p>
      </div>

      {!fa.siteAdmin && (
        <>
          <h2 className="mt-8 text-[20px]">Packs</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {Object.entries(PACKS).map(([k, p], i) => (
              <form key={k} action={buyCreditsAction} className={`card buy-pack flex flex-col gap-2 p-5 ${i === 1 ? "border-pine" : ""}`} style={{ animationDelay: `${i * 80}ms` }}>
                <input type="hidden" name="pack" value={k} />
                {i === 1 && <span className="w-fit rounded-pill bg-pine-light px-2.5 py-0.5 text-[12px] font-bold text-pine-dark">Most popular</span>}
                <span className="text-[24px] font-bold">{p.credits} credits</span>
                <span className="text-[15px]">{pounds(p.amount)} <span className="text-[13px] text-ink-soft">· {pounds(Math.round(p.amount / p.credits))} a credit</span></span>
                <span className="text-[13px] text-ink-soft">About {Math.floor(p.credits / price("INTENSE", true, EXAMPLES[0].work))} Intense audits with plans of 3 months&apos; notes</span>
                <SubmitButton className="btn-primary buy-btn mt-auto" pendingLabel="Opening checkout…">Buy {p.credits} credits</SubmitButton>
              </form>
            ))}
          </div>

          <form action={buyCreditsAction} className="card mt-3 flex flex-wrap items-end gap-3 p-5">
            <div>
              <label className="label" htmlFor="buy-credits">Or buy any amount</label>
              <input id="buy-credits" name="credits" type="number" min={CUSTOM.min} max={CUSTOM.max} step={1} defaultValue={30} required className="field w-40" />
            </div>
            <p className="pb-2 text-[14px] text-ink-soft">{pounds(CUSTOM.pencePerCredit)} a credit, from {CUSTOM.min} to {CUSTOM.max}. Packs work out cheaper.</p>
            <SubmitButton className="btn-primary buy-btn" pendingLabel="Opening checkout…">Buy credits</SubmitButton>
          </form>
        </>
      )}

      <h2 className="mt-8 text-[20px]">History</h2>
      {history.length ? (
        <ul className="card mt-3 divide-y divide-line">
          {history.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-[14px]">
              <span>{reasonLabel(h.reason)}</span>
              <span className="flex gap-4"><span className="text-ink-soft">{shortDate(h.createdAt)}</span><span className={`w-16 text-right font-semibold tabular-nums ${h.delta > 0 ? "text-positive" : ""}`}>{h.delta > 0 ? `+${h.delta}` : h.delta || "free"}</span></span>
            </li>
          ))}
        </ul>
      ) : <p className="mt-2 text-[14px] text-ink-soft">No credit activity yet.</p>}
    </DashboardShell>
  );
}
