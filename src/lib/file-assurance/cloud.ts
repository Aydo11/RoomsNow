import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";
import type { FaStore } from "./store";

/**
 * The provider's own cloud storage.
 *
 * Google Drive (scope drive.file): RoomsNow can only see files it creates,
 * so it saves reports into a "RoomsNow File Assurance" folder and nothing
 * else in the Drive is visible to us. Uses GOOGLE_CLIENT_ID/SECRET.
 *
 * OneDrive (scope Files.ReadWrite.AppFolder): RoomsNow only sees its own app
 * folder (Apps/RoomsNow). Reports go to Reports/, and files dropped into
 * Inbox/ are checked by the weekly run. Needs MS_CLIENT_ID/MS_CLIENT_SECRET.
 *
 * Both redirect to /api/file-assurance/cloud/callback. Refresh tokens are
 * encrypted with a key derived from AUTH_SECRET.
 */

export type CloudProvider = "GOOGLE" | "MICROSOFT";
export const CLOUD_LABEL: Record<CloudProvider, string> = { GOOGLE: "Google Drive", MICROSOFT: "OneDrive" };

const appUrl = () => (process.env.APP_URL ?? "").replace(/\/$/, "");
export const callbackUrl = () => `${appUrl()}/api/file-assurance/cloud/callback`;
export const cloudConfigured = (p: CloudProvider) =>
  p === "GOOGLE" ? Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) : Boolean(process.env.MS_CLIENT_ID && process.env.MS_CLIENT_SECRET);

const key = () => createHash("sha256").update(`${process.env.AUTH_SECRET ?? ""}:fa-cloud-tokens`).digest();
export function sealToken(token: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(token, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64url")).join(".");
}
export function openToken(sealed: string) {
  const [iv, tag, body] = sealed.split(".").map((p) => Buffer.from(p, "base64url"));
  const d = createDecipheriv("aes-256-gcm", key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(body), d.final()]).toString("utf8");
}

const MS = "https://login.microsoftonline.com/common/oauth2/v2.0";
const MS_SCOPE = "offline_access openid email Files.ReadWrite.AppFolder User.Read";
const GOOGLE_SCOPE = "openid email https://www.googleapis.com/auth/drive.file";

export function authorizeUrl(p: CloudProvider, state: string, challenge: string) {
  const common = { redirect_uri: callbackUrl(), response_type: "code", state, code_challenge: challenge, code_challenge_method: "S256" };
  if (p === "GOOGLE") {
    const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    u.search = new URLSearchParams({ ...common, client_id: process.env.GOOGLE_CLIENT_ID!, scope: GOOGLE_SCOPE, access_type: "offline", prompt: "consent", include_granted_scopes: "true" }).toString();
    return u.toString();
  }
  const u = new URL(`${MS}/authorize`);
  u.search = new URLSearchParams({ ...common, client_id: process.env.MS_CLIENT_ID!, scope: MS_SCOPE, prompt: "select_account" }).toString();
  return u.toString();
}

type Tokens = { access_token: string; refresh_token?: string; id_token?: string };
async function tokenRequest(p: CloudProvider, body: Record<string, string>): Promise<Tokens> {
  const [url, id, secret] = p === "GOOGLE" ? ["https://oauth2.googleapis.com/token", process.env.GOOGLE_CLIENT_ID!, process.env.GOOGLE_CLIENT_SECRET!] : [`${MS}/token`, process.env.MS_CLIENT_ID!, process.env.MS_CLIENT_SECRET!];
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: id, client_secret: secret, ...(p === "MICROSOFT" ? { scope: MS_SCOPE } : {}), ...body }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`${CLOUD_LABEL[p]} sign-in failed (${res.status})`);
  return res.json() as Promise<Tokens>;
}

/** Email claim from an id_token that came straight from the provider's token endpoint over TLS. */
const idEmail = (idToken?: string) => {
  try {
    const claims = JSON.parse(Buffer.from((idToken ?? "").split(".")[1] ?? "", "base64url").toString("utf8")) as { email?: string; preferred_username?: string };
    return String(claims.email ?? claims.preferred_username ?? "");
  } catch {
    return "";
  }
};

