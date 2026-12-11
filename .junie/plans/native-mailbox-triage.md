---
sessionId: session-261209-220335-1nrd
---

# Requirements

### Outcome
Deliver installable Windows, macOS and Android apps with separate desktop and Android interfaces, backed by a hosted service. Existing configured automations organize connected mailboxes even when apps are closed; provider-confirmed changes appear in the apps and other mail clients.

### Behavior
- Support existing Gmail, Outlook and IMAP connections, subject to provider capabilities and deployment verification.
- Aim to reflect external mailbox changes within approximately one minute while online; display last successful sync, pending operations and actionable errors. Provider limits, network failures and mobile background restrictions can delay updates.
- Preserve existing rules, automation settings and manual mailbox actions; never report a provider operation as successful before confirmation.
- Secure accounts and mailbox credentials; require authentication and ownership checks. Preserve existing user data through an explicitly verified migration, without treating browser-controlled visitor IDs as proof of ownership.
- Keep the existing setup page mostly intact and use the first mailbox connection to establish identity; request reconnection if it is lost. For an IMAP-first user, use email verification without a new password and allow entry of IMAP connection details.
- Pause implementation rather than require a separate app sign-in if a secure, supported mailbox-based session cannot be established.
- iOS support and app-store publication are outside the initial scope.

# Technical Design

### Existing implementation
`src/lib/mail-core.server.js` coordinates provider access and `applyAutomation`; `gmail.server.js`, `outlook.server.js` and `imap.server.js` implement mailbox operations. `syncSource` fetches only 50 inbox messages and `finishSync` imports unknown IDs rather than reconciling external changes. `src/routes/_authed/inbox.jsx` loads the view on demand. `src/routes/api/daily-sync.js` uses service-role access without an apparent authorization check; `src/lib/visitor.server.js` relies on browser-controlled visitor identity. These require remediation before exposing native clients.

### Design
- Retain the hosted TanStack Start/Base44 backend and existing React desktop UI, packaged in a native desktop shell for Windows and macOS. Create a distinct native Android interface using React Native, sharing the backend contract rather than embedding the desktop web interface. Keep existing Base44-managed files and Vite plugin configuration intact.
- Introduce a versioned, authenticated HTTP API for external native clients; keep web UI calls through server functions. Extract common authorized application services so both entry points enforce the same validation, ownership and mailbox-action rules. Use platform-supported session tokens and native secure storage; use system-browser OAuth with state/PKCE and verified redirect handling where supported.
- Replace visitor-cookie authorization with authenticated user ownership across records and service-role operations. Provide a claim/import flow only where ownership can be verified; otherwise require reconnection. Protect or retire the existing daily-sync endpoint and authenticate scheduler invocations separately.
- Add a hosted scheduler and durable per-account sync state, leases, bounded retries and backoff. Confirm the deployment supports the chosen scheduler and IMAP runtime; if not, deploy a compatible hosted worker rather than assuming Cloudflare supports persistent IMAP sockets. Run incremental provider reconciliation, pagination and periodic recovery scans; persist provider cursors and identity mappings including changed Outlook IDs and IMAP UID validity. Respect external moves/deletions and avoid reapplying automation to already handled messages.
- Reuse existing classification and rules, with bounded AI usage and user-controlled automation settings. Record operation outcomes and reconcile after partial failures; serialize per-account work and make retries idempotent. Persist provider results before reflecting completed actions in the UI.
- Native clients refresh authenticated mailbox views approximately once per minute while active and after local actions; show freshness and offline/error states. A scheduler independently handles closed-app operation.

### Contracts and files
- Add a versioned native API under `src/routes/api/` for external clients: authenticated mailbox listing, inbox/folder views, connection flows, sync status, automation settings and existing manual actions. Validate and bound all payloads; never expose tokens or service credentials.
- Extend `base44/entities/` with ownership, durable sync cursor/lease/status and operation state as needed; adapt `src/lib/server-fns.js`, `src/lib/mail-core.server.js`, provider modules, OAuth routes and existing automation/inbox screens.
- Add desktop shell configuration and an Android application directory; keep generated router/build artifacts untracked.

### Data flow
```mermaid
graph LR
Desktop --> API
Android --> API
WebUI --> ServerFunctions
API --> Services
ServerFunctions --> Services
Scheduler --> Services
Services --> Providers
Services --> Storage
```

### Risks
Provider OAuth scopes, refresh tokens, consent verification, rate limits and IMAP semantics differ; verify against actual accounts. Background cadence is a target, not a hard guarantee. Securing and migrating existing anonymous data must not accidentally grant access to another person's mailbox.

# Testing

### Validation
- Add automated tests for authentication, per-user ownership, scheduler authorization, input bounds and safe migration/reconnection.
- Exercise pagination, external move/delete, duplicate events, cursor reset, Outlook ID changes, IMAP UID validity, concurrent sync, retry and partial provider failures using provider mocks.
- Verify automation and manual actions change provider state exactly once, and failures remain visible without falsely updating the UI.
- Run lint and build, native package builds and platform smoke tests; with configured test accounts, verify Gmail, Outlook and IMAP end-to-end including OAuth, background sync and cross-client changes. Report unavailable credentials, platform tooling or runtime constraints explicitly.

# Delivery Steps

### ! Step 1: Secure identity and shared mailbox services
Mailbox operations are restricted to authenticated owners and accessible through a shared service boundary.
- Adapt `src/lib/server-fns.js`, visitor-scoped access and entity ownership checks to authenticated users.
- Establish a verified legacy-data claim or reconnect flow without trusting visitor cookies.
- Protect or retire `src/routes/api/daily-sync.js` and add authorization and isolation tests.

###   Step 2: Implement durable background reconciliation
A secured hosted worker continuously reconciles connected mailboxes and runs existing automations.
- Extend `src/lib/mail-core.server.js` and provider modules for paginated incremental sync, external changes and stable identity handling.
- Add durable cursors, leases, bounded retries and operation status; verify scheduler and IMAP runtime compatibility.
- Reuse existing rules and classification with idempotent provider writes and tests for failures and concurrency.

###   Step 3: Expose secure native-client workflows
Native clients can authenticate, connect mailboxes, retrieve current views and perform supported actions through a versioned API.
- Add validated, authenticated external endpoints under `src/routes/api/` backed by the shared services.
- Adapt OAuth callbacks for secure native browser redirects and store credentials only in appropriate secure storage.
- Test ownership, OAuth state, provider failures and action reconciliation.

###   Step 4: Deliver Windows and macOS desktop apps
Installable desktop apps show synchronized mailbox state and existing organization controls.
- Package the existing React interface in a native desktop shell without changing Base44-managed build configuration.
- Update inbox and automation views for refresh, sync status, pending work and errors.
- Build and smoke-test both desktop targets where platform tooling is available.

###   Step 5: Deliver the separate Android app
An installable Android app independently provides mailbox connection, organization and live status using the shared backend.
- Implement native Android screens for authentication, mailbox setup, inbox, automation controls and supported manual actions.
- Refresh while active, securely handle credentials and show offline or delayed-sync states.
- Build and test Android flows and verify configured provider accounts end to end where available.