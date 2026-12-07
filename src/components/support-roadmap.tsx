"use client";

import { useEffect, useRef, useState } from "react";
import { clsx } from "@/lib/clsx";
import { personalise, roadmapText, type Roadmap, type Session } from "@/lib/file-assurance/roadmap";
import { toast } from "./toast";

/**
 * Support Roadmap: the form, the editable roadmap, PDF/print/copy, and the
 * after-visit session record. Everything lives in this page until the worker
 * downloads it; nothing about the resident is saved on RoomsNow.
 */

type Result = { roadmap: Roadmap; notes: string[]; warnings: string[]; cost: number; update: boolean };
const ACCEPT = ".pdf,.docx,.odt,.rtf,.txt,.xlsx,.csv,.jpg,.jpeg,.png";
const FLAG_TONE: Record<string, string> = { "Review required": "bg-clay-light text-clay", Safeguarding: "bg-clay-light text-clay", Contradiction: "bg-caution-surface text-caution", Gap: "bg-caution-surface text-caution", "Out of date": "bg-caution-surface text-caution" };

export function SupportRoadmap({ prices, balance, worker }: { prices: { NEW: number; UPDATE: number }; balance: number | null; worker: string }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [roadmap, setRoadmap] = useState<Roadmap | null>(null);
  const [who, setWho] = useState({ name: "", address: "" });
  const [previousText, setPreviousText] = useState("");

  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [busy]);
  useEffect(() => {
    if (!roadmap) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [roadmap]);

  async function generate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const name = String(data.get("name") ?? "").trim();
    setBusy(true);
    setSeconds(0);
    setError("");
    try {
      const res = await fetch("/api/file-assurance/roadmap", { method: "POST", body: data });
      const body = await res.json().catch(() => ({ error: "Something went wrong. Try again." }));
      if (!res.ok) {
        setError([body.error, ...(body.notes ?? [])].filter(Boolean).join(" "));
        return;
      }
      const r = body as Result;
      const first = name.split(/\s+/)[0] ?? "";
      setResult(r);
      setRoadmap(personalise(r.roadmap, first));
      setWho({ name, address: String(data.get("address") ?? "") });
      toast.success(r.cost ? `Roadmap ready. ${r.cost} credits used.` : "Roadmap ready.");
      setTimeout(() => document.getElementById("roadmap")?.scrollIntoView({ behavior: "smooth" }), 50);
    } catch {
      setError("Couldn't reach RoomsNow. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function pdf(mode: "preview" | "download" | "print") {
    if (!roadmap) return;
    const res = await fetch("/api/file-assurance/roadmap/pdf", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ roadmap, ...who }) });
    if (!res.ok) return toast.error("The PDF couldn't be made. Try again.");
    const url = URL.createObjectURL(await res.blob());
    if (mode === "preview") window.open(url, "_blank", "noopener");
    else if (mode === "download") {
      const a = document.createElement("a");
      a.href = url;
      a.download = `Support roadmap - ${who.name || "resident"} - ${new Date().toISOString().slice(0, 10)}.pdf`;
      a.click();
    } else {
      const frame = document.createElement("iframe");
      frame.style.display = "none";
      frame.src = url;
      frame.onload = () => frame.contentWindow?.print();
      document.body.appendChild(frame);
      setTimeout(() => frame.remove(), 60_000);
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  function startUpdate() {
    if (!roadmap) return;
    setPreviousText(roadmapText(roadmap, `Previous roadmap for ${who.name}`));
    formRef.current?.scrollIntoView({ behavior: "smooth" });
    setTimeout(() => (document.getElementById("rm-changes") as HTMLTextAreaElement | null)?.focus(), 400);
    toast.info("Add what's changed or how the sessions went, upload the current documents, then update.");
  }

  const setSession = (i: number, s: Session) => setRoadmap((r) => (r ? { ...r, sessions: r.sessions.map((x, n) => (n === i ? s : x)) } : r));
  const move = (i: number, d: -1 | 1) =>
    setRoadmap((r) => {
      if (!r || i + d < 0 || i + d >= r.sessions.length) return r;
      const s = [...r.sessions];
      [s[i], s[i + d]] = [s[i + d], s[i]];
      return { ...r, sessions: s.map((x, n) => ({ ...x, week: n + 1 })) };
    });
  const remove = (i: number) => setRoadmap((r) => (r ? { ...r, sessions: r.sessions.filter((_, n) => n !== i).map((x, n) => ({ ...x, week: n + 1 })) } : r));
  const updating = Boolean(previousText.trim());

  return (
    <div className="space-y-6">
      <form ref={formRef} onSubmit={generate} className="card space-y-5 p-5">
        <div>
          <h2 className="text-[19px] font-bold">{updating ? "Update the roadmap" : "Resident and documents"}</h2>
          <p className="mt-1 text-[14px] text-ink-soft">Upload or paste the resident&apos;s risk assessment and support plan. The name and address are only used for the headings: they&apos;re taken out before anything is read by AI.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="rm-name">Resident name <span className="text-clay">*</span></label><input id="rm-name" name="name" required maxLength={120} className="field" autoComplete="off" /></div>
          <div><label className="label" htmlFor="rm-address">Resident address</label><input id="rm-address" name="address" maxLength={400} className="field" autoComplete="off" /></div>
        </div>
        <DocInput id="risk" label="Risk assessment" />
        <DocInput id="plan" label="Support plan" />
        <div>
          <label className="label" htmlFor="rm-other">Other documents (optional)</label>
          <input id="rm-other" name="otherFiles" type="file" multiple accept={ACCEPT} className="block text-[14px]" />
          <p className="mt-1 text-[12.5px] text-ink-faint">Referral, intro pack or recent session notes.</p>
        </div>
        <div>
          <label className="label" htmlFor="rm-changes">What has changed recently? (optional)</label>
          <textarea id="rm-changes" name="changes" rows={3} maxLength={4000} className="field" placeholder="e.g. Missed last week's session. New worry about rent arrears. Started volunteering on Tuesdays." />
        </div>
        <div>
          <label className="label" htmlFor="rm-prefs">Resident preferences (optional)</label>
          <textarea id="rm-prefs" name="preferences" rows={2} maxLength={2000} className="field" placeholder="e.g. Mornings are best. Likes football. Prefers face to face, struggles with long phone calls. First language Polish." />
        </div>
        <div className="grid gap-4 sm:grid-cols-4">
          <Select id="frequency" label="How often" options={[["weekly", "Weekly"], ["fortnightly", "Fortnightly"]]} />
          <Select id="length" label="Session length" value="60 minutes" options={[["30 minutes", "30 min"], ["60 minutes", "60 min"], ["90 minutes", "90 min"]]} />
          <Select id="mode" label="How" options={[["face", "Face to face"], ["phone", "Phone"]]} />
          <Select id="weeks" label="Weeks to plan" value="6" options={[["4", "4"], ["6", "6"], ["8", "8"]]} />
        </div>
        <details className="rounded-card border border-line p-3" open={updating}>
          <summary className="cursor-pointer text-[14px] font-semibold">Updating an earlier roadmap?</summary>
          <p className="mt-2 text-[13px] text-ink-soft">Upload the roadmap PDF you downloaded last time, or paste it. Sessions already done stay out; changed ones are marked.</p>
          <input name="previousFile" type="file" accept=".pdf,.txt,.docx" className="mt-2 block text-[14px]" aria-label="Previous roadmap PDF" />
          <textarea name="previousText" rows={4} value={previousText} onChange={(e) => setPreviousText(e.target.value)} className="field mt-2" placeholder="…or paste the previous roadmap" aria-label="Previous roadmap text" />
        </details>
        {error && <p role="alert" className="rounded-card bg-clay-light p-3 text-[14px] text-clay">{error}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className="btn-primary" disabled={busy}>
            {busy ? `Writing the roadmap… ${seconds}s` : `${updating ? "Update roadmap" : "Generate roadmap"} · ${updating ? prices.UPDATE : prices.NEW} credits`}
          </button>
          {balance !== null && <span className="text-[13px] text-ink-faint">You have {balance} credits.</span>}
        </div>
        {busy && <p className="text-[13px] text-ink-soft" aria-live="polite">{seconds < 20 ? "Reading the documents…" : seconds < 50 ? "Matching goals to risk controls…" : "Writing the session guides. This can take up to 2 minutes; keep this page open."}</p>}
      </form>

      {roadmap && result && (
        <section id="roadmap" className="space-y-5" aria-label="Support roadmap">
          <div className="sticky top-0 z-20 -mx-1 flex flex-wrap gap-2 bg-paper/95 px-1 py-2 backdrop-blur print:hidden">
            <button type="button" className="btn-secondary" onClick={startUpdate}>Update upcoming sessions</button>
            <button type="button" className="btn-secondary" onClick={() => pdf("preview")}>Preview PDF</button>
            <button type="button" className="btn-primary" onClick={() => pdf("download")}>Download PDF</button>
            <button type="button" className="btn-secondary" onClick={() => pdf("print")}>Print</button>
            <button type="button" className="btn-secondary" onClick={() => navigator.clipboard.writeText(roadmapText(roadmap, `Support roadmap: ${who.name}`)).then(() => toast.success("Copied."))}>Copy as text</button>
          </div>
          {roadmap.safeguarding && <p role="alert" className="rounded-card bg-clay-light p-4 text-[15px] font-semibold text-clay">Follow your safeguarding procedure and speak to your manager or safeguarding lead before this session.</p>}
          {[...result.warnings, ...result.notes].map((w) => <p key={w} className="rounded-card border border-caution/40 bg-caution-surface p-3 text-[13.5px] text-caution">{w}</p>)}

          <div className="card p-5">
            <p className="text-[12px] font-bold uppercase tracking-wide text-ink-faint">Support roadmap</p>
            <h2 className="text-[22px] font-bold">{who.name}</h2>
            {who.address && <p className="text-[14px] text-ink-soft">{who.address}</p>}
            <h3 className="mt-4 font-bold">Goals</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-[14.5px]">{roadmap.goals.map((g) => <li key={g.text}>{g.text} {g.source && <Src>{g.source}</Src>}</li>)}</ul>
            <div className="mt-4 rounded-card bg-pine-light p-4">
              <p className="text-[12px] font-bold uppercase tracking-wide text-pine-dark">Next session</p>
              <p className="font-semibold">{roadmap.nextFocus}</p>
              {roadmap.nextFocusWhy && <p className="text-[14px] text-ink-soft">{roadmap.nextFocusWhy}</p>}
            </div>
            {roadmap.beforeYouGo.length > 0 && <Checklist title="Before you go" items={roadmap.beforeYouGo} />}
            {roadmap.flags.length > 0 && (
              <div className="mt-4 space-y-2">
                <h3 className="font-bold">To check with your manager</h3>
                {roadmap.flags.map((f) => (
                  <div key={f.text} className="flex flex-wrap items-start gap-2 text-[14px]">
                    <span className={clsx("rounded-pill px-2.5 py-0.5 text-[12px] font-bold", FLAG_TONE[f.type])}>{f.type}</span>
                    <span className="flex-1">{f.text} {f.source && <Src>{f.source}</Src>}{f.weeks.length > 0 && <span className="text-ink-faint"> · week {f.weeks.join(", ")}</span>}</span>
                  </div>
                ))}
              </div>
            )}
            <h3 className="mt-4 font-bold">The plan</h3>
            <ol className="mt-1 space-y-1">
              {roadmap.sessions.map((s, i) => (
                <li key={`${s.week}-${s.title}`} className="flex items-center gap-2 text-[14.5px]">
                  <a href={`#week-${i}`} className="flex-1 hover:underline">Week {s.week}: {s.title}</a>
                  {s.change && <span className="rounded-pill bg-caution-surface px-2 py-0.5 text-[11.5px] font-bold text-caution">{s.change}</span>}
                  <button type="button" aria-label={`Move week ${s.week} up`} className="rounded px-2 text-ink-faint hover:text-ink" onClick={() => move(i, -1)}>↑</button>
                  <button type="button" aria-label={`Move week ${s.week} down`} className="rounded px-2 text-ink-faint hover:text-ink" onClick={() => move(i, 1)}>↓</button>
                  <button type="button" aria-label={`Remove week ${s.week}`} className="rounded px-2 text-ink-faint hover:text-clay" onClick={() => remove(i)}>✕</button>
                </li>
              ))}
            </ol>
          </div>

          {roadmap.sessions.map((s, i) => (
            <SessionCard key={`${i}-${s.title}`} index={i} session={s} onChange={(x) => setSession(i, x)} worker={worker} resident={who.name} />
          ))}
          <p className="text-[12.5px] text-ink-faint">These are suggestions to agree with the resident. Check every risk control against the original risk assessment. Nothing here is saved on RoomsNow: download the PDF to keep it.</p>
        </section>
      )}
    </div>
  );
}

function DocInput({ id, label }: { id: string; label: string }) {
  const [paste, setPaste] = useState(false);
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <label className="label" htmlFor={`rm-${id}`}>{label}</label>
        <button type="button" className="text-[13px] font-semibold text-pine-dark hover:underline" onClick={() => setPaste((p) => !p)}>{paste ? "Upload a file instead" : "Paste text instead"}</button>
      </div>
      {paste ? (
        <textarea id={`rm-${id}`} name={`${id}Text`} rows={6} maxLength={60_000} className="field" placeholder={`Paste the ${label.toLowerCase()} here`} />
      ) : (
        <input id={`rm-${id}`} name={`${id}File`} type="file" multiple accept={ACCEPT} className="block text-[14px]" />
      )}
    </div>
  );
}

