"use client";

import { useEffect, useState } from "react";
import type { Slot } from "@/lib/file-assurance/form-fill";
import { clsx } from "@/lib/clsx";
import { Dropzone } from "./dropzone";
import { toast } from "./toast";

/**
 * Form Filler: blank form + resident details + their documents in, the same
 * Word form out. The details the worker types (address, dates, room...) go
 * into every blank that asks for them, on our server, never to the AI. The
 * answers come back first to check; the file is only written on Download.
 * Details and documents stay on the page so a whole sign-up pack can be done
 * one form after another. Nothing is kept on RoomsNow.
 */

type Answer = Slot & { value: string };
type Result = { slots: Answer[]; missing: string[]; notes: string[]; cost: number };
type Details = Record<(typeof GROUPS)[number]["fields"][number]["key"], string>;
const ACCEPT = ".pdf,.docx,.odt,.rtf,.txt,.xlsx,.csv,.jpg,.jpeg,.png";

const GROUPS = [
  {
    title: "About them",
    icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
    fields: [
      { key: "name", label: "Full name", required: true },
      { key: "dob", label: "Date of birth", placeholder: "dd/mm/yyyy" },
      { key: "ni", label: "NI number", placeholder: "AB 12 34 56 C" },
      { key: "phone", label: "Phone" },
      { key: "email", label: "Email" },
    ],
  },
  {
    title: "Their home",
    icon: "M3 11l9-7 9 7M5 10v10h14V10",
    fields: [
      { key: "address", label: "Address here", area: true, placeholder: "One line each, postcode last" },
      { key: "room", label: "Room" },
      { key: "moveIn", label: "Move-in date", placeholder: "dd/mm/yyyy" },
      { key: "previous", label: "Previous address", area: true },
    ],
  },
  {
    title: "This form",
    icon: "M8 3v3M16 3v3M4 8h16M5 5h14v15H5z",
    fields: [
      { key: "worker", label: "Completed by" },
      { key: "formDate", label: "Date on the form", placeholder: "dd/mm/yyyy" },
      { key: "appointment", label: "Next appointment", placeholder: "e.g. Wed 10 Dec, 11am, at the office" },
    ],
  },
] as const;

const WORKING = ["Reading your form", "Finding every blank", "Reading their documents", "Matching answers to blanks", "Putting their details in"];

