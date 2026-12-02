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
| Emails to workers | Worker's first name, resident initials, number of actions and a sign-in link. No names or details | Resend (email provider) | Kept by Resend under its own retention. |

## Not used yet

- **AI (Anthropic API):** not used. If it's added later, check where the processing happens, the retention terms and the redaction before switching it on.
- **OCR:** not used. Scans and photos are listed as "Not checked".
- **Google Drive / OneDrive:** not connected yet.

## Known gaps to review

- Results aren't encrypted inside the app. They rely on Render's managed Postgres and its at-rest protection.
- There's no virus scanner yet. Programs, macro files and archives are refused by type and by file signature, and uploaded content is never shown as HTML.
- Before any external provider uses this, a qualified data protection adviser should review the DPIA, the data processing agreement and the privacy notice.
