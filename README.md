# Qualis DMS

Local pharmaceutical document-control demonstration, adapted from [git4docs](https://github.com/Denchworth/git4docs/tree/5f206d154be9b2720d7e8ab5962626d600c09bf8), revision 5f206d1. The application uses the upstream Git engine, SQLite schema, users, change requests, approval actions, audit log and workflow configuration loader. The pharmaceutical workflow, Word storage, session controls and React interface are customizations. Only the pharmaceutical server and client entry points are used. The original git4docs routes are not mounted.

**Use fictional data only.** The default loopback demo shares its sample credentials with the browser and signs in as a sample author on first visit. Do not publish this mode, tunnel the port, or use it to handle real records. The example approval history and timestamps are simulated. No demonstration signature represents a real person.

## Launch

Use Node.js 24 with npm. For a clean install in PowerShell, run the following from the project root.

```powershell
$env:PUPPETEER_SKIP_DOWNLOAD = "true"
npm.cmd ci
npm.cmd ci --prefix client
npm.cmd run demo
```

Open [Qualis](http://127.0.0.1:3001). The first launch creates 48 sample documents and multiple versions. Use `npm.cmd start` on subsequent launches. Use `npm.cmd run build` after modifying source. The editor is lazy loaded and accounts for the large Vite bundle warning. The app runs one process per data directory. PORT selects a different loopback port. QUALIS_HOME selects a different data folder. The default demo directory is `data/demo`. Stop the server before copying the complete folder, including the hidden Git repository and SQLite sidecar files. To start a fresh demo without losing existing work, point QUALIS_HOME to a new empty folder.

## Demonstration

1. Open SOP-1048, **Equipment Cleaning and Sanitization**. Choose **Compare** for the change between versions 2 and 3. The prior release stays effective until a replacement is approved.
2. Return to Documents. Open WI-1046, **Environmental Monitoring Procedure**, as Sarah Mitchell. Choose **Edit DOCX**, change the procedure, enter a reason and choose **Save version**. Alternatively create a new Word draft or upload a trusted DOCX.
3. Choose **Submit for review**. Assign James Wilson and Emily Chen. Optionally add Olivia Carter. Select David Park for final approval. The document locks on submission.
4. Select your profile, then **Switch account**. Pick one assigned reviewer and sign in. Find the document under **My tasks**. Review the DOCX and sign with a reason, the displayed sample email and password. Repeat as each other reviewer in any order. A reviewer can request changes. Returning a version closes that review. Save a new revision and resubmit to start a fresh review.
5. Sign in as David Park. The document becomes eligible for **Final approval** only after every reviewer signs. Signing makes it effective immediately. Use **Print record** for a text copy with signature details. Archive through the final approver, or create a new revision as the owning author.
6. Inspect the document audit tab or the global **Audit trail**, search for the document ID and export the JSON. The UI sorts by event time. Audit chain verification uses insertion order. IDs of sample entries reflect the order fixtures were loaded.
7. Explore **Users & roles** as Daniel Reed. Administrators can suspend and restore accounts without outstanding dependencies. Account roles are fixed for this demo. Anna Brooks is an auditor. All roles can inspect the library. Authors can write only their own records.

The dashboard counts the latest working status per document. In review includes pending final approval. Drafts includes changes requested. The sparklines show smoothed activity over 14 days, respectively creation, release, submission and saved versions. My tasks and notifications are calculated in the application. Switch tabs or reload to refresh after another session acts.

## Word architecture

The original DOCX bytes are stored in Git for each revision. SHA-256 binds signatures to a specific file and Git revision. **Download DOCX** returns that exact file. Use Microsoft Word desktop to edit a downloaded draft and **Upload revision** with a reason, or use the embedded SuperDoc 1.x editor. New documents use the docx library. SuperDoc is a third-party DOCX editor. There is no Microsoft 365 tenant connection in this demo. Do not assume round-trip fidelity for advanced features. The comparison and printable preview use Mammoth body text and omit visual layout, graphics and some Word content. The downloadable DOCX itself does not include DMS signatures. Preserve the original together with the signed record and history. Only use trusted, unencrypted DOCX files up to 5 MB. External links, macros and embedded objects may be rejected.

For a Microsoft 365 deployment, evaluate a restricted SharePoint draft library with Entra ID and native Word. Use [Graph checkout](https://learn.microsoft.com/en-us/graph/api/driveitem-checkout?view=graph-rest-1.0) for exclusive edits where required. Pin a [specific checked-in version](https://learn.microsoft.com/en-us/graph/api/driveitem-list-versions?view=graph-rest-1.0), hash and archive its original bytes in the DMS, and collect signatures only on the frozen record. A changed file requires a fresh workflow. Test conflict resolution, external sharing, access revocation, retention and recovery against the organization's policies.

## Access and operating limits

Password hashes use bcrypt. Opaque HttpOnly SameSite cookies expire on the server after 30 minutes of inactivity. Five failed attempts against a known account lock it for 15 minutes and revoke sessions. Signing requires the current signer's email and password. The server enforces role, ownership, assignment, step and revision checks. The separate manual-login configuration removes the browser credential list and auto-login. It still contains synthetic history. For a fresh manual-login instance set QUALIS_DEMO to 0, PORT to a free port and QUALIS_PASSWORDS to a private JSON object mapping each of these emails to a different passphrase of at least 14 characters and at most 72 UTF-8 bytes. Supply this environment variable only at first initialization. The default manual data folder is `data/manual`.

| Account | Role |
| --- | --- |
| sarah@nova.test | Author |
| michael@nova.test | Author |
| priya@nova.test | Author |
| james@nova.test | Reviewer |
| emily@nova.test | Reviewer |
| olivia@nova.test | Reviewer |
| david@nova.test | Approver |
| anna@nova.test | Auditor |
| daniel@nova.test | Administrator |

## Part 11 readiness

This is a demonstration of technical controls under [21 CFR Part 11](https://www.govinfo.gov/content/pkg/CFR-2025-title21-vol1/xhtml/CFR-2025-title21-vol1-part11.html). There is no claim of regulatory validation or compliance. Consult [FDA guidance on scope and application](https://www.fda.gov/regulatory-information/search-fda-guidance-documents/part-11-electronic-records-electronic-signatures-scope-and-application) and determine applicable predicate rules.

| Area | Demonstrated | Work before regulated use |
| --- | --- | --- |
| Closed systems, §11.10 | Role checks, locked review, stored versions, UTC events, export, SQLite append-only triggers, linked event digests | Validate intended use and audit completeness, qualify infrastructure and clocks, test restore and retention, continuously monitor integrity, protect backups and move audit evidence to separately administered immutable storage |
| Signatures, §§11.50 and 11.70 | Signer name, account, role, meaning, time and reason displayed with the version and its file digest | Validate durable, complete human-readable signed copies for all supported Word features and prove signature linkage across all exports |
| Identity and credentials, §§11.100, 11.200 and 11.300 | Separate accounts, re-entry of identity and password, lockout and revocation | Verify identities, enforce unique credentials, lifecycle and access reviews, training, SOPs, incident response, required certifications and password controls |

The audit log records persisted operations and security events. Unsaved keystrokes, local edits outside the DMS, and every click on a UI filter are outside its scope. A privileged operator with write access to both Git and SQLite can replace local evidence. File commits and database metadata are separate transactions. Production needs reconciliation and fault recovery. The local server uses HTTP on loopback only. Complete TLS, security hardening, file scanning, independent testing and documented validation with QA before deployment.

## Verification and licensing

Run `npm.cmd test` for the upstream tests and `npm.cmd run test:workflow` for an isolated HTTP exercise of parallel review, invalid transitions, version integrity, returned drafts, release, archive, audit checks and lockout.

After building, run `node tests/manual-login.mjs` to verify the isolated manual-login mode. For the full browser walkthrough set PUPPETEER_EXECUTABLE_PATH to a local Chrome executable and run `node tests/browser.mjs`. These test programs use temporary data directories and separate loopback ports.

The modified git4docs application and the embedded SuperDoc 1.x editor use AGPL-3.0. Review [LICENSE](LICENSE) and the terms of third-party dependencies before distribution or network use. The full build creates `client/dist/qualis-source.zip` with application source, package locks, templates and tests. The in-app Demo guide links to this archive. It excludes all application data, local secrets and installed dependencies.

## Vercel demonstration

The hosted demo is a separate deployment with its own synthetic seed, demo users and shared private Vercel Blob store. Its access code grants entry to **all** sample roles for eight hours. Anyone with that code can view or change demonstration data. Only share with trusted presenters. Keep confidential and regulated files out of both environments. Use a private browsing window and close it after a session. Rotating the QUALIS_ACCESS_CODE production secret and redeploying invalidates old access cookies.

To update the existing hosted project, use the following in PowerShell from the installed workspace. Deploy only the prepared directory. Never deploy the project root or the data folder.

```powershell
$env:VITE_QUALIS_HOSTED = "1"
npm.cmd run build:server
npm.cmd run build --prefix client -- --outDir ../data/cloud-public
node bundle.mjs
node hosting/prepare.mjs
Set-Location data/qualis-pharma-dms
npm.cmd install --package-lock-only --ignore-scripts
npx.cmd vercel deploy --prod --yes
```

When preparing a fresh deployment, link the staged directory to a dedicated project, connect a new private Blob store to its production environment and add a randomly generated QUALIS_ACCESS_CODE secret with at least 20 characters before deploying. Do not reuse this demo's store for unrelated projects. The data directory, Vercel link, access code file and environment files are deliberately excluded from the source archive.

This low-volume hosted demo uses a Vercel Node function with a disposable local working copy. The function retrieves compressed SQLite state from private Blob storage, saves a new private Git archive for file revisions and uses a conditional metadata write to publish it. Conflicts trigger a fresh read and recheck. A large or high-traffic deployment would require a managed transactional database, dedicated versioned object storage, separate immutable audit evidence, backup/restore procedures, quota management and individual identity controls. The hosted DOCX limit is 3 MB and each Git archive must fit within 32 MB. Repeated saves retain older archives and consume storage.