function Step({ n, title, hint, done, children }: { n: number; title: string; hint: string; done?: boolean; children: React.ReactNode }) {
  return (
    <section className="card overflow-hidden p-0">
      <div className="flex items-center gap-3 border-b border-line bg-paper-sunk/60 px-5 py-3.5">
        <span aria-hidden="true" className={clsx("grid h-8 w-8 shrink-0 place-items-center rounded-full text-[14px] font-bold transition-colors", done ? "bg-pine text-white" : "bg-[#ffc857] text-[#1d2633]")}>
          {done ? "✓" : n}
        </span>
        <div>
          <h2 className="text-[16px] font-semibold text-ink">{title}</h2>
          <p className="text-[13px] text-ink-soft">{hint}</p>
        </div>
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

function Ring({ value, total }: { value: number; total: number }) {
  const pct = total ? Math.round((value / total) * 100) : 0;
  return (
    <div className="relative h-16 w-16 shrink-0" role="img" aria-label={`${pct}% of blanks filled`}>
      <svg viewBox="0 0 36 36" className="h-16 w-16 -rotate-90">
        <circle cx="18" cy="18" r="15.5" fill="none" strokeWidth="4" className="stroke-paper-sunk" />
        <circle cx="18" cy="18" r="15.5" fill="none" strokeWidth="4" strokeLinecap="round" className="stroke-pine transition-[stroke-dasharray] duration-700" strokeDasharray={`${(pct / 100) * 97.4} 97.4`} />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-[14px] font-bold text-ink">{pct}%</span>
    </div>
  );
}

export function FormFiller({ price, balance, worker }: { price: number; balance: number | null; worker: string }) {
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const [error, setError] = useState("");
  const [template, setTemplate] = useState<File | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [details, setDetails] = useState<Details>(() => ({ ...Object.fromEntries(GROUPS.flatMap((g) => g.fields.map((f) => [f.key, ""]))), worker, formDate: new Date().toLocaleDateString("en-GB") }) as Details);
  const [result, setResult] = useState<Result | null>(null);
  const [view, setView] = useState<"filled" | "empty" | "all">("filled");
  const [done, setDone] = useState(0);

  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setTick((n) => n + 1), 2600);
    return () => clearInterval(t);
  }, [busy]);

  const given = Object.values(details).filter((v) => v.trim()).length;
  const first = details.name.trim().split(/\s+/)[0] || "them";

  async function fill(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const file = data.get("template");
    if (!(file instanceof File) || !file.size) return setError("Add the blank form first (step 1).");
    setBusy(true);
    setTick(0);
    setError("");
    try {
      const res = await fetch("/api/file-assurance/form-fill", { method: "POST", body: data });
      const body = await res.json().catch(() => ({ error: "Something went wrong. Try again." }));
      if (!res.ok) return setError([body.error, ...(body.notes ?? [])].filter(Boolean).join(" "));
      setTemplate(file);
      setResult(body as Result);
      setView("filled");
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
    a.download = `${template.name.replace(/\.docx$/i, "")} - ${details.name || "resident"} - ${new Date().toISOString().slice(0, 10)}.docx`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    setDone((n) => n + 1);
  }

  function another() {
    setResult(null);
    setTemplate(null);
    setFormKey((k) => k + 1);
    document.getElementById("ff-start")?.scrollIntoView({ behavior: "smooth" });
  }

  const set = (id: string, value: string) => setResult((r) => (r ? { ...r, slots: r.slots.map((s) => (s.id === id ? { ...s, value } : s)) } : r));
  const filled = result?.slots.filter((s) => s.value).length ?? 0;
  const shown = result?.slots.filter((s) => (view === "all" ? true : view === "filled" ? s.value : !s.value)) ?? [];

  return (
    <div className="space-y-5">
      {done > 0 && (
        <p className="rounded-card bg-pine-light px-4 py-3 text-[14px] font-semibold text-pine-dark" role="status">
          {done} form{done === 1 ? "" : "s"} done for {first}. Their details and documents are still here, so the next form is quicker.
        </p>
      )}
      <form id="ff-start" onSubmit={fill} className="space-y-5" aria-label="Form Filler">
        <Step n={1} title="The blank form" hint="Any Word (.docx) form: needs assessment, licence, support plan, incident form, warning letter. Your logo and layout stay as they are." done={Boolean(template)}>
          <Dropzone key={formKey} name="template" accept=".docx" multiple={false} maxFiles={1} hint="One .docx form. A PDF? Open it in Word and save as .docx first." />
        </Step>

        <Step n={2} title={`About ${details.name.trim() ? first : "the resident"}`} hint="Type these once. They go exactly into every form that asks for them, and never to the AI." done={Boolean(details.name.trim())}>
          <div className="mb-4 flex items-center gap-3">
            <div className="h-2 flex-1 overflow-hidden rounded-pill bg-paper-sunk">
              <div className="h-full rounded-pill bg-pine transition-[width] duration-500" style={{ width: `${(given / Object.keys(details).length) * 100}%` }} />
            </div>
            <span className="text-[12.5px] font-semibold text-ink-soft">{given} of {Object.keys(details).length} details</span>
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            {GROUPS.map((g) => (
              <fieldset key={g.title} className="rounded-card border border-line p-4">
                <legend className="flex items-center gap-2 px-1 text-[13px] font-bold uppercase tracking-[0.06em] text-ink-soft">
                  <svg viewBox="0 0 24 24" className="h-4 w-4 text-pine" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={g.icon} /></svg>
                  {g.title}
                </legend>
                <div className="space-y-3">
                  {g.fields.map((f) => {
                    const props = {
                      id: `ff-${f.key}`,
                      name: f.key,
                      className: clsx("field", details[f.key].trim() && "border-pine/60"),
                      autoComplete: "off",
                      placeholder: "placeholder" in f ? f.placeholder : undefined,
                      required: "required" in f,
                      value: details[f.key],
                      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDetails((d) => ({ ...d, [f.key]: e.target.value })),
                    };
                    return (
                      <div key={f.key}>
                        <label className="label" htmlFor={props.id}>{f.label}{"required" in f && <span className="text-clay"> *</span>}</label>
                        {"area" in f ? <textarea {...props} rows={2} maxLength={400} /> : <input {...props} maxLength={f.key === "email" ? 254 : 200} />}
                      </div>
                    );
                  })}
                </div>
              </fieldset>
            ))}
          </div>
        </Step>

        <Step n={3} title="What to fill the rest from" hint="Their documents answer the other questions. Up to 10 files." done={false}>
          <Dropzone name="sources" accept={ACCEPT} maxFiles={10} hint="Referral, risk assessment, support plan, Support Roadmap, session notes" />
          <label className="label mt-4" htmlFor="ff-notes">Anything else for this form (optional)</label>
          <textarea id="ff-notes" name="notes" rows={3} maxLength={8000} className="field" placeholder="e.g. Missed session on 3 Dec at 2pm. Rent arrears £120, agreed £5 a week." />
        </Step>

        {error && <p role="alert" className="rounded-card bg-clay-light p-3 text-[14px] text-clay">{error}</p>}
        {busy ? (
          <div className="card flex items-center gap-4 p-5" role="status" aria-live="polite">
            <span aria-hidden="true" className="h-9 w-9 shrink-0 animate-spin rounded-full border-4 border-paper-sunk border-t-pine" />
            <div>
              <p className="text-[15px] font-semibold text-ink">{WORKING[Math.min(tick, WORKING.length - 1)]}…</p>
              <p className="text-[13px] text-ink-soft">Usually under a minute. Keep this page open.</p>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className="btn-primary px-6 py-3 text-[16px]">Fill in the form</button>
            <span className="text-[13px] text-ink-faint">{balance === null ? "Admin: not charged" : `${price} credits · you have ${balance}`}</span>
          </div>
        )}
      </form>

      {result && (
        <section id="ff-answers" className="card space-y-4 p-5" aria-label="Answers">
          <div className="flex flex-wrap items-center gap-4">
            <Ring value={filled} total={result.slots.length} />
            <div className="min-w-0 flex-1">
              <h2 className="text-[18px] font-semibold text-ink">{filled === result.slots.length ? "Every blank filled" : `${filled} of ${result.slots.length} blanks filled`}</h2>
              <p className="text-[13.5px] text-ink-soft">Check and change anything here, then download. Signatures are left for signing by hand.</p>
            </div>
            <button type="button" className="btn-primary" onClick={download}>Download filled form (.docx)</button>
          </div>
          {[...result.notes, ...result.missing].length > 0 && (
            <div className="rounded-card bg-caution-surface p-3 text-[13.5px] text-caution">
              <p className="font-semibold">Still to find</p>
              <ul className="mt-1 list-disc pl-5">{[...result.missing, ...result.notes].map((m) => <li key={m}>{m}</li>)}</ul>
            </div>
          )}
          <div role="tablist" aria-label="Show" className="flex flex-wrap gap-2">
            {([["filled", `Filled (${filled})`], ["empty", `Left empty (${result.slots.length - filled})`], ["all", "All"]] as const).map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)} className={clsx("rounded-pill px-3.5 py-1.5 text-[13.5px] font-semibold", view === k ? "bg-[#23303f] text-white" : "bg-paper-sunk text-ink-soft hover:text-ink")}>{label}</button>
            ))}
          </div>
          <ul className="space-y-3">
            {shown.map((s) => (
              <li key={s.id} className={clsx("rounded-card border p-3", s.value ? "border-pine/30 bg-pine-light/30" : "border-line")}>
                {s.kind === "tick" ? (
                  <label className="flex items-start gap-2 text-[14px] text-ink"><input type="checkbox" className="mt-1" checked={s.value === "tick"} onChange={(e) => set(s.id, e.target.checked ? "tick" : "")} /> {s.label}</label>
                ) : (
                  <>
                    <label className="label" htmlFor={`ff-${s.id}`}>{s.label}</label>
                    <textarea id={`ff-${s.id}`} className="field bg-white" rows={Math.min(8, Math.max(1, Math.ceil(s.value.length / 90)))} value={s.value} onChange={(e) => set(s.id, e.target.value)} />
                  </>
                )}
              </li>
            ))}
            {!shown.length && <li className="text-[14px] text-ink-soft">Nothing here.</li>}
          </ul>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn-primary" onClick={download}>Download filled form (.docx)</button>
            <button type="button" className="btn-secondary" onClick={another}>Fill another form for {first}</button>
          </div>
        </section>
      )}
    </div>
  );
}