/** Finishes the OAuth flow: stores the connection and sets up the folders. */
export async function connectCloud(store: FaStore, p: CloudProvider, code: string, verifier: string, userId: string) {
  const t = await tokenRequest(p, { grant_type: "authorization_code", code, redirect_uri: callbackUrl(), code_verifier: verifier });
  if (!t.refresh_token) throw new Error(`${CLOUD_LABEL[p]} didn't give offline access. Remove RoomsNow from your account's connected apps and try again.`);
  const folderId = p === "GOOGLE" ? await googleFolder(t.access_token) : await oneDriveFolders(t.access_token);
  await store.saveConnection(p, { accountEmail: idEmail(t.id_token).slice(0, 200) || "connected account", refreshToken: sealToken(t.refresh_token), folderId, connectedById: userId });
}

async function accessToken(store: FaStore, p: CloudProvider) {
  const c = await store.connection(p);
  if (!c) throw new Error(`${CLOUD_LABEL[p]} isn't connected.`);
  const t = await tokenRequest(p, { grant_type: "refresh_token", refresh_token: openToken(c.refreshToken) });
  // Microsoft rotates refresh tokens; keep the newest.
  if (t.refresh_token) await store.updateConnection(p, { refreshToken: sealToken(t.refresh_token) });
  return { token: t.access_token, folderId: c.folderId };
}

async function ok(res: Response, what: string) {
  if (!res.ok) throw new Error(`${what} failed (${res.status})`);
  return res;
}

async function googleFolder(token: string) {
  const res = await ok(
    await fetch("https://www.googleapis.com/drive/v3/files?fields=id", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "RoomsNow File Assurance", mimeType: "application/vnd.google-apps.folder" }),
    }),
    "Creating the Drive folder",
  );
  return ((await res.json()) as { id: string }).id;
}

const GRAPH = "https://graph.microsoft.com/v1.0/me/drive/special/approot";
async function oneDriveFolders(token: string) {
  for (const name of ["Inbox", "Reports"]) {
    const res = await fetch(`${GRAPH}/children`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ name, folder: {}, "@microsoft.graph.conflictBehavior": "fail" }),
    });
    if (!res.ok && res.status !== 409) throw new Error(`Creating the OneDrive ${name} folder failed (${res.status})`);
  }
  return null;
}

const safeName = (n: string) => n.replace(/[^\w .()-]/g, "").slice(0, 150) || "report.pdf";

/** Saves PDFs to the connected storage, in a dated subfolder name prefix. Returns how many were saved. */
export async function saveToCloud(store: FaStore, p: CloudProvider, files: { name: string; pdf: Buffer }[]) {
  const { token, folderId } = await accessToken(store, p);
  for (const f of files) {
    const name = safeName(f.name);
    if (p === "GOOGLE") {
      const boundary = `rn${randomBytes(8).toString("hex")}`;
      const body = Buffer.concat([
        Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: folderId ? [folderId] : undefined })}\r\n--${boundary}\r\nContent-Type: application/pdf\r\n\r\n`),
        f.pdf,
        Buffer.from(`\r\n--${boundary}--`),
      ]);
      await ok(await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": `multipart/related; boundary=${boundary}` }, body: new Uint8Array(body) }), "Saving to Google Drive");
    } else {
      await ok(await fetch(`${GRAPH}:/Reports/${encodeURIComponent(name)}:/content?@microsoft.graph.conflictBehavior=rename`, { method: "PUT", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/pdf" }, body: new Uint8Array(f.pdf) }), "Saving to OneDrive");
    }
  }
  return files.length;
}

/** Files in the OneDrive Inbox folder (up to 200MB in total), downloaded into memory. */
export async function oneDriveInbox(store: FaStore, maxBytes: number) {
  const { token } = await accessToken(store, "MICROSOFT");
  const res = await ok(await fetch(`${GRAPH}:/Inbox:/children?$top=500&select=name,size,file,lastModifiedDateTime,@microsoft.graph.downloadUrl`, { headers: { Authorization: `Bearer ${token}` } }), "Reading the OneDrive inbox");
  const items = ((await res.json()) as { value: { name: string; size: number; file?: object; lastModifiedDateTime?: string; "@microsoft.graph.downloadUrl"?: string }[] }).value.filter((i) => i.file && i["@microsoft.graph.downloadUrl"]);
  const files: { name: string; data: Buffer; lastModified?: number }[] = [];
  let total = 0;
  for (const i of items) {
    if (total + i.size > maxBytes) break;
    total += i.size;
    const dl = await ok(await fetch(i["@microsoft.graph.downloadUrl"]!), "Downloading from OneDrive");
    files.push({ name: i.name.slice(0, 200), data: Buffer.from(await dl.arrayBuffer()), lastModified: i.lastModifiedDateTime ? Date.parse(i.lastModifiedDateTime) : undefined });
  }
  return { files, skipped: items.length - files.length };
}