function Select({ id, label, options, value }: { id: string; label: string; options: [string, string][]; value?: string }) {
  return (
    <div>
      <label className="label" htmlFor={`rm-${id}`}>{label}</label>
      <select id={`rm-${id}`} name={id} defaultValue={value ?? options[0][0]} className="field">
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  );
}

const Src = ({ children }: { children: React.ReactNode }) => <span className="whitespace-nowrap rounded bg-paper-sunk px-1.5 py-0.5 text-[11.5px] text-ink-faint">{children}</span>;

function Checklist({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="mt-4">
      <h3 className="font-bold">{title}</h3>
      <ul className="mt-1 space-y-1">
        {items.map((t, n) => (
          <li key={t} className="flex gap-2 text-[14.5px]"><input type="checkbox" id={`${title}-${n}`} className="mt-1" /><label htmlFor={`${title}-${n}`}>{t}</label></li>
        ))}
      </ul>
    </div>
  );
}

function Part({ title, open, children }: { title: string; open?: boolean; children: React.ReactNode }) {
  return (
    <details open={open} className="group border-t border-line py-3">
      <summary className="cursor-pointer list-none font-bold marker:hidden"><span className="mr-1 inline-block transition group-open:rotate-90">›</span>{title}</summary>
      <div className="mt-2 space-y-1.5 text-[14.5px]">{children}</div>
    </details>
  );
}
const Bullets = ({ items }: { items: string[] }) => (items.length ? <ul className="list-disc space-y-1 pl-5">{items.map((t) => <li key={t}>{t}</li>)}</ul> : null);

