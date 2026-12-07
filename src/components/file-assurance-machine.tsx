"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { clsx } from "@/lib/clsx";
import { FREE_MAX_FILES, freeText, priceCap, TIERS, type Tier, type Work } from "@/lib/file-assurance/credits";

const MAX_FILE = 25 * 1024 * 1024;
const MAX_ZIP = 150 * 1024 * 1024;
const tooBig = (f: File) => f.size > (/\.zip$/i.test(f.name) ? MAX_ZIP : MAX_FILE);
const MAX_BATCH = 200 * 1024 * 1024;
const ACCEPT = ".zip,.csv,.tsv,.xlsx,.xls,.pdf,.docx,.doc,.odt,.rtf,.txt,.jpg,.jpeg,.png,.heic";
const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)}MB`;
const ORDER: Tier[] = ["OVERSIGHT", "MILD", "INTENSE"];
const ANGLE: Record<Tier, number> = { OVERSIGHT: -50, MILD: 0, INTENSE: 50 };

type Done = { id: string; plan?: boolean; locked: boolean; cost: number; free: boolean; residents: number; counts: { major: number; high: number; medium: number; ok: number }; balance: number };
type Phase = "idle" | "loaded" | "working" | "done";
type Quote = { work: Work; prices: Record<Tier, { base: number; plan: number }>; token: string; roster?: { residents: { name: string; files: number }[]; unplaced: string[] } };
const k = (n: number) => (n >= 10000 ? `${Math.round(n / 1000)}k` : n.toLocaleString("en-GB"));

/**
 * The audit machine: drop files in the hopper, set the dial, pull the lever.
 * Files go straight to the server and aren't kept. The machine weighs the
 * batch first (notes, risk entries, documents, words) and shows the exact
 * price for each depth before the lever is pulled.
 */
export function AuditMachine({ balance: startBalance, freeLeft, aiReady, unlimited, canBuy = true }: { balance: number; freeLeft: Record<Tier, number>; aiReady: boolean; unlimited: boolean; canBuy?: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [tier, setTier] = useState<Tier>("OVERSIGHT");
  const [plan, setPlan] = useState(false);
  const [over, setOver] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [balance, setBalance] = useState(startBalance);

  const [quote, setQuote] = useState<Quote | null>(null);
  const [weighing, setWeighing] = useState(false);
  const total = files.reduce((n, f) => n + f.size, 0);
  const cost = quote ? quote.prices[tier][plan ? "plan" : "base"] : null;
  const priceText = cost != null ? `${cost} credit${cost === 1 ? "" : "s"}${unlimited ? ", not charged" : ""}` : weighing ? "weighing the files…" : `up to ${priceCap(tier, plan)} credits a resident`;

  // Weigh the batch whenever it changes, so the price is known before the run.
  useEffect(() => {
    setQuote(null);
    const ok = files.filter((f) => !tooBig(f));
    if (!ok.length || total > MAX_BATCH) return;
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      setWeighing(true);
      const body = new FormData();
      for (const f of ok) body.append("files", f, f.name);
      try {
        const res = await fetch("/api/file-assurance/quote", { method: "POST", body, signal: ctl.signal });
        if (res.ok) setQuote(await res.json());
      } catch { /* the run still prices itself */ }
      if (!ctl.signal.aborted) setWeighing(false);
    }, 500);
    return () => { clearTimeout(t); ctl.abort(); setWeighing(false); };
  }, [files, total]);
  // Zips count as one here; the server counts what is inside them.
  const free = !unlimited && !plan && freeLeft[tier] > 0 && files.length <= FREE_MAX_FILES;
  const deep = tier !== "OVERSIGHT";
  const steps = ["Scanning for viruses", "Reading scans", "Checking dates, logins and STAR", ...(deep ? ["Reading the notes in depth"] : []), ...(plan ? ["Writing the action plan"] : []), "Putting the report together"];
  // The run is one request, so the screen keeps a running commentary and a clock while it waits,
  // looping through the in-depth stages so a long Intense check never looks frozen.
  const ticker = [
    "Scanning for viruses", "Reading the files", "Matching files to residents",
    ...(deep
      ? ["Reading each support note", "Checking the support given against needs", "Comparing risks with what the notes say", "Checking follow-up after disclosures", "Looking at the quality of each note", "Weighing up each finding", ...(plan ? ["Drafting actions for each worker", "Writing each resident's plan"] : []), "Writing the summary"]
      : ["Checking session dates", "Checking logins and who wrote what", "Checking risk assessments and reviews", "Looking for gaps in support"]),
    "Putting the report together",
  ];
  const tick = Math.floor(elapsed / (deep ? 4 : 1.4));
  const loopFrom = 3;
  const message = tick < ticker.length ? ticker[tick] : ticker[loopFrom + ((tick - ticker.length) % (ticker.length - loopFrom))];
  const step = Math.min(Math.floor(elapsed / (deep ? 4 : 1.4)), steps.length - 1);
  // Creeps towards 95% on a curve sized to the depth, then waits for the result.
  const expected = tier === "INTENSE" ? 120 : tier === "MILD" ? 50 : 10;
  const progress = phase === "done" ? 100 : phase === "working" ? Math.round(95 * (1 - Math.exp(-elapsed / expected))) : 0;
  const clock = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`;

  useEffect(() => {
    if (phase !== "working") return;
    setElapsed(0);
    const t = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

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
    if (files.length > TIERS[tier].maxFiles) return setError(`${TIERS[tier].label} takes up to ${TIERS[tier].maxFiles} files at a time. Split the batch.`);
    setPhase("working");
    setError(null);
    const body = new FormData(form.current ?? undefined);
    for (const f of files.filter((x) => !tooBig(x))) body.append("files", f, f.name);
    body.set("modified", JSON.stringify(Object.fromEntries(files.map((f) => [f.name, f.lastModified]))));
    body.set("tier", tier);
    if (plan) body.set("plan", "1");
    if (quote) body.set("quote", quote.token);
    try {
      const res = await fetch("/api/file-assurance/upload", { method: "POST", body });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.id) throw new Error(json.error ?? "The machine jammed. Please try again.");
      setDone({ ...json, plan });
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
  const shown = useCountUp(balance);
  return (
    <section className={clsx("fa-machine", working && "is-working", phase === "done" && "is-done", over && "is-over")} aria-label="Audit machine">
      <span className="fa-steam" aria-hidden><i /><i /><i /></span>
      <div className="fa-machine__top">
        <div>
          <p className="fa-machine__brand">RoomsNow · Audit machine</p>
          <p className="fa-machine__sub">Drop files in, pick the depth, pull the lever.</p>
        </div>
        <a href={canBuy ? "/provider/file-assurance/credits" : undefined} className="fa-meter" aria-live="polite" title={canBuy ? "Buy more credits" : "Credits from your organisation"}>
          <span className="fa-meter__label">Credits</span>
          <span className="fa-meter__value">{unlimited ? "∞" : shown}</span>
          {!unlimited && <span className={clsx("fa-meter__free", Object.values(freeLeft).every((n) => !n) && "is-used")}>{freeText(freeLeft)}</span>}
          {!unlimited && canBuy && <span className="fa-meter__buy">+ Buy credits</span>}
        </a>
      </div>

      <div className="fa-row">
      <div className="fa-col">
      <p className="fa-step"><b>1</b> Drop the files in</p>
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
        <span className="fa-hopper__hint">RMS exports, Excel, PDF, Word, scans or a .zip of a whole folder · 200MB a batch · files are read, then deleted, never stored</span>
        <input ref={input} id="fa-machine-picker" type="file" multiple accept={ACCEPT} className="sr-only" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
      </div>
      {files.length > 0 && !working && (
        <ul className="fa-filelist">
          {files.map((f) => (
            <li key={`${f.name}-${f.size}`}>
              <span className="truncate">{f.name}</span>
              <span className={clsx("tabular-nums", tooBig(f) && "text-[#ffb4a8]")}>{tooBig(f) ? "too big, left out" : mb(f.size)}</span>
              <button type="button" aria-label={`Remove ${f.name}`} onClick={() => { const next = files.filter((x) => x !== f); setFiles(next); setPhase(next.length ? "loaded" : "idle"); }}>×</button>
            </li>
          ))}
        </ul>
      )}
      {quote?.roster && files.length > 0 && !working && (
        <div className="fa-roster" aria-live="polite">
          <p className="fa-roster__head">{quote.roster.residents.length} resident{quote.roster.residents.length === 1 ? "" : "s"} found · check before you run</p>
          <ul className="fa-filelist">
            {quote.roster.residents.map((r) => <li key={r.name}><span className="truncate">{r.name}</span><span className="tabular-nums">{r.files} file{r.files === 1 ? "" : "s"}</span><span /></li>)}
          </ul>
          {quote.roster.unplaced.length > 0 && (
            <p className="fa-roster__warn">{quote.roster.unplaced.length} file{quote.roster.unplaced.length === 1 ? "" : "s"} not matched to anyone, so {quote.roster.unplaced.length === 1 ? "it won't" : "they won't"} be checked: {quote.roster.unplaced.slice(0, 5).map((n) => n.split(" - ").pop()).join(", ")}{quote.roster.unplaced.length > 5 ? "…" : ""}. Put the resident&apos;s name in the file or folder name.</p>
          )}
          {quote.work.notes > 0 && quote.work.risks === 0 && (
            <p className="fa-roster__warn">No risk assessment or STAR found in these files. The notes will be checked on their own. Add each resident&apos;s risk assessment to check their risks and reviews against what the notes say.</p>
          )}
          <p className="fa-roster__sub">Same person twice under different spellings? They&apos;d be checked and charged twice. Rename the files to match, then drop them in again.</p>
        </div>
      )}

      </div>
      <div className="fa-col">
      <p className="fa-step"><b>4</b> Watch it work</p>
      {/* Body: gears, screen, lamps */}
      <div className={clsx("fa-body", working && "is-running")}>
        <svg className="fa-gear fa-gear--a" viewBox="0 0 100 100" aria-hidden><path d={GEAR} /><circle cx="50" cy="50" r="12" /></svg>
        <svg className="fa-gear fa-gear--b" viewBox="0 0 100 100" aria-hidden><path d={GEAR} /><circle cx="50" cy="50" r="12" /></svg>
        <div className="fa-screen" role="status">
          <span className="fa-screen__scan" aria-hidden />
          {working ? <>&gt; <span key={message + tick} className="fa-type" style={{ ["--n" as string]: message.length }}>{message}</span><span className="fa-caret" aria-hidden>_</span><br /><span className="fa-screen__clock">&gt; {clock} {deep ? "· in-depth checks take 1 to 4 minutes, keep this page open" : "· nearly there"}</span></>
            : phase === "done" && done ? <>&gt; Done. {done.residents} resident{done.residents === 1 ? "" : "s"} checked{done.locked ? " · LOCKED" : done.free ? " · free audit" : done.cost ? ` · ${done.cost} credits` : ""}</>
            : files.length ? <>&gt; {weighing ? "Weighing" : "Ready"}. {TIERS[tier].label}{plan ? " + action plan" : ""} · {free ? "free today" : priceText}{quote && <><br />&gt; {quote.work.residents} resident{quote.work.residents === 1 ? "" : "s"} · {k(quote.work.notes)} notes · {k(quote.work.risks)} risk entries · {k(quote.work.docs)} docs · {k(quote.work.words)} words</>}</>
            : <>&gt; Waiting for files<span className="fa-caret" aria-hidden>_</span><br />&gt; Set: {TIERS[tier].label}{plan ? " + action plan" : ""} · {free ? "free today" : `priced by your files, max ${priceCap(tier, plan)} credits a resident`}</>}
        </div>
        <div className="fa-progress" aria-hidden><span style={{ width: `${progress}%` }} /></div>
        <ol className="fa-lamps">
          {steps.map((s, i) => <li key={s} className={clsx(working && i < step && "is-done", working && i === step && "is-on", phase === "done" && "is-done")}><i aria-hidden />{s}</li>)}
        </ol>
      </div>
      </div>
      </div>

      {/* Controls */}
      <div className="fa-controls">
        <fieldset className="fa-dial">
          <legend><b>2</b> How deep?</legend>
          <div className="fa-dial__knob" style={{ ["--a" as string]: `${ANGLE[tier]}deg` }} aria-hidden><span /></div>
          <div className="fa-dial__options">
            {ORDER.map((t) => (
              <label key={t} className={clsx(tier === t && "is-on", t !== "OVERSIGHT" && !aiReady && "is-off")}>
                <input type="radio" name="fa-tier" id={`fa-tier-${t}`} value={t} checked={tier === t} disabled={working} onChange={() => setTier(t)} className="sr-only" />
                <strong>{TIERS[t].label.replace(" audit", "")}</strong>
                <span>{quote ? `${quote.prices[t].base} credit${quote.prices[t].base === 1 ? "" : "s"}` : `up to ${priceCap(t, false)} credits a resident`} · {TIERS[t].maxFiles} files max</span>
                {!unlimited && freeLeft[t] > 0 && <span className="fa-free-tag">{freeLeft[t]} free today</span>}
              </label>
            ))}
          </div>
          <p className="fa-dial__blurb">{TIERS[tier].blurb}{tier !== "OVERSIGHT" && !aiReady ? " Needs AI reading turned on in Settings." : ""}</p>
        </fieldset>
        <div className="fa-planbox">
        <p className="fa-step"><b>3</b> Add the action plan?</p>
        <label className={clsx("fa-switch", plan && "is-on")}>
          <input type="checkbox" id="fa-plan" checked={plan} disabled={working} onChange={(e) => setPlan(e.target.checked)} className="sr-only" />
          <span className="fa-switch__track" aria-hidden><span /></span>
          <span><strong>{plan ? "Action plan added" : "Add action plan"}</strong> {quote ? `+${quote.prices[tier].plan - quote.prices[tier].base} credits` : "+25%"}</span>
        </label>
        <ul className={clsx("fa-plan", plan && "is-on")} aria-live="polite">
          <li>A next step for every finding</li>
          <li>Each worker&apos;s action plan (PDF)</li>
          <li>A plan per resident (PDF)</li>
          <li>Tasks on the Actions tab, with due dates</li>
          <li>Email workers their tasks</li>
        </ul>
        {!plan && <p className="fa-switch__sub">Without it you get the findings only.</p>}
        </div>
        <button type="button" className={clsx("fa-lever", working && "is-pulled")} onClick={run} disabled={working || !files.length}>
          <span className="fa-lever__arm" aria-hidden><span /></span>
          {working && <span className="fa-sparks" aria-hidden>{Array.from({ length: 8 }, (_, i) => <i key={i} style={{ ["--a" as string]: `${i * 45}deg` }} />)}</span>}
          {working ? "Processing…" : files.length ? "Pull to run" : "Add files first"}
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
            {!done.locked && <span className="fa-confetti" aria-hidden>{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ ["--x" as string]: `${(i * 53) % 100}%`, ["--d" as string]: `${(i % 5) * 0.08}s`, ["--c" as string]: ["#ffc857", "#7cf2a5", "#ff7a66", "#8ec5ff"][i % 4] }} />)}</span>}
            <div className="fa-ticket__counts">
              <span><b>{done.counts.major}</b> MAJOR</span><span><b>{done.counts.high}</b> HIGH</span><span><b>{done.counts.medium}</b> MEDIUM</span><span><b>{done.counts.ok}</b> OK</span>
            </div>
            <div className="fa-ticket__lines" aria-hidden><i /><i /><i /><i /></div>
            {done.locked && <span className="fa-ticket__stamp">Locked</span>}
            <p className="fa-ticket__note">{done.locked ? `Not enough credits for this one (${done.cost} needed, you have ${done.balance}). The ratings are above; unlock the rest or buy credits.` : "Your report is ready."}</p>
            <div className="flex flex-wrap gap-2">
              <a href={`/provider/file-assurance/runs/${done.id}`} className="btn-primary">{done.locked ? "Unlock options" : "Open the report"}</a>
              {!done.locked && done.plan && <a href={`/provider/file-assurance/actions?run=${done.id}`} className="btn-secondary">Actions by worker</a>}
            </div>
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

/** Rolls the credit meter up or down to a new balance. */
function useCountUp(target: number) {
  const [value, setValue] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = from.current;
    if (start === target || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      from.current = target;
      return setValue(target);
    }
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 700);
      setValue(Math.round(start + (target - start) * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
      else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return value;
}
