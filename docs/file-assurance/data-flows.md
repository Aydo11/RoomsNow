# File Assurance: where personal data goes

File Assurance is for providers only. It's built so RoomsNow keeps results, not documents.

| Step | What data | Where | Kept? |
|---|---|---|---|
| Upload | The files the manager picks (support logs, STAR, forms, letters) | Browser → RoomsNow app on Render, Frankfurt (EU), over TLS with HSTS | No. Files are read in memory in one request and dropped when it ends. They're never written to disk, storage, logs or Sentry. |
| Parsing and checks | File text, in memory | RoomsNow app (Render, Frankfurt) | No. |
| Results | Resident initials plus a hashed reference; worker names; dates; ratings; findings with short redacted evidence (NI numbers, dates of birth, bank details and logins removed); file names with resident names swapped for initials; file size, modified date and SHA-256 fingerprint | RoomsNow Postgres on Render | Yes. Kept for the provider's retention period (7 years by default), then deleted automatically. The provider admin can delete everything at any time. |
| Actions | Resident initials, finding title and detail, worker, due date, the worker's explanation | RoomsNow Postgres | Yes. Same retention as results. |
| Audit trail | Who did what and when, file fingerprints, run IDs | RoomsNow Postgres. Append-only (a database trigger blocks edits and deletes) and hash-chained | Yes. Deleted with "Delete all". |
| Reports (PDF) | Initials, findings, actions | Built on demand and streamed to the browser | No. The download is the only copy. |
| OCR (photos, scanned PDFs) | Page images, in memory | RoomsNow app only (tesseract.js with the English model shipped in the app). Nothing is sent to a third party | No. |
| AI reading (optional, off by default) | Each resident's support notes, STAR entries and assessment/plan text, **redacted first**: names to initials; NI numbers, dates of birth, bank details and logins removed | Anthropic API (Claude). The API doesn't train on this data. Check Anthropic's retention terms and record them in the DPIA | Claude's written analysis per resident (initials only, may quote short phrases from notes) and its "AI suggests" findings are kept with the results, for the same retention period. |
| AI breakdown of a check | The stored results only (initials, ratings, findings, the per-resident analyses) | Anthropic API | The breakdown text is kept with the check. |
| Virus scan (optional) | Raw file bytes | The provider's or RoomsNow's own ClamAV service (`CLAMD_HOST`), on the private network | No. |
| Google Drive (optional) | Report PDFs | The provider's own Drive, in a "RoomsNow File Assurance" folder. Scope `drive.file`: RoomsNow can see only the files it created | In the provider's Drive, under their control. The refresh token is AES-GCM encrypted in Postgres and deleted on Disconnect or Delete all. |
| OneDrive (optional) | Report PDFs out; files from the Inbox folder in, for the weekly check | The provider's own OneDrive, Apps/RoomsNow only (scope `Files.ReadWrite.AppFolder`) | Files are read in memory, as for uploads. Reports are kept in the provider's OneDrive. The token is handled the same way as for Drive. |
| Emails to workers | Worker's first name, resident initials, number of actions and a sign-in link. No names or details | Resend (email provider) | Kept by Resend under its own retention. |

## Safety checks on every file

- Refused: programs (by file signature as well as by name), archives, and macro-enabled Office files.
- Refused: Office or ODF files with macros, embedded objects or ActiveX; PDFs with JavaScript, launch actions or attached files; RTF files with embedded objects.
- With `CLAMD_HOST` set, every file is also virus-scanned. If the scanner can't be reached, the whole upload is refused, so nothing gets through unscanned.

## Known gaps to review

- Results aren't encrypted inside the app (left out at the owner's request). They rely on Render's managed Postgres and its at-rest protection. Cloud tokens are the exception: they're encrypted.
- OCR reads only JPEG-based scans. Fax-style (CCITT/JBIG2) scans and HEIC photos are still listed as "Not checked".
- Google Drive is for saving reports only. Its narrow scope means RoomsNow can't read a Drive folder, so the weekly automatic check needs OneDrive.
- See `dpia.md`. A qualified data protection adviser should review it before any external provider uses this.
