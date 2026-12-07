"use client";

import { useEffect, useRef, useState } from "react";
import { clsx } from "@/lib/clsx";
import { parseStart, personalise, roadmapPrice, roadmapText, routeStops, stopDate, type Roadmap, type Session } from "@/lib/file-assurance/roadmap";
import { RiskTracks, RouteMap, RouteTimeline } from "./roadmap-diagrams";
import { toast } from "./toast";

/**
 * Support Roadmap, as a machine: load the documents into two slots, set the
 * route (how many weeks, how often, how long), pull the lever. The roadmap
 * comes out as a road of weekly stops, one session guide at a time.
 * Everything lives in this page until the worker downloads it; nothing about
 * the resident is saved on RoomsNow.
 */

type Result = { roadmap: Roadmap; notes: string[]; warnings: string[]; cost: number; update: boolean };
const ACCEPT = ".pdf,.docx,.odt,.rtf,.txt,.xlsx,.csv,.jpg,.jpeg,.png";
const FLAG_TONE: Record<string, string> = { "Review required": "bg-clay-light text-clay", Safeguarding: "bg-clay-light text-clay", Contradiction: "bg-caution-surface text-caution", Gap: "bg-caution-surface text-caution", "Out of date": "bg-caution-surface text-caution" };
const STAGES = ["Scanning for viruses", "Reading the documents", "Taking out names and addresses", "Matching goals to risk controls", "Writing the session guides", "Checking every control has a source"];
const TICKER = [...STAGES.slice(0, 4), "Planning week by week", "Writing what to say", "Writing the 'if they say…' replies", "Finding signs to watch for", ...STAGES.slice(4)];
const WEEK_ANGLE: Record<string, number> = { "4": -60, "6": -20, "8": 20, "12": 60 };

