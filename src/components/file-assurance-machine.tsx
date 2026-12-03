"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { clsx } from "@/lib/clsx";
import { PLAN_PER_RESIDENT, TIERS, type Tier } from "@/lib/file-assurance/credits";

const MAX_FILE = 25 * 1024 * 1024;
const MAX_BATCH = 200 * 1024 * 1024;
const ACCEPT = ".csv,.tsv,.xlsx,.xls,.pdf,.docx,.doc,.odt,.rtf,.txt,.jpg,.jpeg,.png,.heic";
const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)}MB`;
const ORDER: Tier[] = ["OVERSIGHT", "MILD", "INTENSE"];
const ANGLE: Record<Tier, number> = { OVERSIGHT: -50, MILD: 0, INTENSE: 50 };

type Done = { id: string; locked: boolean; cost: number; free: boolean; residents: number; counts: { major: number; high: number; medium: number; ok: number }; balance: number };
type Phase = "idle" | "loaded" | "working" | "done";

/**
 * The audit machine: drop files in the hopper, set the dial, pull the lever.
 * Files go straight to the server and aren't kept. The server decides the
 * price once it knows how many residents are in the files.
 */
export function AuditMachine({ balance: startBalance, freeLeft, aiReady, unlimited }: { balance: number; freeLeft: boolean; aiReady: boolean; unlimited: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [tier, setTier] = useState<Tier>("OVERSIGHT");
  const [plan, setPlan] = useState(false);
  const [over, setOver] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [balance, setBalance] = useState(startBalance);

  const total = files.reduce((n, f) => n + f.size, 0);
  const perResident = TIERS[tier].perResident + (plan ? PLAN_PER_RESIDENT : 0);
  const free = !unlimited && freeLeft && tier === "OVERSIGHT" && !plan;
  const steps = ["Scanning for viruses", "Reading scans", "Checking dates, logins and STAR", ...(tier === "OVERSIGHT" ? [] : ["Claude is reading the notes"]), ...(plan ? ["Writing the action plan"] : []), "Printing your report"];

  // The request is one call, so the lamps walk through the stages while it runs and wait on the last.
  useEffect(() => {
    if (phase !== "working") return;
    setStep(0);
    const t = setInterval(() => setStep((s) => Math.min(s + 1, steps.length - 1)), tier === "OVERSIGHT" ? 1400 : 4000);
    return () => clearInterval(t);
  }, [phase, tier, steps.length]);

  const add = (list: FileList | null) => {
    if (!list || phase === "working") return;
    const next = [...files];
    for (const f of Array.from(list)) if (!next.some((x) => x.name === f.name && x.size === f.size)) next.push(f);
    setFiles(next);
    setError(null);
    setDone(null);
    setPhase(next.length ? "loaded" : "idle");
  };

  async function run() {
    if (!files.length) return setError("Drop some files in the hopper first.");
    if (total > MAX_BATCH) return setError(`That's ${mb(total)}. Keep each batch under 200MB.`);
    if (tier !== "OVERSIGHT" && !aiReady) return setError("Mild and Intense need AI reading turned on in Settings.");
    setPhase("working");
    setError(null);
    const body = new FormData(form.current ?? undefined);
    for (const f of files.filter((x) => x.size <= MAX_FILE)) body.append("files", f, f.name);
    body.set("modified", JSON.stringify(Object.fromEntries(files.map((f) => [f.name, f.lastModified]))));
    body.set("tier", tier);
    if (plan) body.set("plan", "1");
    try {
      const res = await fetch("/api/file-assurance/upload", { method: "POST", body });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.id) throw new Error(json.error ?? "The machine jammed. Please try again.");
      setDone(json);
      setBalance(json.balance);
      setFiles([]);
      setPhase("done");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The machine jammed. Please try again.");
      setPhase(files.length ? "loaded" : "idle");
    }
  }

  const working = phase === "working";
  return (
    <section className="fa-machine" aria-label="Audit machine">
      <div className="fa-machine__top">
        <div>
          <p className="fa-machine__brand">RoomsNow · Audit machine</p>
          <p className="fa-machine__sub">Drop files in, pick the depth, pull the lever.</p>
        </div>
        <div className="fa-meter" aria-live="polite">
          <span className="fa-meter__label">Credits</span>
          <span className="fa-meter__value">{unlimited ? "∞" : balance}</span>
          {!unlimited && <span className={clsx("fa-meter__free", !freeLeft && "is-used")}>{freeLeft ? "1 free Oversight today" : "Free audit used today"}</span>}
        </div>
      </div>

      {/* Hopper */}
      <div
        role="button"
        tabIndex={0}
        aria-label="Add files to the machine"
        aria-disabled={working}
        onClick={() => !working && input.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && !working && input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}
        className={clsx("fa-hopper", over && "is-over", working && "is-feeding")}
      >
        <div className="fa-hopper__papers" aria-hidden>
          {files.slice(-8).map((f, i) => <span key={`${f.name}-${f.size}`} className="fa-paper" style={{ ["--i" as string]: i, ["--r" as string]: `${((i * 37) % 21) - 10}deg` }}>{f.name.split(".").pop()?.slice(0, 4)}</span>)}
        </div>
        <span className="fa-hopper__label">{files.length ? `${files.length} file${files.length === 1 ? "" : "s"} · ${mb(total)}` : over ? "Let go to drop" : "Drop files here"}</span>
        <span className="fa-hopper__hint">RMS exports, Excel, PDF, Word, scans · 25MB a file, 200MB a batch</span>
        <input ref={input} id="fa-machine-picker" type="file" multiple accept={ACCEPT} className="sr-only" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
      </div>
      {files.length > 0 && !working && (
        <ul className="fa-filelist">
          {files.map((f) => (
            <li key={`${f.name}-${f.size}`}>
              <span className="truncate">{f.name}</span>
              <span className={clsx("tabular-nums", f.size > MAX_FILE && "text-[#ffb4a8]")}>{f.size > MAX_FILE ? "over 25MB, left out" : mb(f.size)}</span>
              <button type="button" aria-label={`Remove ${f.name}`} onClick={() => { const next = files.filter((x) => x !== f); setFiles(next); setPhase(next.length ? "loaded" : "idle"); }}>×</button>
            </li>
          ))}
        </ul>
      )}

      {/* Body: gears, screen, lamps */}
      <div className={clsx("fa-body", working && "is-running")}>
        <svg className="fa-gear fa-gear--a" viewBox="0 0 100 100" aria-hidden><path d={GEAR} /><circle cx="50" cy="50" r="12" /></svg>
        <svg className="fa-gear fa-gear--b" viewBox="0 0 100 100" aria-hidden><path d={GEAR} /><circle cx="50" cy="50" r="12" /></svg>
        <div className="fa-screen" role="status">
          <span className="fa-screen__scan" aria-hidden />
          {working ? <>&gt; {steps[step]}<span className="fa-caret" aria-hidden>_</span></>
            : phase === "done" && done ? <>&gt; Done. {done.residents} resident{done.residents === 1 ? "" : "s"} checked{done.locked ? " · LOCKED" : done.free ? " · free audit" : done.cost ? ` · ${done.cost} credits` : ""}</>
            : files.length ? <>&gt; Ready. {TIERS[tier].label}{plan ? " + action plan" : ""} · {free ? "free today" : `${perResident} credit${perResident === 1 ? "" : "s"} a resident`}</>
            : <>&gt; Waiting for files<span className="fa-caret" aria-hidden>_</span></>}
        </div>
        <ol className="fa-lamps" aria-hidden>
          {steps.map((s, i) => <li key={s} className={clsx(working && i < step && "is-done", working && i === step && "is-on", phase === "done" && "is-done")} title={s} />)}
        </ol>
      </div>

      {/* Controls */}
      <div className="fa-controls">
        <fieldset className="fa-dial">
          <legend>Depth</legend>
          <div className="fa-dial__knob" style={{ ["--a" as string]: `${ANGLE[tier]}deg` }} aria-hidden><span /></div>
          <div className="fa-dial__options">
            {ORDER.map((t) => (
              <label key={t} className={clsx(tier === t && "is-on", t !== "OVERSIGHT" && !aiReady && "is-off")}>
                <input type="radio" name="fa-tier" id={`fa-tier-${t}`} value={t} checked={tier === t} disabled={working} onChange={() => setTier(t)} className="sr-only" />
                <strong>{TIERS[t].label.replace(" audit", "")}</strong>
                <span>{TIERS[t].perResident} credit{TIERS[t].perResident === 1 ? "" : "s"} / resident</span>
              </label>
            ))}
          </div>
          <p className="fa-dial__blurb">{TIERS[tier].blurb}{tier !== "OVERSIGHT" && !aiReady ? " Needs AI reading turned on in Settings." : ""}</p>
        </fieldset>
        <label className={clsx("fa-switch", plan && "is-on")}>
          <input type="checkbox" id="fa-plan" checked={plan} disabled={working} onChange={(e) => setPlan(e.target.checked)} className="sr-only" />
          <span className="fa-switch__track" aria-hidden><span /></span>
          <span><strong>Action plan</strong> +{PLAN_PER_RESIDENT} / resident<br /><span className="fa-switch__sub">What to do for every finding, worker and resident plans, actions for staff</span></span>
        </label>
        <button type="button" className={clsx("fa-lever", working && "is-pulled")} onClick={run} disabled={working || !files.length}>
          <span className="fa-lever__arm" aria-hidden><span /></span>
          {working ? "Processing…" : "Pull to run"}
        </button>
      </div>

      <details className="fa-details">
        <summary>Request details (optional)</summary>
        <form ref={form} onSubmit={(e) => e.preventDefault()} className="grid gap-3 pt-3 sm:grid-cols-2">
          <div><label className="label" htmlFor="fa-requested-by">Who asked for the records</label><input id="fa-requested-by" name="requestedBy" maxLength={80} className="field" placeholder="e.g. Birmingham City Council HB review" /></div>
          <div><label className="label" htmlFor="fa-due">Due by</label><input id="fa-due" name="dueBy" type="date" className="field" /></div>
          <div><label className="label" htmlFor="fa-request">Request date</label><input id="fa-request" name="requestDate" type="date" className="field" /></div>
          <div className="grid grid-cols-2 gap-2">
            <div><label className="label" htmlFor="fa-claim-start">Claim from</label><input id="fa-claim-start" name="claimStart" type="date" className="field" /></div>
            <div><label className="label" htmlFor="fa-claim-end">Claim to</label><input id="fa-claim-end" name="claimEnd" type="date" className="field" /></div>
          </div>
        </form>
      </details>

      {error && <p role="alert" className="fa-error">{error}</p>}

      {/* Output tray */}
      <div className="fa-tray">
        {phase === "done" && done && (
          <div className={clsx("fa-ticket", done.locked && "is-locked")}>
            <div className="fa-ticket__counts">
              <span><b>{done.counts.major}</b> MAJOR</span><span><b>{done.counts.high}</b> HIGH</span><span><b>{done.counts.medium}</b> MEDIUM</span><span><b>{done.counts.ok}</b> OK</span>
            </div>
            <div className="fa-ticket__lines" aria-hidden><i /><i /><i /><i /></div>
            {done.locked && <span className="fa-ticket__stamp">Locked</span>}
            <p className="fa-ticket__note">{done.locked ? `Not enough credits for this one (${done.cost} needed, you have ${done.balance}). The ratings are above; unlock the rest or buy credits.` : "Your report is ready."}</p>
            <a href={`/provider/file-assurance/runs/${done.id}`} className="btn-primary">{done.locked ? "Unlock options" : "Open the report"}</a>
          </div>
        )}
      </div>
    </section>
  );
}

// 10-tooth gear outline.
const GEAR = Array.from({ length: 10 }, (_, i) => {
  const a = (i / 10) * Math.PI * 2;
  const p = (r: number, d: number) => `${(50 + r * Math.cos(a + d)).toFixed(1)} ${(50 + r * Math.sin(a + d)).toFixed(1)}`;
  return `${i ? "L" : "M"}${p(36, -0.2)} L${p(46, -0.12)} L${p(46, 0.12)} L${p(36, 0.2)} L${p(36, 0.43)}`;
}).join(" ") + " Z";
