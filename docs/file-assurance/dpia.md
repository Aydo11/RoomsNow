# File Assurance: DPIA draft

This is a starting draft for RoomsNow and for each provider that uses File Assurance. It isn't legal advice. Have a qualified data protection adviser review and sign it off. Data flows: `data-flows.md`.

## 1. The processing
- **What:** checking supported-housing support records (support logs, STAR/risk assessments, session notes, licences, needs assessments, exit forms) for gaps and problems before they go to a council for Housing Benefit evidence.
- **Roles:** the provider is the **controller**; RoomsNow is a **processor** acting on the provider's instructions. Sub-processors:
  - Render (hosting and Postgres, Frankfurt)
  - Resend (emails)
  - Anthropic, only if AI reading is switched on
  - Google or Microsoft, only when the provider connects its own storage
- **Data subjects:** residents (often vulnerable adults) and support workers.
- **Data:** names, dates, support notes. The notes may contain **special category data**: health, mental health, substance use, offending history, sexual orientation or religion mentioned in passing.

## 2. Lawful basis (for the provider to confirm)
- **Article 6:**
  - 6(1)(c) legal obligation (Housing Benefit evidence, supported exempt accommodation rules), and/or
  - 6(1)(f) legitimate interests (making sure records are accurate and complete).
- **Article 9:** 9(2)(h) health or social care, with DPA 2018 Sch. 1 Part 1 para 2 (and 6 where it applies). The provider needs an appropriate policy document.

## 3. Necessity and proportionality
- **Data minimisation:**
  - Files are read in memory and never stored.
  - Only initials, a hashed reference, dates, findings and short redacted snippets are kept.
- **Retention:** 7 years by default (Housing Benefit evidence), set by the provider. Older results are deleted automatically, and "Delete all" is available at any time.
- **Access:**
  - Provider staff only, with each organisation isolated (covered by automated tests).
  - Two-step login is optional (turned off at the owner's request on 3 Dec 2026; recommended for owners and managers). Workers see only their own actions.
  - Site admins have a separate RoomsNow workspace and can't see providers' runs.
- **Transparency:** the provider's privacy notice to residents and staff should mention record auditing and any AI reading.

## 4. Risks and mitigations

| Risk | Likelihood / impact | Mitigation | Residual |
|---|---|---|---|
| Breach of stored results | Low / High | Minimal stored data, TLS, managed Postgres at-rest encryption, company-scoped queries, 2FA | Low |
| Another provider sees the data | Low / High | One store bound to the company, isolation tests, a 404 for anyone else | Low |
| AI provider misuses notes | Low / Medium | Off by default; redacted before sending; API data isn't used for training; only findings kept | Low (check Anthropic's retention terms) |
| Wrong finding leads to unfair action against a worker | Medium / Medium | Every finding is "for manager review"; AI findings are labelled and never critical; workers can add an explanation | Low |
| Malicious upload | Low / Medium | Type, signature and active-content blocking; optional ClamAV; files never opened or executed | Low |
| Records tampered with to hide gaps | Medium / High | Findings flag backdating and edits after the request date; hash-chained, append-only audit trail | Low |
| Cloud token theft | Low / Medium | Narrowest scopes (Drive: only its own files; OneDrive: only its app folder); tokens encrypted; Disconnect deletes them | Low |

## 5. Before go-live (tick when done)
- [ ] Data processing agreement between RoomsNow and each provider
- [ ] Sub-processor list published (Render, Resend, Anthropic, Google, Microsoft)
- [ ] Anthropic's retention terms recorded here (and zero-retention requested if available)
- [ ] Provider privacy notices updated
- [ ] DPO or adviser sign-off: name ______  date ______