/* Editing: every field as a textarea. Lists are one item per line; pairs use " => " or " | ". */
type Field = [label: string, get: (s: Session) => string, set: (s: Session, v: string) => Session];
const lines = (v: string) => v.split("\n").map((l) => l.trim()).filter(Boolean);
const pairs = (v: string, sep: string) => lines(v).map((l) => l.split(sep).map((x) => x.trim()));
const FIELDS: Field[] = [
  ["Title", (s) => s.title, (s, v) => ({ ...s, title: v })],
  ["Outcome", (s) => s.outcome, (s, v) => ({ ...s, outcome: v })],
  ["Bring or prepare (one per line)", (s) => s.prepare.join("\n"), (s, v) => ({ ...s, prepare: lines(v) })],
  ["Check first (one per line)", (s) => s.checkFirst.join("\n"), (s, v) => ({ ...s, checkFirst: lines(v) })],
  ["Tips (one per line)", (s) => s.advice.join("\n"), (s, v) => ({ ...s, advice: lines(v) })],
  ["Start", (s) => s.start, (s, v) => ({ ...s, start: v })],
  ["Main steps (one per line)", (s) => s.main.join("\n"), (s, v) => ({ ...s, main: lines(v) })],
  ["Finish", (s) => s.finish, (s, v) => ({ ...s, finish: v })],
  ["Plan B", (s) => s.planB, (s, v) => ({ ...s, planB: v })],
  ["Opening question", (s) => s.opening, (s, v) => ({ ...s, opening: v })],
  ["Follow-up with a choice", (s) => s.choice, (s, v) => ({ ...s, choice: v })],
  ["Encouragement", (s) => s.encourage, (s, v) => ({ ...s, encourage: v })],
  ["Avoid (one per line)", (s) => s.avoid.join("\n"), (s, v) => ({ ...s, avoid: lines(v) })],
  ["If they say… (they said => your reply)", (s) => s.ifTheySay.map((t) => `${t.they} => ${t.reply}`).join("\n"), (s, v) => ({ ...s, ifTheySay: pairs(v, "=>").map(([they, reply]) => ({ they, reply: reply ?? "" })) })],
  ["Risk controls (control | source)", (s) => s.controls.map((c) => `${c.text} | ${c.source}`).join("\n"), (s, v) => ({ ...s, controls: pairs(v, "|").map(([text, source]) => ({ text, source: source ?? "" })) })],
  ["Signs to watch for (sign => what to do)", (s) => s.watchFor.map((w) => `${w.sign} => ${w.action}`).join("\n"), (s, v) => ({ ...s, watchFor: pairs(v, "=>").map(([sign, action]) => ({ sign, action: action ?? "" })) })],
  ["Feedback question", (s) => s.progressQuestion, (s, v) => ({ ...s, progressQuestion: v })],
  ["Resident action", (s) => s.residentAction, (s, v) => ({ ...s, residentAction: v })],
  ["Worker action", (s) => s.workerAction, (s, v) => ({ ...s, workerAction: v })],
  ["Who to tell", (s) => s.tell, (s, v) => ({ ...s, tell: v })],
];

