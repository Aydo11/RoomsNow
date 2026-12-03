import Link from "next/link";
import { requireFileAssurance } from "@/lib/file-assurance/access";
import { accessOf } from "@/lib/file-assurance/credits";
import type { RunResult } from "@/lib/file-assurance/run";
import { DashboardShell } from "@/components/dashboard-shell";
import { FaTabs, Pill } from "@/components/file-assurance-ui";
import { shortDate } from "@/lib/format";
import { faNav } from "../nav";

export const metadata = { title: "File Assurance files", robots: { index: false } };
export const dynamic = "force-dynamic";

type Q = { view?: string; y?: string; m?: string; run?: string; r?: string; q?: string };
type Run = { id: string; createdAt: Date; result: RunResult };
type File = { name: string; href: string | null; run: Run; note?: string; rating?: string };

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const ym = (d: Date) => ({ y: String(d.getFullYear()), m: String(d.getMonth() + 1) });
const pdf = (runId: string, q: string) => `/api/file-assurance/runs/${runId}/pdf?${q}`;
const link = (p: Q) => `?${new URLSearchParams(Object.entries(p).filter(([, v]) => v) as [string, string][])}`;

/** The PDFs a check makes. Reports are built from the saved results when downloaded; nothing extra is stored. */
function filesFor(run: Run, ref?: string): File[] {
  const a = accessOf(run.result);
  const date = shortDate(run.createdAt);
  if (a.locked) return [{ name: `Check ${date} (locked)`, href: null, run, note: "Unlock the check to download its reports" }];
  const out: File[] = ref ? [] : [{ name: `Manager summary ${date}.pdf`, href: pdf(run.id, "kind=summary"), run }];
  if (!a.plan) return ref ? [{ name: `Resident plan ${date}.pdf`, href: null, run, note: "Comes with the action plan" }] : out;
  if (!ref) for (const w of new Set(run.result.residents.map((r) => r.worker))) out.push({ name: `Action plan - ${w} ${date}.pdf`, href: pdf(run.id, `kind=worker&worker=${encodeURIComponent(w)}`), run });
  for (const r of run.result.residents.filter((x) => !ref || x.ref === ref)) out.push({ name: `Resident plan - ${r.initials} ${date}.pdf`, href: pdf(run.id, `kind=resident&ref=${r.ref}`), run, rating: r.rating });
  return out;
}

