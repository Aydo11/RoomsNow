"use client";

import { useState } from "react";
import type { Slot } from "@/lib/file-assurance/form-fill";
import { toast } from "./toast";

/**
 * Form Filler: blank form + resident documents in, the same Word form out.
 * The answers come back first so the worker can check and change them; the
 * file is only written when they press Download. Nothing is kept on RoomsNow.
 */

type Answer = Slot & { value: string };
type Result = { slots: Answer[]; missing: string[]; notes: string[]; cost: number };
const ACCEPT = ".pdf,.docx,.odt,.rtf,.txt,.xlsx,.csv,.jpg,.jpeg,.png";

export function FormFiller({ price, balance }: { price: number; balance: number | null }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [template, setTemplate] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [showEmpty, setShowEmpty] = useState(false);

  async function fill(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/file-assurance/form-fill", { method: "POST", body: new FormData(e.currentTarget) });
      const body = await res.json().catch(() => ({ error: "Something went wrong. Try again." }));
      if (!res.ok) return setError([body.error, ...(body.notes ?? [])].filter(Boolean).join(" "));
      setResult(body as Result);
      toast.success(body.cost ? `Form filled. ${body.cost} credits used.` : "Form filled.");
      setTimeout(() => document.getElementById("ff-answers")?.scrollIntoView({ behavior: "smooth" }), 50);
    } catch {
      setError("Couldn't reach RoomsNow. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    if (!result || !template) return;
    const data = new FormData();
    data.set("template", template);
    data.set("values", JSON.stringify(Object.fromEntries(result.slots.map((s) => [s.id, s.value]))));
    const res = await fetch("/api/file-assurance/form-fill/file", { method: "POST", body: data });
    if (!res.ok) return toast.error((await res.json().catch(() => null))?.error ?? "The form couldn't be made. Try again.");
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = `${template.name.replace(/\.docx$/i, "")} - ${name || "resident"} - ${new Date().toISOString().slice(0, 10)}.docx`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  const set = (id: string, value: string) => setResult((r) => (r ? { ...r, slots: r.slots.map((s) => (s.id === id ? { ...s, value } : s)) } : r));
  const filled = result?.slots.filter((s) => s.value).length ?? 0;
  const shown = result?.slots.filter((s) => showEmpty || s.value) ?? [];

  return (
    <div className="space-y-6">
      <form onSubmit={fill} className="card space-y-5 p-5" aria-label="Form Filler">
        <div>
          <p className="text-[15px] font-semibold text-ink">1. Your blank form</p>
          <p className="mt-1 text-[13.5px] text-ink-soft">Any Word (.docx) form: needs assessment, risk assessment, support plan, licence, incident form, warning letter. Your logo and layout stay as they are.</p>
          <input name="template" type="file" accept=".docx" required className="mt-2 block text-[14px]" onChange={(e) => { setTemplate(e.target.files?.[0] ?? null); setResult(null); }} disabled={busy} />
        </div>
        <div>
          <p className="text-[15px] font-semibold text-ink">2. The resident</p>
          <p className="mt-1 text-[13.5px] text-ink-soft">These go straight into the form and are never sent to the AI.</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <div><label className="label" htmlFor="ff-name">Full name <span className="text-clay">*</span></label><input id="ff-name" name="name" required maxLength={120} className="field" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div><label className="label" htmlFor="ff-dob">Date of birth</label><input id="ff-dob" name="dob" maxLength={40} className="field" placeholder="dd/mm/yyyy" autoComplete="off" /></div>
            <div><label className="label" htmlFor="ff-ni">NI number</label><input id="ff-ni" name="ni" maxLength={20} className="field" autoComplete="off" /></div>
            <div><label className="label" htmlFor="ff-phone">Phone</label><input id="ff-phone" name="phone" maxLength={40} className="field" autoComplete="off" /></div>
            <div className="sm:col-span-2"><label className="label" htmlFor="ff-address">Address (one line each, postcode last)</label><textarea id="ff-address" name="address" rows={3} maxLength={400} className="field" autoComplete="off" /></div>
          </div>
        </div>
        <div>
          <p className="text-[15px] font-semibold text-ink">3. What to fill it from</p>
          <label className="label mt-2" htmlFor="ff-sources">Their documents: referral, risk assessment, support plan, Support Roadmap, session notes (up to 10)</label>
          <input id="ff-sources" name="sources" type="file" multiple accept={ACCEPT} className="block text-[14px]" disabled={busy} />
          <label className="label mt-3" htmlFor="ff-notes">Anything else for this form (optional)</label>
          <textarea id="ff-notes" name="notes" rows={3} maxLength={8000} className="field" placeholder="e.g. Missed session on 3 Dec at 2pm. New appointment Wed 10 Dec, 11am, at the office. Call me on 0121 …" />
        </div>
        {error && <p role="alert" className="rounded-card bg-clay-light p-3 text-[14px] text-clay">{error}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className="btn-primary" disabled={busy}>{busy ? "Filling in the form…" : "Fill in the form"}</button>
          <span className="text-[13px] text-ink-faint">{balance === null ? "Admin: not charged" : `${price} credits · you have ${balance}`}{busy && " · usually under a minute, keep this page open"}</span>
        </div>
      </form>

      {result && (
        <section id="ff-answers" className="card space-y-4 p-5" aria-label="Answers">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[18px] font-semibold text-ink">Check the answers</h2>
              <p className="text-[13.5px] text-ink-soft">{filled} of {result.slots.length} blanks filled. Change anything here, then download. Signatures are left for signing by hand.</p>
            </div>
            <button type="button" className="btn-primary" onClick={download}>Download filled form (.docx)</button>
          </div>
          {[...result.notes, ...result.missing].length > 0 && (
            <div className="rounded-card bg-caution-surface p-3 text-[13.5px] text-caution">
              <p className="font-semibold">Still to find</p>
              <ul className="mt-1 list-disc pl-5">{[...result.missing, ...result.notes].map((m) => <li key={m}>{m}</li>)}</ul>
            </div>
          )}
          <label className="flex items-center gap-2 text-[13.5px] text-ink-soft"><input type="checkbox" checked={showEmpty} onChange={(e) => setShowEmpty(e.target.checked)} /> Show blanks left empty too</label>
          <ul className="space-y-3">
            {shown.map((s) => (
              <li key={s.id}>
                {s.kind === "tick" ? (
                  <label className="flex items-start gap-2 text-[14px] text-ink"><input type="checkbox" className="mt-1" checked={s.value === "tick"} onChange={(e) => set(s.id, e.target.checked ? "tick" : "")} /> {s.label}</label>
                ) : (
                  <>
                    <label className="label" htmlFor={`ff-${s.id}`}>{s.label}</label>
                    <textarea id={`ff-${s.id}`} className="field" rows={Math.min(8, Math.max(1, Math.ceil(s.value.length / 90)))} value={s.value} onChange={(e) => set(s.id, e.target.value)} />
                  </>
                )}
              </li>
            ))}
          </ul>
          <button type="button" className="btn-primary" onClick={download}>Download filled form (.docx)</button>
        </section>
      )}
    </div>
  );
}
