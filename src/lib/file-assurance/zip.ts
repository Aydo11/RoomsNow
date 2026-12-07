import { crc32, deflateRawSync, inflateRawSync } from "zlib";

/**
 * Reads the entries of a .docx / .xlsx / .odt file (all are zip files) in
 * memory, without a dependency. Only "stored" and "deflate" entries, which is
 * all Office and LibreOffice write.
 */
export function readZip(buf: Buffer): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  // End of central directory: signature 0x06054b50, within the last 64KB.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("Not a valid zip file.");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  let total = 0;
  for (let n = 0; n < count; n += 1) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("Corrupt zip directory.");
    const method = buf.readUInt16LE(p + 10);
    const compressed = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;
    if (buf.readUInt32LE(local) !== 0x04034b50) continue;
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + compressed);
    const data = method === 0 ? raw : method === 8 ? inflateRawSync(raw) : null;
    if (!data) continue;
    total += data.length;
    // Guards against zip bombs: real documents are far smaller than this.
    if (total > 150 * 1024 * 1024) throw new Error("File expands to more than 150MB.");
    out.set(name, data);
  }
  return out;
}

/**
 * Unpacks any .zip uploads into their files, so a whole folder can go into the
 * machine at once. Folder names stay in the file name ("Jane Doe - support log.pdf")
 * so residents are still recognised. Each file is then scanned like any upload.
 */
export function unzipUploads<T extends { name: string; data: Buffer; lastModified?: number }>(files: T[], maxFiles = 500): T[] {
  const out: T[] = [];
  for (const f of files) {
    if (!/\.zip$/i.test(f.name)) { out.push(f); continue; }
    if (f.data.length >= 8 && (f.data.readUInt16LE(6) & 1)) throw new Error(`${f.name} is password-protected. Unzip it first.`);
    let entries: Map<string, Buffer>;
    try { entries = readZip(f.data); } catch (e) { throw new Error(`${f.name} couldn't be opened (${e instanceof Error ? e.message : "bad zip"}).`); }
    for (const [path, data] of entries) {
      const parts = path.split("/").filter(Boolean);
      // Skip folders, Mac/Windows clutter and zips inside zips.
      if (!data.length || path.endsWith("/") || parts.some((p) => p.startsWith(".") || p === "__MACOSX") || /^(thumbs\.db|desktop\.ini)$/i.test(parts.at(-1) ?? "") || /\.zip$/i.test(path)) continue;
      out.push({ ...f, name: parts.join(" - ").slice(-200), data });
    }
    if (out.length > maxFiles) throw new Error(`Up to ${maxFiles} files at a time, including what's inside zips.`);
    if (out.reduce((n, x) => n + x.data.length, 0) > 300 * 1024 * 1024) throw new Error("The zips unpack to more than 300MB. Send fewer at a time.");
  }
  return out;
}

/** Writes entries back into a zip (deflate), e.g. a .docx after its XML is changed. */
export function writeZip(entries: Map<string, Buffer>): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [path, raw] of entries) {
    const name = Buffer.from(path, "utf8");
    const data = deflateRawSync(raw);
    const crc = crc32(raw);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6); head.writeUInt16LE(8, 8);
    head.writeUInt32LE(crc, 14); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(raw.length, 22); head.writeUInt16LE(name.length, 26);
    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt16LE(20, 4); dir.writeUInt16LE(20, 6); dir.writeUInt16LE(0x0800, 8); dir.writeUInt16LE(8, 10);
    dir.writeUInt32LE(crc, 16); dir.writeUInt32LE(data.length, 20); dir.writeUInt32LE(raw.length, 24); dir.writeUInt16LE(name.length, 28); dir.writeUInt32LE(offset, 42);
    locals.push(head, name, data);
    central.push(dir, name);
    offset += 30 + name.length + data.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.size, 8); end.writeUInt16LE(entries.size, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}