function SessionCard({ index, session: s, onChange, worker, resident }: { index: number; session: Session; onChange: (s: Session) => void; worker: string; resident: string }) {
  const [editing, setEditing] = useState(false);
  const [recording, setRecording] = useState(false);
  return (
    <article id={`week-${index}`} className="card scroll-mt-20 p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[12px] font-bold uppercase tracking-wide text-ink-faint">Week {s.week}{s.minutes && ` · ${s.minutes}`}</p>
          <h3 className="text-[18px] font-bold">{s.title}</h3>
        </div>
        <div className="flex gap-2 print:hidden">
          <button type="button" className="btn-secondary" onClick={() => setEditing((e) => !e)}>{editing ? "Done" : "Edit"}</button>
          <button type="button" className="btn-secondary" onClick={() => setRecording((r) => !r)}>Record this session</button>
        </div>
      </div>
      {s.change && <p className="mt-2 rounded-card bg-caution-surface p-2 text-[13.5px] text-caution"><strong>{s.change}:</strong> {s.changeNote}</p>}
      {editing ? (
        <div className="mt-3 space-y-3">
          {FIELDS.map(([label, get, set], n) => (
            <div key={label}>
              <label className="label" htmlFor={`rm-${index}-${n}`}>{label}</label>
              <textarea id={`rm-${index}-${n}`} rows={Math.min(6, Math.max(1, get(s).split("\n").length))} value={get(s)} onChange={(e) => onChange(set(s, e.target.value))} className="field" />
            </div>
          ))}
        </div>
      ) : (
        <>
          <Part title="Outcome we're working towards" open>
            <p>{s.outcome} {s.outcomeSource && <Src>{s.outcomeSource}</Src>}</p>
          </Part>
          <Part title="Before the session">
            {s.prepare.length > 0 && <><p className="font-semibold">Bring or prepare</p><Bullets items={s.prepare} /></>}
            {s.checkFirst.length > 0 && <><p className="font-semibold">Check first</p><Bullets items={s.checkFirst} /></>}
            {s.advice.length > 0 && <><p className="font-semibold">Tips</p><Bullets items={s.advice} /></>}
          </Part>
          <Part title="Session plan, step by step" open>
            <p><strong>Start:</strong> {s.start}</p>
            <ol className="list-decimal space-y-1 pl-5">{s.main.map((m) => <li key={m}>{m}</li>)}</ol>
            <p><strong>Finish:</strong> {s.finish}</p>
            <p className="text-ink-soft"><strong>Plan B:</strong> {s.planB}</p>
          </Part>
          <Part title="What you could say" open>
            <p>“{s.opening}”</p>
            <p>“{s.choice}”</p>
            <p><strong>When it goes well:</strong> “{s.encourage}”</p>
            {s.avoid.length > 0 && <><p className="font-semibold">Avoid</p><Bullets items={s.avoid} /></>}
          </Part>
          {s.ifTheySay.length > 0 && (
            <Part title="If they say…">
              {s.ifTheySay.map((t) => <p key={t.they}><strong>“{t.they}”</strong> → {t.reply}</p>)}
            </Part>
          )}
          <Part title="Agreed risk controls">
            {s.controls.length ? s.controls.map((c) => <p key={c.text}>{c.text} <Src>{c.source}</Src></p>) : <p className="text-ink-soft">None in the risk assessment for this session.</p>}
          </Part>
          {s.watchFor.length > 0 && (
            <Part title="Signs to watch for">
              {s.watchFor.map((w) => <p key={w.sign}><strong>{w.sign}</strong> → {w.action}</p>)}
            </Part>
          )}
          <Part title="How to check progress">
            <p>On their own / with prompts / with full support</p>
            <p><strong>Ask:</strong> {s.progressQuestion}</p>
          </Part>
          <Part title="Actions after the session">
            <p><strong>Resident:</strong> {s.residentAction}</p>
            <p><strong>Worker:</strong> {s.workerAction}</p>
            {s.tell && <p><strong>Tell:</strong> {s.tell}</p>}
          </Part>
        </>
      )}
      {recording && <SessionRecord session={s} worker={worker} resident={resident} />}
    </article>
  );
}

