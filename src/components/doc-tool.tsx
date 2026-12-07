"use client";

import { useState } from "react";
import type { DocReport, DocTool } from "@/lib/file-assurance/doc-tools";
import { clsx } from "@/lib/clsx";
import { toast } from "./toast";

/**
 * One document tool (referral checker, evidence pack, incident report...):
 * uploads in, a checked report and an editable draft out. Nothing is kept on
 * RoomsNow; the report stays on this page until it's copied or printed.
 */

type Result = { report: DocReport; notes: string[]; cost: number };
const ACCEPT = ".pdf,.docx,.odt,.rtf,.txt,.xlsx,.csv,.jpg,.jpeg,.png";
const BADGE = { ok: ["Covered", "bg-pine-light text-pine-dark"], gap: ["Gap", "bg-caution-surface text-caution"], risk: ["Risk", "bg-clay-light text-clay"], info: ["Note", "bg-paper-sunk text-ink-soft"] } as const;
const LEVEL = ["bg-pine-light text-pine-dark", "bg-caution-surface text-caution", "bg-clay-light text-clay"];

export function DocToolForm({ tool, balance }: { tool: Omit<DocTool, "task">; balance: number | null }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [draft, setDraft] = useState("");

  async function run(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = new FormData(e.currentTarget);
      data.set("tool", tool.slug);
      const res = await fetch("/api/file-assurance/doc-tool", { method: "POST", body: data });
      const body = await res.json().catch(() => ({ error: "Something went wrong. Try again." }));
      if (!res.ok) return setError([body.error, ...(body.notes ?? [])].filter(Boolean).join(" "));
      setResult(body as Result);
      setDraft((body as Result).report.draft);
      toast.success(body.cost ? `Done. ${body.cost} credits used.` : "Done.");
      setTimeout(() => document.getElementById("dt-report")?.scrollIntoView({ behavior: "smooth" }), 50);
    } catch {
      setError("Couldn't reach RoomsNow. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const r = result?.report;
  let step = 0;
  return (
    <div className="space-y-6">
      <form onSubmit={run} className="card space-y-5 p-5 print:hidden" aria-label={tool.name}>
        {tool.resident && (
          <div>
            <p className="text-[15px] font-semibold text-ink">{++step}. The resident</p>
            <p className="mt-1 text-[13.5px] text-ink-soft">Used to take their details out of the documents before the AI reads them, and put back in the report.</p>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <div><label className="label" htmlFor="dt-name">Full name <span className="text-clay">*</span></label><input id="dt-name" name="name" required maxLength={120} className="field" autoComplete="off" /></div>
              <div><label className="label" htmlFor="dt-address">Address</label><input id="dt-address" name="address" maxLength={400} className="field" autoComplete="off" placeholder="Including postcode" /></div>
            </div>
          </div>
        )}
        {tool.inputs.map((i) => (
          <div key={i.key}>
            <p className="text-[15px] font-semibold text-ink">{++step}. {i.label}{i.required && <span className="text-clay"> *</span>}</p>
            <p className="mt-1 text-[13.5px] text-ink-soft">{i.hint}</p>
            <input name={i.key} type="file" multiple accept={ACCEPT} aria-label={i.label} className="mt-2 block text-[14px]" disabled={busy} />
            {i.paste && <textarea name={`${i.key}Text`} rows={4} maxLength={40_000} aria-label={`${i.label}: or type or paste it here`} className="field mt-2" placeholder="Or type or paste it here" />}
          </div>
        ))}
        <div>
          <label className="label" htmlFor="dt-notes">{tool.notes.label}</label>
          <textarea id="dt-notes" name="notes" rows={2} maxLength={8000} className="field" placeholder={tool.notes.placeholder} />
        </div>
        {error && <p role="alert" className="rounded-card bg-clay-light p-3 text-[14px] text-clay">{error}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className="btn-primary" disabled={busy}>{busy ? "Reading the documents…" : `Run ${tool.name}`}</button>
          <span className="text-[13px] text-ink-faint">{balance === null ? "Admin: not charged" : `${tool.price} credits · you have ${balance}`}{busy && " · usually under a minute, keep this page open"}</span>
        </div>
      </form>

      {r && (
        <section id="dt-report" className="card space-y-5 p-5" aria-label="Report">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <span className={clsx("inline-block rounded-pill px-3 py-1 text-[13px] font-bold", LEVEL[r.level])}>{r.verdict}</span>
              <h2 className="mt-2 text-[18px] font-semibold text-ink">{tool.name}</h2>
              {r.headline && <p className="mt-1 text-[14.5px] text-ink-soft">{r.headline}</p>}
            </div>
            <button type="button" className="btn-secondary print:hidden" onClick={() => window.print()}>Print or save as PDF</button>
          </div>
          {result.notes.length > 0 && (
            <div className="rounded-card bg-caution-surface p-3 text-[13.5px] text-caution">
              <p className="font-semibold">Not read</p>
              <ul className="mt-1 list-disc pl-5">{result.notes.map((m) => <li key={m}>{m}</li>)}</ul>
            </div>
          )}
          {r.sections.map((s) => (
            <div key={s.title}>
              <h3 className="text-[15.5px] font-semibold text-ink">{s.title}</h3>
              <ul className="mt-2 space-y-2">
                {s.items.map((i, n) => (
                  <li key={n} className="flex items-start gap-2 text-[14px] text-ink">
                    <span className={clsx("mt-0.5 shrink-0 rounded-pill px-2 py-0.5 text-[11.5px] font-bold", BADGE[i.status][1])}>{BADGE[i.status][0]}</span>
                    <span>{i.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {tool.draftLabel && draft && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[15.5px] font-semibold text-ink">{tool.draftLabel}</h3>
                <button type="button" className="btn-secondary print:hidden" onClick={() => navigator.clipboard.writeText(draft).then(() => toast.success("Copied."), () => toast.error("Couldn't copy: select the text instead."))}>Copy</button>
              </div>
              <p className="mt-1 text-[13px] text-ink-faint print:hidden">Edit it here before you copy it. Check every fact against the documents.</p>
              <textarea aria-label={tool.draftLabel} className="field mt-2 font-[inherit] print:hidden" rows={Math.min(24, Math.max(8, draft.split("\n").length + 2))} value={draft} onChange={(e) => setDraft(e.target.value)} />
              <p className="hidden whitespace-pre-wrap text-[14px] print:block">{draft}</p>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
