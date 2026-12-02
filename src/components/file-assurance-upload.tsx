"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { clsx } from "@/lib/clsx";

const MAX_FILE = 25 * 1024 * 1024;
const MAX_BATCH = 200 * 1024 * 1024;
const ACCEPT = ".csv,.tsv,.xlsx,.xls,.pdf,.docx,.doc,.odt,.rtf,.txt,.jpg,.jpeg,.png,.heic";
const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)}MB`;

/** Drag-and-drop or pick files, then run the check. Files go straight to the server and aren't kept. */
export function FileAssuranceUpload() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const add = (list: FileList | null) => {
    if (!list) return;
    const next = [...files];
    for (const f of Array.from(list)) if (!next.some((x) => x.name === f.name && x.size === f.size)) next.push(f);
    setFiles(next);
    setError(null);
  };
  const total = files.reduce((n, f) => n + f.size, 0);
  const tooBig = files.filter((f) => f.size > MAX_FILE);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!files.length) return setError("Add at least one file.");
    if (total > MAX_BATCH) return setError(`That's ${mb(total)}. Keep each batch under 200MB.`);
    setBusy(true);
    setError(null);
    const body = new FormData(e.currentTarget);
    body.delete("picker");
    for (const f of files.filter((x) => x.size <= MAX_FILE)) body.append("files", f, f.name);
    body.set("modified", JSON.stringify(Object.fromEntries(files.map((f) => [f.name, f.lastModified]))));
    try {
      const res = await fetch("/api/file-assurance/upload", { method: "POST", body });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.id) throw new Error(json.error ?? "The check didn't run. Please try again.");
      router.push(`/provider/file-assurance/runs/${json.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The check didn't run. Please try again.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card space-y-4 p-5">
      <div>
        <h2 className="text-[18px] font-semibold">Run a file check</h2>
        <p className="mt-1 text-[14px] text-ink-soft">Add RMS exports (support logs and STAR), other CSV or Excel exports, PDFs, Word documents and text files, for one resident or many. Files are read once to run the checks and aren&apos;t kept.</p>
      </div>
      <div
        role="button"
        tabIndex={0}
        onClick={() => input.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}
        className={clsx("grid min-h-[140px] cursor-pointer place-items-center rounded-card border-2 border-dashed p-6 text-center transition", over ? "border-pine bg-pine-light/50" : "border-line-strong hover:border-pine/60")}
      >
        <span>
          <span className="block text-[15px] font-semibold text-ink">Drop files here, or click to choose</span>
          <span className="mt-1 block text-[13px] text-ink-soft">Up to 25MB a file and 200MB a batch. Programs, macro files and zip files are refused.</span>
        </span>
        <input ref={input} id="fa-picker" name="picker" type="file" multiple accept={ACCEPT} className="sr-only" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
      </div>
      {files.length > 0 && (
        <div className="rounded-card border border-line">
          <div className="flex items-center justify-between border-b border-line px-3 py-2 text-[13px] text-ink-soft">
            <span>{files.length} file{files.length === 1 ? "" : "s"} · {mb(total)}</span>
            <button type="button" className="font-semibold text-pine-dark underline" onClick={() => setFiles([])}>Clear</button>
          </div>
          <ul className="max-h-56 overflow-auto text-[13.5px]">
            {files.map((f) => (
              <li key={`${f.name}-${f.size}`} className="flex items-center justify-between gap-3 border-b border-line/60 px-3 py-1.5 last:border-0">
                <span className="min-w-0 truncate">{f.name}</span>
                <span className={clsx("shrink-0 tabular-nums", f.size > MAX_FILE ? "font-semibold text-clay" : "text-ink-faint")}>{f.size > MAX_FILE ? "Over 25MB" : mb(f.size)}</span>
                <button type="button" aria-label={`Remove ${f.name}`} className="shrink-0 text-ink-faint hover:text-ink" onClick={() => setFiles(files.filter((x) => x !== f))}>×</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="fa-requested-by">Who asked for the records (optional)</label>
          <input id="fa-requested-by" name="requestedBy" maxLength={80} className="field" placeholder="e.g. Birmingham City Council HB review" />
        </div>
        <div>
          <label className="label" htmlFor="fa-due">Due by (optional)</label>
          <input id="fa-due" name="dueBy" type="date" className="field" />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor="fa-request">Request date (optional)</label>
          <input id="fa-request" name="requestDate" type="date" className="field" />
          <p className="mt-1 text-[12px] text-ink-faint">When the council or managing agent asked for the records.</p>
        </div>
        <div>
          <label className="label" htmlFor="fa-claim-start">Claim period from</label>
          <input id="fa-claim-start" name="claimStart" type="date" className="field" />
        </div>
        <div>
          <label className="label" htmlFor="fa-claim-end">Claim period to</label>
          <input id="fa-claim-end" name="claimEnd" type="date" className="field" />
        </div>
      </div>
      {tooBig.length > 0 && <p className="text-[13px] text-ink-soft">{tooBig.length} file(s) over 25MB will be left out.</p>}
      {error && <p role="alert" className="rounded-[10px] bg-clay-light px-3 py-2 text-[14px] text-clay">{error}</p>}
      <button type="submit" disabled={busy} className="btn-primary disabled:opacity-60">{busy ? "Checking files…" : "Run check"}</button>
    </form>
  );
}