export default async function FilesPage({ searchParams }: { searchParams: Promise<Q> }) {
  const fa = await requireFileAssurance("MANAGER");
  const q = await searchParams;
  const view = q.view === "resident" ? "resident" : "date";
  const [nav, rows] = await Promise.all([faNav(fa), fa.store.listRunFiles()]);
  const runs = rows.map((r) => ({ ...r, result: r.result as unknown as RunResult }));

  // Every resident seen in any check, with their latest initials and worker.
  const residents = new Map<string, { initials: string; worker: string; runs: Run[] }>();
  for (const run of runs) for (const r of run.result.residents) {
    const e = residents.get(r.ref) ?? { initials: r.initials, worker: r.worker, runs: [] };
    e.runs.push(run);
    residents.set(r.ref, e);
  }

  const inMonth = (list: Run[]) => list.filter((r) => ym(r.createdAt).y === q.y && ym(r.createdAt).m === q.m);
  const months = (list: Run[]) => [...new Set(list.map((r) => `${ym(r.createdAt).y}-${ym(r.createdAt).m}`))].map((k) => k.split("-"));

  // Breadcrumb, folders and files for where we are.
  const crumbs: { label: string; href: string }[] = [{ label: view === "date" ? "By date" : "By resident", href: link({ view }) }];
  let folders: { label: string; sub: string; href: string }[] = [];
  let files: File[] = [];
  const needle = (q.q ?? "").trim().toLowerCase();

  if (needle) {
    crumbs.push({ label: `Search “${q.q}”`, href: link({ view, q: q.q }) });
    files = runs.flatMap((r) => filesFor(r)).filter((f) => f.name.toLowerCase().includes(needle));
  } else if (view === "date") {
    if (!q.y) {
      folders = [...new Set(runs.map((r) => ym(r.createdAt).y))].map((y) => ({ label: y, sub: `${runs.filter((r) => ym(r.createdAt).y === y).length} checks`, href: link({ view, y }) }));
    } else if (!q.m) {
      crumbs.push({ label: q.y, href: link({ view, y: q.y }) });
      folders = months(runs.filter((r) => ym(r.createdAt).y === q.y)).map(([y, m]) => ({ label: MONTHS[Number(m) - 1], sub: `${runs.filter((r) => ym(r.createdAt).y === y && ym(r.createdAt).m === m).length} checks`, href: link({ view, y, m }) }));
    } else {
      crumbs.push({ label: q.y, href: link({ view, y: q.y }) }, { label: MONTHS[Number(q.m) - 1] ?? q.m, href: link({ view, y: q.y, m: q.m }) });
      const list = inMonth(runs);
      const run = list.find((r) => r.id === q.run);
      if (!run) folders = list.map((r) => ({ label: `Check ${shortDate(r.createdAt)}`, sub: `${r.result.residents.length} residents${accessOf(r.result).locked ? " · locked" : ""}`, href: link({ view, y: q.y, m: q.m, run: r.id }) }));
      else {
        crumbs.push({ label: `Check ${shortDate(run.createdAt)}`, href: link({ view, y: q.y, m: q.m, run: run.id }) });
        files = filesFor(run);
      }
    }
  } else {
    const res = q.r ? residents.get(q.r) : undefined;
    if (!res) {
      folders = [...residents].sort((a, b) => a[1].initials.localeCompare(b[1].initials)).map(([ref, e]) => ({ label: e.initials, sub: `${e.worker} · ${e.runs.length} check${e.runs.length === 1 ? "" : "s"}`, href: link({ view, r: ref }) }));
    } else if (!q.y || !q.m) {
      crumbs.push({ label: res.initials, href: link({ view, r: q.r }) });
      folders = months(res.runs).map(([y, m]) => ({ label: `${MONTHS[Number(m) - 1]} ${y}`, sub: `${res.runs.filter((r) => ym(r.createdAt).y === y && ym(r.createdAt).m === m).length} checks`, href: link({ view, r: q.r, y, m }) }));
    } else {
      crumbs.push({ label: res.initials, href: link({ view, r: q.r }) }, { label: `${MONTHS[Number(q.m) - 1] ?? q.m} ${q.y}`, href: link({ view, r: q.r, y: q.y, m: q.m }) });
      files = inMonth(res.runs).flatMap((r) => filesFor(r, q.r));
    }
  }

  return (
    <DashboardShell title="File Assurance files" subtitle="Every report your checks have made, in folders. Reports are made fresh when you open them." nav={nav} active="/provider/file-assurance">
      <FaTabs role={fa.role} active="/provider/file-assurance/files" />
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-3">
          <nav aria-label="Folders" className="flex flex-wrap gap-1 rounded-pill bg-paper-sunk p-1 text-[13.5px] font-semibold">
            {(["date", "resident"] as const).map((v) => <Link key={v} href={link({ view: v })} aria-current={view === v ? "page" : undefined} className={view === v ? "rounded-pill bg-pine px-3 py-1 text-white" : "px-3 py-1 text-ink-soft hover:text-ink"}>{v === "date" ? "By date" : "By resident"}</Link>)}
          </nav>
          <form method="get" className="ml-auto flex gap-2">
            <input type="hidden" name="view" value={view} />
            <label htmlFor="files-q" className="sr-only">Search files</label>
            <input id="files-q" name="q" defaultValue={q.q} placeholder="Search initials or worker" className="field h-9 w-56" />
            <button className="btn-secondary h-9">Search</button>
          </form>
        </div>
        <ol className="flex flex-wrap items-center gap-1 border-b border-line px-4 py-2.5 text-[14px]">
          {crumbs.map((c, i) => (
            <li key={c.href} className="flex items-center gap-1">
              {i > 0 && <span aria-hidden className="text-ink-faint">/</span>}
              {i === crumbs.length - 1 ? <span className="font-semibold">{c.label}</span> : <Link href={c.href} className="text-pine-dark hover:underline">{c.label}</Link>}
            </li>
          ))}
        </ol>

        <div className="p-4">
          {folders.length > 0 && (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {folders.map((f) => (
                <li key={f.href}>
                  <Link href={f.href} className="flex items-center gap-3 rounded-[12px] border border-line p-3 transition hover:border-pine hover:bg-paper-sunk">
                    <svg viewBox="0 0 24 24" className="h-8 w-8 flex-none fill-caution" aria-hidden><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h5l2 2h8A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" /></svg>
                    <span className="min-w-0"><span className="block truncate font-semibold">{f.label}</span><span className="block truncate text-[12.5px] text-ink-soft">{f.sub}</span></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {files.length > 0 && (
            <ul className="divide-y divide-line rounded-[12px] border border-line">
              {files.map((f, i) => (
                <li key={i} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                  <svg viewBox="0 0 24 24" className={`h-6 w-6 flex-none ${f.href ? "fill-clay" : "fill-ink-faint"}`} aria-hidden><path d="M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm7 1.5V8h4.5z" /></svg>
                  <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{f.name}</span>
                  {f.rating && <Pill value={f.rating} />}
                  <span className="text-[12.5px] text-ink-soft">{shortDate(f.run.createdAt)}</span>
                  {f.href ? <a href={f.href} className="text-[13.5px] font-semibold text-pine-dark underline">Download</a> : <Link href={`/provider/file-assurance/runs/${f.run.id}`} className="text-[13px] text-ink-soft underline">{f.note}</Link>}
                </li>
              ))}
            </ul>
          )}
          {!folders.length && !files.length && <p className="p-4 text-center text-[14.5px] text-ink-soft">{needle ? "No files match that search." : "Nothing here yet. Files appear after you run a check."}</p>}
        </div>
      </div>
    </DashboardShell>
  );
}