/** After the visit: a session note written to pass File Audit's checks. Copied or downloaded, never saved here. */
function SessionRecord({ session: s, worker, resident }: { session: Session; worker: string; resident: string }) {
  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState({ date: today, time: "", who: worker, mode: "Face to face", did: s.main.join(" "), how: "", words: "", level: "", disclosed: "", action: "", next: s.residentAction });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const checks = [
    ["Dated", Boolean(f.date)],
    ["Worker named", Boolean(f.who.trim())],
    ["Linked to a support plan goal", Boolean(s.outcome)],
    ["Says what support was given", f.did.trim().length > 20],
    ["Any disclosure has an action", !f.disclosed.trim() || f.action.trim().length > 5],
    ["Next step agreed", Boolean(f.next.trim())],
  ] as const;
  const note = [
    `Session: ${f.date}${f.time ? ` ${f.time}` : ""} · ${f.mode} · Worker: ${f.who}`,
    `Resident: ${resident}`,
    `Goal: ${s.outcome}${s.outcomeSource ? ` (${s.outcomeSource})` : ""}`,
    `What we did: ${f.did}`,
    f.how && `How it went: ${f.how}`,
    f.words && `In their words: "${f.words}"`,
    f.level && `Progress: ${f.level}`,
    f.disclosed && `Disclosed: ${f.disclosed}`,
    f.disclosed && `Action taken: ${f.action || "NONE RECORDED"}`,
    `Next step: ${f.next}`,
  ].filter(Boolean).join("\n");
  const id = (k: string) => `rec-${s.week}-${k}`;
  return (
    <div className="mt-4 space-y-3 rounded-card border border-pine/40 bg-pine-light/40 p-4">
      <h4 className="font-bold">Session record</h4>
      <div className="grid gap-3 sm:grid-cols-4">
        <div><label className="label" htmlFor={id("date")}>Date</label><input id={id("date")} type="date" value={f.date} onChange={set("date")} className="field" /></div>
        <div><label className="label" htmlFor={id("time")}>Time</label><input id={id("time")} type="time" value={f.time} onChange={set("time")} className="field" /></div>
        <div><label className="label" htmlFor={id("who")}>Worker</label><input id={id("who")} value={f.who} onChange={set("who")} className="field" /></div>
        <div><label className="label" htmlFor={id("mode")}>How</label><select id={id("mode")} value={f.mode} onChange={set("mode")} className="field"><option>Face to face</option><option>Phone</option></select></div>
      </div>
      {([["did", "What we did"], ["how", "How it went"], ["words", "The resident's own words"], ["disclosed", "Anything disclosed"], ["action", "Action taken on what was disclosed"], ["next", "Next step"]] as const).map(([k, l]) => (
        <div key={k}><label className="label" htmlFor={id(k)}>{l}</label><textarea id={id(k)} rows={2} value={f[k]} onChange={set(k)} className="field" /></div>
      ))}
      <div><label className="label" htmlFor={id("level")}>Progress</label><select id={id("level")} value={f.level} onChange={set("level")} className="field"><option value="">Choose</option><option>On their own</option><option>With prompts</option><option>With full support</option></select></div>
      <ul className="grid gap-1 text-[13px] sm:grid-cols-2">{checks.map(([l, ok]) => <li key={l} className={ok ? "text-positive" : "text-caution"}>{ok ? "✓" : "○"} {l}</li>)}</ul>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-primary" onClick={() => navigator.clipboard.writeText(note).then(() => toast.success("Session note copied. Paste it into your records system."))}>Copy note</button>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => {
            const a = document.createElement("a");
            a.href = URL.createObjectURL(new Blob([note], { type: "text/plain" }));
            a.download = `Session note - ${resident} - ${f.date}.txt`;
            a.click();
          }}
        >
          Download
        </button>
      </div>
      <p className="text-[12px] text-ink-faint">Not saved on RoomsNow. Write it up on the day of the session; if it&apos;s late, head it LATE ENTRY with today&apos;s date.</p>
    </div>
  );
}
