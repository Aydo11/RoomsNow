"use client";

import { useEffect, useState } from "react";
import type { Slot } from "@/lib/file-assurance/form-fill";
import type { SavedForm } from "@/lib/file-assurance/form-templates";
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
/** One form in this run: a saved form (by id) or a one-off upload. */
type Pick = { key: string; name: string; id?: string; file?: File };
type Filled = Pick & { result: Result };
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

export function Step({ n, title, hint, done, children }: { n: number; title: string; hint: string; done?: boolean; children: React.ReactNode }) {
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

function FormPicker({ picks, chosen, price, onToggle, onAdd, onRemove, busy }: { picks: Pick[]; chosen: string[]; price: number; onToggle: (key: string) => void; onAdd: (files: File[], keep: boolean) => Promise<void>; onRemove: (p: Pick) => void; busy: boolean }) {
  const [keep, setKeep] = useState(true);
  const [adding, setAdding] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [q, setQ] = useState("");
  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setAdding(true);
    await onAdd([...files], keep).finally(() => setAdding(false));
  };
  const shown = picks.filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="space-y-4">
      <label
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); void add(e.dataTransfer.files); }}
        className={clsx("flex cursor-pointer flex-col items-center gap-2 rounded-[12px] border-2 border-dashed px-4 py-7 text-center transition-colors", dragging ? "border-pine bg-pine-light" : "border-pine/40 bg-pine-light/30 hover:border-pine")}
      >
        <svg viewBox="0 0 24 24" className="h-9 w-9 text-pine" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M12 17v-6M9 14l3-3 3 3" /></svg>
        <span className="text-[16px] font-semibold text-ink">{adding ? "Checking your form…" : "Upload your blank Word form"}</span>
        <span className="text-[13px] text-ink-soft">Click or drag in one or more .docx forms. A PDF? Open it in Word and save as .docx first.</span>
        <input type="file" accept=".docx" multiple className="sr-only" disabled={busy || adding} onChange={(e) => { void add(e.target.files); e.target.value = ""; }} />
      </label>
      <label className="flex items-center gap-2 text-[13.5px] text-ink-soft">
        <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> Save to My forms, so the team can pick it next time (blank forms only, nothing about a resident)
      </label>
      {picks.length > 0 && (
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[14px] font-semibold text-ink">My forms <span className="font-normal text-ink-faint">· tick the ones to fill · {price} credits each</span></p>
            {picks.length > 6 && <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a form" aria-label="Find a form" className="field max-w-[220px] py-1.5" />}
          </div>
          <ul className="grid gap-2 sm:grid-cols-2">
            {shown.map((p) => {
              const on = chosen.includes(p.key);
              return (
                <li key={p.key} className={clsx("flex items-center gap-3 rounded-card border px-3 py-2.5 transition-colors", on ? "border-pine bg-pine-light/50" : "border-line hover:border-pine/50")}>
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                    <input type="checkbox" checked={on} onChange={() => onToggle(p.key)} disabled={busy} />
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] font-semibold text-ink">{p.name}</span>
                      <span className="block text-[12px] text-ink-faint">{p.id ? "Saved" : "This time only"} · {price} credits</span>
                    </span>
                  </label>
                  <button type="button" onClick={() => onRemove(p)} disabled={busy} className="shrink-0 text-[12.5px] text-ink-faint hover:text-clay" aria-label={`Remove ${p.name}`}>Remove</button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

export function FormFiller({ price, balance, worker, saved: initial }: { price: number; balance: number | null; worker: string; saved: SavedForm[] }) {
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(initial);
  const [oneOff, setOneOff] = useState<Pick[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [details, setDetails] = useState<Details>(() => ({ ...Object.fromEntries(GROUPS.flatMap((g) => g.fields.map((f) => [f.key, ""]))), worker, formDate: new Date().toLocaleDateString("en-GB") }) as Details);
  const [forms, setForms] = useState<Filled[]>([]);
  const [open, setOpen] = useState("");
  const [view, setView] = useState<"filled" | "empty" | "all">("filled");
  const [done, setDone] = useState(0);

  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setTick((n) => n + 1), 2600);
    return () => clearInterval(t);
  }, [busy]);

  const given = Object.values(details).filter((v) => v.trim()).length;
  const first = details.name.trim().split(/\s+/)[0] || "them";
  const picks: Pick[] = [...saved.map((f) => ({ key: f.id, name: f.name, id: f.id })), ...oneOff];
  const selected = picks.filter((p) => chosen.includes(p.key));
  const total = selected.length * price;
  const result = forms.find((f) => f.key === open)?.result ?? null;

  async function fill(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selected.length) return setError("Pick or upload the blank form first (step 1).");
    if (balance !== null && balance < total) return setError(`${selected.length} form${selected.length === 1 ? "" : "s"} need ${total} credits and you have ${balance}. Untick some forms, or top up in File Audit → Credits.`);
    const base = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    const out: Filled[] = [];
    const failed: string[] = [];
    try {
      for (const [i, p] of selected.entries()) {
        setTick(0);
        setProgress(selected.length > 1 ? `Form ${i + 1} of ${selected.length}: ${p.name}` : p.name);
        const data = new FormData();
        base.forEach((v, k) => data.append(k, v));
        if (p.id) data.set("templateId", p.id);
        else data.set("template", p.file!);
        const res = await fetch("/api/file-assurance/form-fill", { method: "POST", body: data });
        const body = await res.json().catch(() => ({ error: "Something went wrong. Try again." }));
        if (!res.ok) {
          failed.push(`${p.name}: ${[body.error, ...(body.notes ?? [])].filter(Boolean).join(" ")}`);
          if (res.status === 402) break;
          continue;
        }
        out.push({ ...p, result: body as Result });
      }
    } catch {
      failed.push("Couldn't reach RoomsNow. Check your connection and try again.");
    } finally {
      setBusy(false);
      setProgress("");
    }
    if (failed.length) setError(failed.join(" "));
    if (!out.length) return;
    setForms(out);
    setOpen(out[0].key);
    setView("filled");
    const cost = out.reduce((n, f) => n + f.result.cost, 0);
    toast.success(`${out.length} form${out.length === 1 ? "" : "s"} filled.${cost ? ` ${cost} credits used.` : ""}`);
    setTimeout(() => document.getElementById("ff-answers")?.scrollIntoView({ behavior: "smooth" }), 50);
  }

  async function download(f: Filled) {
    const data = new FormData();
    if (f.id) data.set("templateId", f.id);
    else data.set("template", f.file!);
    data.set("values", JSON.stringify(Object.fromEntries(f.result.slots.map((s) => [s.id, s.value]))));
    const res = await fetch("/api/file-assurance/form-fill/file", { method: "POST", body: data });
    if (!res.ok) return toast.error((await res.json().catch(() => null))?.error ?? "The form couldn't be made. Try again.");
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = `${f.name} - ${details.name || "resident"} - ${new Date().toISOString().slice(0, 10)}.docx`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    setDone((n) => n + 1);
  }

  async function downloadAll() {
    for (const f of forms) await download(f);
  }

  async function addForms(files: File[], keep: boolean) {
    const docx = files.filter((f) => /\.docx$/i.test(f.name));
    if (docx.length < files.length) toast.error("Only Word .docx forms can be filled. Open a PDF or .doc in Word and save it as .docx first.");
    if (!docx.length) return;
    if (!keep) {
      const added = docx.map((file) => ({ key: `file:${file.name}:${file.size}:${file.lastModified}`, name: file.name.replace(/\.docx$/i, ""), file }));
      setOneOff((o) => [...o.filter((x) => !added.some((a) => a.key === x.key)), ...added]);
      setChosen((c) => [...new Set([...c, ...added.map((a) => a.key)])]);
      return;
    }
    const data = new FormData();
    docx.forEach((f) => data.append("forms", f));
    const res = await fetch("/api/file-assurance/form-templates", { method: "POST", body: data });
    const body = await res.json().catch(() => ({ error: "Something went wrong. Try again." }));
    if (!res.ok) return toast.error(body.error);
    setSaved(body.forms);
    const names = new Set<string>(body.saved);
    setChosen((c) => [...new Set([...c, ...(body.forms as SavedForm[]).filter((f) => names.has(f.name)).map((f) => f.id)])]);
    if (body.saved.length) toast.success(`Saved to My forms: ${body.saved.join(", ")}`);
    if (body.problems.length) setError(body.problems.join(" "));
  }

  async function remove(p: Pick) {
    if (!p.id) {
      setOneOff((o) => o.filter((x) => x.key !== p.key));
      setChosen((c) => c.filter((k) => k !== p.key));
      return;
    }
    if (!window.confirm(`Delete ${p.name} from My forms?`)) return;
    const res = await fetch(`/api/file-assurance/form-templates?id=${encodeURIComponent(p.id)}`, { method: "DELETE" });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return toast.error(body.error ?? "Couldn't delete that form.");
    setSaved(body.forms);
    setChosen((c) => c.filter((k) => k !== p.key));
  }

  function another() {
    setForms([]);
    setOpen("");
    setChosen([]);
    document.getElementById("ff-start")?.scrollIntoView({ behavior: "smooth" });
  }

  const set = (id: string, value: string) => setForms((all) => all.map((f) => (f.key === open ? { ...f, result: { ...f.result, slots: f.result.slots.map((s) => (s.id === id ? { ...s, value } : s)) } } : f)));
  const current = forms.find((f) => f.key === open);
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
        <Step n={1} title="Your blank Word form" hint="Upload your own form (needs assessment, licence, support plan, incident form, warning letter) or pick one you've saved. Your logo and layout stay as they are." done={selected.length > 0}>
          <FormPicker picks={picks} chosen={chosen} price={price} onToggle={(k) => setChosen((c) => (c.includes(k) ? c.filter((x) => x !== k) : [...c, k]))} onAdd={addForms} onRemove={remove} busy={busy} />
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
              {progress && <p className="text-[13px] font-semibold text-pine-dark">{progress}</p>}
              <p className="text-[13px] text-ink-soft">Usually under a minute. Keep this page open.</p>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className="btn-primary px-6 py-3 text-[16px]">{selected.length > 1 ? `Fill in ${selected.length} forms` : "Fill in the form"}</button>
            <span className="text-[13.5px] text-ink-soft">
              <strong className="text-ink">{price} credits a form</strong>
              {selected.length > 1 && <> · {selected.length} forms = <strong className="text-ink">{total} credits</strong></>}
              {balance === null ? " · Admin: not charged" : ` · you have ${balance}`}
            </span>
          </div>
        )}
      </form>

      {result && current && (
        <section id="ff-answers" className="tool-rise card space-y-4 p-5" aria-label="Answers">
          {forms.length > 1 && (
            <div className="flex flex-wrap items-center gap-2 border-b border-line pb-4">
              {forms.map((f) => (
                <button key={f.key} type="button" onClick={() => setOpen(f.key)} aria-pressed={open === f.key} className={clsx("rounded-card border px-3 py-2 text-left text-[13.5px] font-semibold", open === f.key ? "border-pine bg-pine-light text-pine-dark" : "border-line text-ink-soft hover:text-ink")}>
                  {f.name}
                  <span className="block text-[12px] font-normal">{f.result.slots.filter((x) => x.value).length} of {f.result.slots.length} filled</span>
                </button>
              ))}
              <button type="button" className="btn-secondary ml-auto" onClick={downloadAll}>Download all {forms.length}</button>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-4">
            <Ring value={filled} total={result.slots.length} />
            <div className="min-w-0 flex-1">
              <h2 className="text-[18px] font-semibold text-ink">{filled === result.slots.length ? "Every blank filled" : `${filled} of ${result.slots.length} blanks filled`}</h2>
              <p className="text-[13.5px] text-ink-soft">Check and change anything here, then download. Signatures are left for signing by hand.</p>
            </div>
            <button type="button" className="btn-primary" onClick={() => download(current)}>Download {current.name} (.docx)</button>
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
            <button type="button" className="btn-primary" onClick={() => download(current)}>Download {current.name} (.docx)</button>
            <button type="button" className="btn-secondary" onClick={another}>Fill more forms for {first}</button>
          </div>
        </section>
      )}
    </div>
  );
}
