import { ImageResponse } from "next/og";
import { MARK_URI } from "@/lib/og-photo";

/**
 * Pictures for marketing emails, drawn as PNGs (email apps don't show SVG).
 * `file-audit-hero.png` is an illustration with made-up residents; `icon-*.png`
 * are small icons on a tinted circle. Nothing here reads real data.
 */
export const dynamic = "force-dynamic";

const NAVY = "#171F2E", PINE = "#1666AA", TINT = "#E8F2FC", SKY = "#549DE5";
const RATING: Record<string, string> = { MAJOR: "#B42318", HIGH: "#B54708", MEDIUM: "#1666AA", OK: "#2E9E6B" };

const ICONS: Record<string, string[]> = {
  clock: ["M12 7v5l3 2", "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18"],
  shield: ["M12 3l7 3v5c0 5-3.5 8.5-7 10c-3.5-1.5-7-5-7-10V6z", "M9 12l2 2 4-4"],
  user: ["M12 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8", "M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"],
  calendar: ["M4 6h16v15H4z", "M4 10h16", "M8 3v5", "M16 3v5", "M8 14h3", "M13 17h3"],
  list: ["M9 6h11", "M9 12h11", "M9 18h11", "M4 6l1 1 2-2", "M4 12l1 1 2-2", "M4 18l1 1 2-2"],
  lock: ["M6 11h12v10H6z", "M8 11V8a4 4 0 0 1 8 0v3"],
  file: ["M6 3h8l4 4v14H6z", "M14 3v4h4", "M9 13h6", "M9 17h6"],
  bolt: ["M13 3L5 14h6l-1 7 8-11h-6z"],
  star: ["M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"],
  chat: ["M4 5h16v11H9l-5 4z", "M8 9h8", "M8 12h5"],
  home: ["M3 11l9-7 9 7", "M5 10v10h14V10", "M10 20v-6h4v6"],
  search: ["M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13", "M15.5 15.5L20 20"],
  check: ["M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18", "M8 12.5l2.7 2.7L16 9.5"],
  mail: ["M3 6h18v13H3z", "M3 7l9 7 9-7"],
  post: ["M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19z", "M13.5 7l3.5 3.5"],
  bell: ["M6 17V11a6 6 0 0 1 12 0v6l1.5 1h-15z", "M10 21h4"],
  phone: ["M7 3h10v18H7z", "M11 18h2"],
  listen: ["M4 10v4h4l5 4V6L8 10z", "M16 9a4 4 0 0 1 0 6", "M18.5 6.5a8 8 0 0 1 0 11"],
  badge: ["M12 3a6 6 0 1 0 0 12a6 6 0 1 0 0-12", "M8.5 14L7 21l5-2.5L17 21l-1.5-7"],
  heart: ["M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"],
};

function icon(name: string) {
  const paths = ICONS[name];
  if (!paths) return null;
  return new ImageResponse(
    (
      <div style={{ width: 96, height: 96, borderRadius: 48, background: TINT, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke={PINE} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          {paths.map((d) => <path key={d} d={d} />)}
        </svg>
      </div>
    ),
    { width: 96, height: 96, headers: { "Cache-Control": "public, max-age=604800, immutable" } },
  );
}

function hero() {
  const rows = [
    ["A.B.", "MAJOR", "Six notes typed up after the council's request"],
    ["C.D.", "HIGH", "Low mood recorded, no risk review within 7 days"],
    ["E.F.", "MEDIUM", "Notes don't say which worker gave the support"],
    ["G.H.", "OK", "Weekly sessions, risk assessment in date"],
  ];
  return new ImageResponse(
    (
      <div style={{ width: 1200, height: 640, display: "flex", background: `linear-gradient(135deg, ${NAVY} 0%, #23303f 60%, ${PINE} 140%)`, padding: 56, gap: 44, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: 380, color: "#fff" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <img src={MARK_URI} width={56} height={56} alt="" />
            <div style={{ fontSize: 30, fontWeight: 700 }}>File Audit</div>
          </div>
          <div style={{ fontSize: 46, fontWeight: 700, lineHeight: 1.1, marginTop: 28 }}>Check your records before anyone else does</div>
          <div style={{ display: "flex", marginTop: 26, gap: 10 }}>
            {["Notes", "Risk", "Actions"].map((t) => <div key={t} style={{ fontSize: 20, padding: "8px 16px", borderRadius: 999, background: "rgba(255,255,255,0.12)", color: "#BFDDF7" }}>{t}</div>)}
          </div>
        </div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", background: "#fff", borderRadius: 22, padding: 34, boxShadow: "0 30px 60px rgba(0,0,0,0.35)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 16, color: "#667085", letterSpacing: 1.5 }}>
            <div>SAMPLE REPORT</div><div style={{ color: "#B42318" }}>CONFIDENTIAL</div>
          </div>
          <div style={{ fontSize: 36, fontWeight: 700, color: NAVY, marginTop: 14, lineHeight: 1.25 }}>File check: 4 residents</div>
          <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
            {(["MAJOR", "HIGH", "MEDIUM", "OK"] as const).map((k) => <div key={k} style={{ fontSize: 17, fontWeight: 700, color: "#fff", background: RATING[k], padding: "6px 14px", borderRadius: 999 }}>{`${k} 1`}</div>)}
          </div>
          <div style={{ display: "flex", flexDirection: "column", marginTop: 22, gap: 10 }}>
            {rows.map(([who, rating, text]) => (
              <div key={who} style={{ display: "flex", alignItems: "center", gap: 16, padding: "12px 16px", borderRadius: 12, background: "#F6F8FB" }}>
                <div style={{ width: 54, fontSize: 20, fontWeight: 700, color: NAVY }}>{who}</div>
                <div style={{ width: 96, fontSize: 17, fontWeight: 700, color: RATING[rating] }}>{rating}</div>
                <div style={{ flex: 1, fontSize: 19, color: "#344054" }}>{text}</div>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", marginTop: 18, fontSize: 17, color: SKY }}>Made-up residents. Real format.</div>
        </div>
      </div>
    ),
    { width: 1200, height: 640, headers: { "Cache-Control": "public, max-age=604800, immutable" } },
  );
}

export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const name = (await params).name.replace(/\.png$/, "");
  if (name === "file-audit-hero") return hero();
  const art = name.startsWith("icon-") ? icon(name.slice(5)) : null;
  return art ?? new Response("Not found", { status: 404 });
}
