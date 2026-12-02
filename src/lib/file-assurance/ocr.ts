import path from "path";
import { pdfJpegs } from "./extract";

/**
 * Reads text from photos and scanned PDFs on our own server (tesseract.js,
 * with the English model shipped in node_modules), so nothing is sent to an
 * outside service. One worker is shared and shut down after a minute idle.
 */

const MAX_PAGES_PER_RUN = 200;
type Worker = { recognize: (img: Buffer) => Promise<{ data: { text: string } }>; terminate: () => Promise<unknown> };
let worker: Promise<Worker> | null = null;
let idle: NodeJS.Timeout | null = null;

async function getWorker(): Promise<Worker> {
  if (!worker) {
    worker = (async () => {
      const { createWorker } = await import("tesseract.js");
      // shortcut: assumes the server starts from the repo root (true on Render and in tests).
      const langPath = path.join(process.cwd(), "node_modules/@tesseract.js-data/eng/4.0.0_best_int");
      return createWorker("eng", 1, { langPath, cacheMethod: "none", gzip: true }) as unknown as Promise<Worker>;
    })();
    worker.catch(() => (worker = null));
  }
  return worker;
}

function release() {
  if (idle) clearTimeout(idle);
  idle = setTimeout(() => {
    const w = worker;
    worker = null;
    void w?.then((x) => x.terminate()).catch(() => undefined);
  }, 60_000);
}

/** A page budget for one run, so a huge batch of scans can't tie up the server. */
export const ocrBudget = () => ({ pages: MAX_PAGES_PER_RUN });

/** Text from a photo or scanned PDF, or "" if none could be read. */
export async function ocrText(name: string, buf: Buffer, budget: { pages: number }): Promise<string> {
  const images = name.toLowerCase().endsWith(".pdf") ? pdfJpegs(buf) : [buf];
  if (!images.length || budget.pages <= 0) return "";
  const w = await getWorker();
  const out: string[] = [];
  try {
    for (const img of images.slice(0, budget.pages)) {
      budget.pages -= 1;
      try {
        out.push((await w.recognize(img)).data.text);
      } catch {
        // An unreadable page shouldn't stop the others.
      }
    }
  } finally {
    release();
  }
  return out.join("\n").trim();
}