export function SupportRoadmap({ balance, worker }: { balance: number | null; worker: string }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [roadmap, setRoadmap] = useState<Roadmap | null>(null);
  const [who, setWho] = useState({ name: "", address: "" });
  const [previousText, setPreviousText] = useState("");
  const [weeks, setWeeks] = useState("6");
  const [loaded, setLoaded] = useState({ risk: false, plan: false });
  const [current, setCurrent] = useState(0);
  const [done, setDone] = useState<Set<number>>(new Set());
  const [route, setRoute] = useState({ start: "", frequency: "weekly" });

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
      setCurrent(0);
      setDone(new Set());
      setWho({ name, address: String(data.get("address") ?? "") });
      setRoute({ start: String(data.get("start") ?? ""), frequency: String(data.get("frequency") ?? "weekly") });
      toast.success(r.cost ? `Roadmap ready. ${r.cost} credits used.` : "Roadmap ready.");
      setTimeout(() => document.getElementById("roadmap")?.scrollIntoView({ behavior: "smooth" }), 50);
    } catch {
      setError("Couldn't reach RoomsNow. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function pdf(mode: "preview" | "download" | "print", resident = false) {
    if (!roadmap) return;
    const res = await fetch("/api/file-assurance/roadmap/pdf", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ roadmap, ...who, ...route, resident }) });
    if (!res.ok) return toast.error("The PDF couldn't be made. Try again.");
    const url = URL.createObjectURL(await res.blob());
    if (mode === "preview") window.open(url, "_blank", "noopener");
    else if (mode === "download") {
      const a = document.createElement("a");
      a.href = url;
      a.download = `${resident ? "My roadmap" : "Support roadmap"} - ${who.name || "resident"} - ${new Date().toISOString().slice(0, 10)}.pdf`;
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
    toast.info("Add what's changed or how the sessions went, load the current documents, then pull the lever.");
  }

  const setSession = (i: number, s: Session) => setRoadmap((r) => (r ? { ...r, sessions: r.sessions.map((x, n) => (n === i ? s : x)) } : r));
  const move = (i: number, d: -1 | 1) => {
    if (!roadmap || i + d < 0 || i + d >= roadmap.sessions.length) return;
    const s = [...roadmap.sessions];
    [s[i], s[i + d]] = [s[i + d], s[i]];
    setRoadmap({ ...roadmap, sessions: s.map((x, n) => ({ ...x, week: n + 1 })) });
    setCurrent(i + d);
  };
  const remove = (i: number) => {
    if (!roadmap || roadmap.sessions.length < 2) return;
    setRoadmap({ ...roadmap, sessions: roadmap.sessions.filter((_, n) => n !== i).map((x, n) => ({ ...x, week: n + 1 })) });
    setCurrent(Math.max(0, Math.min(i, roadmap.sessions.length - 2)));
    setDone(new Set());
  };
  const toggleDone = (i: number) => setDone((d) => { const n = new Set(d); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  const updating = Boolean(previousText.trim());
  const cost = roadmapPrice(Number(weeks), updating);

  // One request, so the screen keeps a commentary and lamps while it waits (about 2 minutes).
  const tick = Math.floor(seconds / 6);
  const message = TICKER[Math.min(tick, TICKER.length - 1)];
  const stage = Math.min(Math.floor(seconds / 20), STAGES.length - 1);
  const progress = busy ? Math.round(95 * (1 - Math.exp(-seconds / 70))) : result ? 100 : 0;
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const ready = loaded.risk || loaded.plan;
  const sessions = roadmap?.sessions ?? [];
  const at = Math.min(current, Math.max(0, sessions.length - 1));
  const stops = roadmap ? routeStops(roadmap, parseStart(route.start) ?? new Date(), route.frequency) : [];

  return (
    <div className="space-y-6">
      <form ref={formRef} onSubmit={generate} className={clsx("fa-machine", busy && "is-working", result && !busy && "is-done")} aria-label="Roadmap machine">
        <div className="fa-machine__top">
          <div>
            <p className="fa-machine__brand">RoomsNow · Roadmap machine</p>
            <p className="fa-machine__sub">{updating ? "Updating an earlier roadmap: load the current documents and say what's changed." : "Load the documents, set the route, pull the lever."}</p>
          </div>
          <a href="/provider/file-assurance/credits" className="fa-meter" title="Buy more credits">
            <span className="fa-meter__label">Credits</span>
            <span className="fa-meter__value">{balance === null ? "∞" : balance}</span>
            <span className="fa-meter__free">{balance === null ? "Admin: not charged" : `This run: ${cost} credits`}</span>
          </a>
        </div>

        <div className="fa-row">
          <div className="fa-col">
            <p className="fa-step"><b>1</b> Who&apos;s it for</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className="label rm-label" htmlFor="rm-name">Resident name <span className="text-[#ff7a66]">*</span></label><input id="rm-name" name="name" required maxLength={120} className="field" autoComplete="off" /></div>
              <div><label className="label rm-label" htmlFor="rm-address">Address</label><input id="rm-address" name="address" maxLength={400} className="field" autoComplete="off" /></div>
            </div>
            <p className="fa-step mt-2"><b>2</b> Load the documents</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <DocSlot id="risk" label="Risk assessment" busy={busy} onLoaded={(v) => setLoaded((l) => ({ ...l, risk: v }))} />
              <DocSlot id="plan" label="Support plan" busy={busy} onLoaded={(v) => setLoaded((l) => ({ ...l, plan: v }))} />
            </div>
            <div>
              <label className="label rm-label" htmlFor="rm-other">Other documents (optional): referral, intro pack, recent session notes</label>
              <input id="rm-other" name="otherFiles" type="file" multiple accept={ACCEPT} className="rm-file" />
            </div>
          </div>

          <div className="fa-col">
            <p className="fa-step"><b>4</b> Watch it plan</p>
            <div className={clsx("fa-body", busy && "is-running")}>
              <RoadIcon className="fa-gear fa-gear--a" />
              <RoadIcon className="fa-gear fa-gear--b" />
              <div className="fa-screen" role="status">
                <span className="fa-screen__scan" aria-hidden />
                {busy ? <>&gt; <span key={message} className="fa-type" style={{ ["--n" as string]: message.length }}>{message}</span><span className="fa-caret" aria-hidden>_</span><br /><span className="fa-screen__clock">&gt; {clock} · takes about 2 minutes, keep this page open</span></>
                  : result && roadmap ? <>&gt; Route planned. {roadmap.sessions.length} sessions{result.cost ? ` · ${result.cost} credits` : ""}{roadmap.flags.length ? ` · ${roadmap.flags.length} to check` : ""}</>
                  : ready ? <>&gt; Ready. {[loaded.risk && "Risk assessment", loaded.plan && "support plan"].filter(Boolean).join(" + ")} loaded<br />&gt; Route: {weeks} weeks · {balance === null ? "not charged" : `${cost} credits`}</>
                  : <>&gt; Waiting for documents<span className="fa-caret" aria-hidden>_</span><br />&gt; Load a risk assessment and a support plan</>}
              </div>
              <div className="fa-progress" aria-hidden><span style={{ width: `${progress}%` }} /></div>
              <ol className="fa-lamps">
                {STAGES.map((s, i) => <li key={s} className={clsx(busy && i < stage && "is-done", busy && i === stage && "is-on", result && !busy && "is-done")}><i aria-hidden />{s}</li>)}
              </ol>
            </div>
          </div>
        </div>

        <div className="fa-controls">
          <fieldset className="fa-dial">
            <legend><b>3</b> Set the route</legend>
            <div className="fa-dial__knob" style={{ ["--a" as string]: `${WEEK_ANGLE[weeks]}deg` }} aria-hidden><span /></div>
            <div className="fa-dial__options" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}>
              {["4", "6", "8", "12"].map((w) => (
                <label key={w} className={clsx(weeks === w && "is-on")}>
                  <input type="radio" name="weeks" value={w} checked={weeks === w} disabled={busy} onChange={() => setWeeks(w)} className="sr-only" />
                  <strong>{w} weeks</strong>
                  <span>{w === "4" ? "A short push on one goal" : w === "6" ? "The usual plan" : w === "8" ? "A longer route" : "About 3 months"}</span>
                  <span className="fa-free-tag">{balance === null ? "free for admins" : `${roadmapPrice(Number(w), updating)} credits`}</span>
                </label>
              ))}
            </div>
            <div className="col-span-full grid gap-2 sm:grid-cols-4">
              <div className="grid gap-1">
                <label htmlFor="rm-start" className="rm-label text-[11.5px] font-bold uppercase tracking-wide">First session</label>
                <input id="rm-start" name="start" type="date" defaultValue={new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)} disabled={busy} className="field py-1.5" />
              </div>
              <Toggle name="frequency" label="How often" options={[["weekly", "Weekly"], ["fortnightly", "Fortnightly"]]} disabled={busy} />
              <Toggle name="length" label="Session length" value="60 minutes" options={[["30 minutes", "30 min"], ["60 minutes", "60 min"], ["90 minutes", "90 min"]]} disabled={busy} />
              <Toggle name="mode" label="How" options={[["face", "Face to face"], ["phone", "Phone"]]} disabled={busy} />
            </div>
          </fieldset>
          <button type="submit" className={clsx("fa-lever", busy && "is-pulled")} disabled={busy || !ready}>
            <span className="fa-lever__arm" aria-hidden><span /></span>
            {busy && <span className="fa-sparks" aria-hidden>{Array.from({ length: 8 }, (_, i) => <i key={i} style={{ ["--a" as string]: `${i * 45}deg` }} />)}</span>}
            {busy ? `Planning… ${clock}` : ready ? `${updating ? "Pull to update" : "Pull to plan"}${balance === null ? "" : ` · ${cost} credits`}` : "Load documents first"}
          </button>
        </div>

        <details className="fa-details" open={updating}>
          <summary>What&apos;s changed and resident preferences (optional, makes it better)</summary>
          <div className="grid gap-3 pt-3 sm:grid-cols-2">
            <div>
              <label className="label rm-label" htmlFor="rm-changes">What has changed recently?</label>
              <textarea id="rm-changes" name="changes" rows={3} maxLength={4000} className="field" placeholder="e.g. Missed last week's session. New worry about rent arrears. Started volunteering on Tuesdays." />
            </div>
            <div>
              <label className="label rm-label" htmlFor="rm-prefs">Resident preferences</label>
              <textarea id="rm-prefs" name="preferences" rows={3} maxLength={2000} className="field" placeholder="e.g. Mornings are best. Likes football. Struggles with long phone calls. First language Polish." />
            </div>
          </div>
        </details>
        <details className="fa-details" open={updating}>
          <summary>Updating an earlier roadmap?</summary>
          <p className="mt-2">Load the roadmap PDF you downloaded last time, or paste it. Sessions already done stay out; new and changed ones are marked.</p>
          <input name="previousFile" type="file" accept=".pdf,.txt,.docx" className="rm-file mt-2" aria-label="Previous roadmap PDF" />
          <textarea name="previousText" rows={4} value={previousText} onChange={(e) => setPreviousText(e.target.value)} className="field mt-2" placeholder="…or paste the previous roadmap" aria-label="Previous roadmap text" />
        </details>
        {error && <p role="alert" className="fa-error">{error}</p>}
      </form>

      {roadmap && result && (
        <section id="roadmap" className="space-y-5" aria-label="Support roadmap">
          <div className="sticky top-0 z-20 -mx-1 flex flex-wrap gap-2 bg-paper/95 px-1 py-2 backdrop-blur print:hidden">
            <button type="button" className="btn-secondary" onClick={startUpdate}>Update upcoming sessions</button>
            <button type="button" className="btn-secondary" onClick={() => pdf("preview")}>Preview PDF</button>
            <button type="button" className="btn-primary" onClick={() => pdf("download")}>Download PDF</button>
            <button type="button" className="btn-secondary" onClick={() => pdf("print")}>Print</button>
            <button type="button" className="btn-secondary" onClick={() => pdf("print", true)}>Print resident copy</button>
            <button type="button" className="btn-secondary" onClick={() => navigator.clipboard.writeText(roadmapText(roadmap, `Support roadmap: ${who.name}`)).then(() => toast.success("Copied."))}>Copy as text</button>
          </div>
          {roadmap.safeguarding && <p role="alert" className="rounded-card bg-clay-light p-4 text-[15px] font-semibold text-clay">Follow your safeguarding procedure and speak to your manager or safeguarding lead before this session.</p>}
          {[...result.warnings, ...result.notes].map((w) => <p key={w} className="rounded-card border border-caution/40 bg-caution-surface p-3 text-[13.5px] text-caution">{w}</p>)}

          <div className="card p-5">
            <p className="text-[12px] font-bold uppercase tracking-wide text-ink-faint">Support roadmap</p>
            <h2 className="text-[22px] font-bold">{who.name}</h2>
            {who.address && <p className="text-[14px] text-ink-soft">{who.address}</p>}
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <div>
                <h3 className="font-bold">Where they&apos;re heading</h3>
                <ul className="mt-1 space-y-1.5 text-[14.5px]">{roadmap.goals.map((g) => <li key={g.text} className="flex gap-2"><span aria-hidden className="text-pine">★</span><span>{g.text} {g.source && <Src>{g.source}</Src>}</span></li>)}</ul>
              </div>
              <div className="rounded-card bg-pine-light p-4">
                <p className="text-[12px] font-bold uppercase tracking-wide text-pine-dark">Next session</p>
                <p className="font-semibold">{roadmap.nextFocus}</p>
                {roadmap.nextFocusWhy && <p className="text-[14px] text-ink-soft">{roadmap.nextFocusWhy}</p>}
                {roadmap.beforeYouGo.length > 0 && <Checklist title="Before you go" items={roadmap.beforeYouGo} />}
              </div>
            </div>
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
          </div>

          <div className="card flex flex-wrap items-center gap-4 border-pine/30 bg-pine-light/40 p-4 print:hidden">
            <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-card bg-[#ffc857] text-[20px]">★</span>
            <div className="min-w-0 flex-1">
              <h3 className="font-bold">Resident copy</h3>
              <p className="text-[13.5px] text-ink-soft">A picture of the route in plain words, with a step and a tick box for each week. Go through it together, give them a copy and keep one on file. Risk controls and staff notes are left out.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-secondary" onClick={() => pdf("preview", true)}>Preview</button>
              <button type="button" className="btn-primary" onClick={() => pdf("download", true)}>Download resident copy</button>
            </div>
          </div>

          {/* The route as pictures: a winding road of dated stops, a timeline, and each risk's target. Pick a stop to open its guide. */}
          <section aria-label="Route map" className="card p-4 print:hidden">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold">The route map</h3>
              <span className="text-[13px] text-ink-faint">{done.size} of {sessions.length} done · {route.frequency === "fortnightly" ? "fortnightly" : "weekly"} from {stops[0] ? stopDate(stops[0].date) : "—"} · pick a stop to open it</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-3 text-[12px] text-ink-soft">
              {[["T", "#6e59a5", "Risk target due"], ["!", "#c98a00", "Check with your manager"], ["R", "#1666aa", "Review"]].map(([k, c, t]) => <span key={k} className="inline-flex items-center gap-1"><span aria-hidden className="grid h-4 w-4 place-items-center rounded-full text-[10px] font-bold text-white" style={{ background: c }}>{k}</span>{t}</span>)}
            </div>
            <RouteMap stops={stops} current={at} done={done} onPick={(i) => { setCurrent(i); setTimeout(() => document.getElementById(`week-${i}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); }} />
          </section>
          {roadmap.risks.length > 0 && (
            <section aria-label="Risk targets" className="card p-4">
              <h3 className="font-bold">Risk targets: where they are now and where the route takes them</h3>
              <p className="mb-3 text-[13px] text-ink-soft">Highest-scored risks first. Numbers on each track are the weeks that work on it; 🏁 is the target date.</p>
              <RiskTracks risks={roadmap.risks} stops={stops} />
            </section>
          )}
          <section aria-label="Timeline" className="card p-4">
            <h3 className="mb-2 font-bold">Timeline</h3>
            <RouteTimeline stops={stops} />
          </section>

          {sessions[at] && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 print:hidden">
                <button type="button" className="btn-secondary" disabled={at === 0} onClick={() => setCurrent(at - 1)}>← Week {at}</button>
                <button type="button" className={done.has(at) ? "btn-secondary" : "btn-primary"} onClick={() => toggleDone(at)}>{done.has(at) ? "Done ✓ (undo)" : "Mark this session done"}</button>
                <button type="button" className="btn-secondary" disabled={at === sessions.length - 1} onClick={() => setCurrent(at + 1)}>Week {at + 2} →</button>
                <span className="ml-auto flex gap-1 text-[13px]">
                  <button type="button" className="rounded px-2 py-1 text-ink-faint hover:text-ink disabled:opacity-40" disabled={at === 0} onClick={() => move(at, -1)}>Move earlier</button>
                  <button type="button" className="rounded px-2 py-1 text-ink-faint hover:text-ink disabled:opacity-40" disabled={at === sessions.length - 1} onClick={() => move(at, 1)}>Move later</button>
                  <button type="button" className="rounded px-2 py-1 text-ink-faint hover:text-clay disabled:opacity-40" disabled={sessions.length < 2} onClick={() => remove(at)}>Remove week</button>
                </span>
              </div>
              <SessionCard key={`${at}-${sessions[at].title}`} index={at} date={stops[at] ? stopDate(stops[at].date) : ""} session={sessions[at]} onChange={(x) => setSession(at, x)} worker={worker} resident={who.name} />
            </div>
          )}
          <p className="text-[12.5px] text-ink-faint">These are suggestions to agree with the resident. Check every risk control against the original risk assessment. Nothing here is saved on RoomsNow: download the PDF to keep it.</p>
        </section>
      )}
    </div>
  );
}

/** A drop slot for one document: drag a file on, click to choose, or paste the text. */
function DocSlot({ id, label, busy, onLoaded }: { id: string; label: string; busy: boolean; onLoaded: (v: boolean) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [paste, setPaste] = useState(false);
  const [names, setNames] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [over, setOver] = useState(false);
  const take = (list: FileList | null) => {
    if (!list || !input.current) return;
    input.current.files = list;
    const n = Array.from(list).map((f) => f.name);
    setNames(n);
    onLoaded(n.length > 0);
  };
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="rm-label text-[13px] font-semibold">{label}</span>
        <button type="button" className="text-[12.5px] font-semibold text-[#ffc857] hover:underline" onClick={() => { setPaste((p) => !p); setNames([]); setText(""); onLoaded(false); }}>{paste ? "Upload instead" : "Paste text instead"}</button>
      </div>
      {paste ? (
        <textarea id={`rm-${id}`} name={`${id}Text`} rows={5} maxLength={60_000} value={text} onChange={(e) => { setText(e.target.value); onLoaded(e.target.value.trim().length > 20); }} className="field" placeholder={`Paste the ${label.toLowerCase()} here`} />
      ) : (
        <div
          role="button"
          tabIndex={0}
          aria-label={`Add the ${label.toLowerCase()}`}
          aria-disabled={busy}
          onClick={() => !busy && input.current?.click()}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && !busy && input.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); if (!busy) take(e.dataTransfer.files); }}
          className={clsx("fa-hopper rm-slot", over && "is-over", busy && "is-feeding", names.length > 0 && "is-loaded")}
        >
          <div className="fa-hopper__papers" aria-hidden>
            {names.slice(-4).map((n, i) => <span key={n} className="fa-paper" style={{ ["--i" as string]: i + 2, ["--r" as string]: `${((i * 37) % 21) - 10}deg` }}>{n.split(".").pop()?.slice(0, 4)}</span>)}
          </div>
          <span className="fa-hopper__label">{names.length ? `✓ ${names.length === 1 ? names[0] : `${names.length} files`}` : over ? "Let go to drop" : "Drop it here"}</span>
          <span className="fa-hopper__hint">PDF, Word or a scan · read, then deleted</span>
          <input ref={input} id={`rm-${id}`} name={`${id}File`} type="file" multiple accept={ACCEPT} className="sr-only" onChange={(e) => take(e.target.files)} />
        </div>
      )}
    </div>
  );
}

function Toggle({ name, label, options, value, disabled }: { name: string; label: string; options: [string, string][]; value?: string; disabled: boolean }) {
  const [v, setV] = useState(value ?? options[0][0]);
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-1">
      <span className="rm-label text-[11.5px] font-bold uppercase tracking-wide">{label}</span>
      <div className="rm-toggle">
        {options.map(([o, l]) => (
          <label key={o} className={clsx(v === o && "is-on")}>
            <input type="radio" name={name} value={o} checked={v === o} disabled={disabled} onChange={() => setV(o)} className="sr-only" />
            {l}
          </label>
        ))}
      </div>
    </div>
  );
}

/** A winding road sign in place of the audit machine's gears. */
const RoadIcon = ({ className }: { className: string }) => (
  <svg className={className} viewBox="0 0 100 100" aria-hidden><path d={GEAR} /><path d="M44 30 C30 44 70 56 56 70" fill="none" stroke="#18222e" strokeWidth="7" strokeLinecap="round" /></svg>
);
// 10-tooth gear outline, as on the audit machine.
const GEAR = Array.from({ length: 10 }, (_, i) => {
  const a = (i / 10) * Math.PI * 2;
  const p = (r: number, d: number) => `${(50 + r * Math.cos(a + d)).toFixed(1)} ${(50 + r * Math.sin(a + d)).toFixed(1)}`;
  return `${i ? "L" : "M"}${p(36, -0.2)} L${p(46, -0.12)} L${p(46, 0.12)} L${p(36, 0.2)} L${p(36, 0.43)}`;
}).join(" ") + " Z";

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

function SessionCard({ index, date, session: s, onChange, worker, resident }: { index: number; date: string; session: Session; onChange: (s: Session) => void; worker: string; resident: string }) {
  const [editing, setEditing] = useState(false);
  const [recording, setRecording] = useState(false);
  return (
    <article id={`week-${index}`} className="card scroll-mt-20 p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[12px] font-bold uppercase tracking-wide text-ink-faint">Week {s.week}{date && ` · ${date}`}{s.minutes && ` · ${s.minutes}`}</p>
          <h3 className="text-[18px] font-bold">{s.title}</h3>
          {s.risk && <span className="mt-1 inline-block rounded-pill bg-clay-light px-2.5 py-0.5 text-[12px] font-bold text-clay">Works on: {s.risk}</span>}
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
