# Base44 App — TanStack Start

A full-stack Base44 app: [TanStack Start](https://tanstack.com/start) (React 19, plain JavaScript) with file-based routes, server functions and server routes, server-rendered and hosted by Base44.

## What is in the starter

| Route | File |
| --- | --- |
| `/` | `src/routes/_site/index.jsx` — the Triage home page |
| `/setup` | `src/routes/_site/setup.jsx` — initial mailbox setup |
| `/calendar` | `src/routes/_site/calendar.jsx` — the selected Google or Outlook calendar |

## Run locally

Open a terminal in the project root (the folder containing `package.json`) and run:

```bash
npm ci
base44 login   # one-time per machine
base44 link    # one-time per clone
base44 dev     # local backend + app together
```

Keep the terminal running and open the frontend **Local** URL printed in the terminal in your browser (normally `http://localhost:5173/`; use the printed URL if the port differs). First-time visitors are redirected to `/setup`, where they connect their mailbox accounts; there is no separate Triage password or account sign-in. Mailboxes and app data are scoped to a long-lived, HttpOnly browser cookie. If browser site data is cleared, Setup can restore a workspace by verifying its previously connected Google or Microsoft account; this does not replace the saved mailbox token. IMAP-only workspaces cannot use provider recovery and require reconnecting the mailbox. Stop the server with Ctrl+C.

## Security notes

- Visitors cannot read mailbox credentials or OAuth tokens directly through the app; server-side records are scoped to the visitor workspace.
- Workspace recovery matches stable Google or Microsoft account identifiers, not email addresses. Older OAuth records without that identifier remain usable, but must be reauthorized while their original browser session is available to enable recovery; if that session is already lost, those records cannot be recovered securely.
- Custom IMAP connections use TLS on port `993` only and reject IP literals and local hostnames. Email HTML is sanitized, and remote images are blocked until the visitor chooses to load them.

Do not open a source file directly in the browser: this app requires the development server and Base44 backend. If the server does not start, check the terminal output and confirm the project is linked to Base44.

`base44 link` stores the selected app ID in `base44/.app.jsonc`. When you run `base44 dev`, the CLI passes that ID to Vite as `VITE_BASE44_APP_ID`; you do not need to enter it separately. Start with `base44 dev`, not `npm run dev`, so the frontend receives the ID and the local backend is started. If the ID error persists, check the command and the full terminal or browser error without sharing credentials.

## Calendar embed feasibility

Triage keeps its API-backed calendar UI, which supports private calendar access and event editing through the connected provider APIs. Google Calendar embeds provide configurable display and navigation, but visibility is limited to people who already have access to the calendar and the embed does not provide Triage's full event-editing experience. Outlook's published HTML and ICS calendars are read-only, and sharing may be restricted by account or organization settings. The approved approach is to keep Triage's own calendar rather than replace it with provider iframes.

Calendar authorization and scopes remain separate from mailbox authorization. Google and Outlook are supported calendar providers; “other” remains unconnected until a specific provider is selected.

## Calendar OAuth setup

Calendar access is authorized separately from mailbox access. Keep the existing `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `MICROSOFT_OAUTH_CLIENT_ID`, and `MICROSOFT_OAUTH_CLIENT_SECRET` secrets in the Base44 dashboard, and add these callback URLs to the corresponding provider OAuth app (using the exact origin for each environment that performs OAuth):

```text
https://<app-origin>/api/calendar/oauth/google/callback
https://<app-origin>/api/calendar/oauth/outlook/callback
```

For local OAuth testing, register the corresponding `http://localhost:<port>/api/calendar/oauth/<provider>/callback` URLs using the port printed by `base44 dev`. Enable both the Google Calendar API and Google People API, and allow `https://www.googleapis.com/auth/calendar.events`, `https://www.googleapis.com/auth/calendar.calendarlist.readonly`, and `https://www.googleapis.com/auth/contacts`. In the Microsoft Entra app registration, add the delegated `Calendars.ReadWrite` and `Contacts.ReadWrite` permissions and grant the consent required by that tenant. Calendar consent does not add Gmail or Microsoft Mail scopes; those remain in the separate mailbox flow.

When a visitor selects Google or Outlook in Setup, Triage starts calendar consent once, requesting calendar and contacts permissions together. Existing calendar grants that lack the required contacts scope receive a one-time permission update. Access tokens renew server-side without another consent screen while the provider accepts the saved refresh credential; provider outages and throttling are retryable and do not trigger reconnect prompts. Providers can revoke access or invalidate refresh credentials, so users may still need to reconnect if authorization is confirmed lost; OAuth cannot guarantee permanent access.

## Build and publish

```bash
npm run build         # -> dist/client (assets) + dist/server (the Worker)
base44 deploy         # or publish from the Base44 builder
```

There is no `index.html`: the HTML document is rendered on the server from `src/routes/__root.jsx`. The build runs through the [Cloudflare Vite plugin](https://developers.cloudflare.com/workers/vite-plugin/), so dev and build both execute server code in `workerd`.

## How the pieces fit

- **Pages** are files in `src/routes/`. A route's `loader` runs on the server for a document request and in the browser for a client navigation; `Route.useLoaderData()` gives the component the resolved data.
- **Server functions** are RPCs declared in `src/lib/server-fns.js`; their handler logic is grouped into server-only domain modules under `src/lib/server-fns.*.server.js`. Routes and components keep importing the RPCs from `src/lib/server-fns.js`. `src/start.js` runs every one of them through `authMiddleware`, which sends the visitor's token along, so `context.getBase44()` returns a client acting as that visitor and entity access rules apply. `context.getBase44().asServiceRole` bypasses them, so use it only after authenticating the caller (`.middleware([requireUser])`) and checking they may access the records involved: server functions and server routes are public endpoints anyone can call with any input. See **Server Security** in `AGENTS.md`. Call it only in handlers that need Base44: it reads the platform headers, and a handler that never calls it works without them.
- **Secrets** are read in server code with `import { secrets } from "base44:runtime"` → `secrets.get("NAME")`, inside a handler. Never `process.env`.
- **Server routes** (`src/routes/api/*.js`) are raw HTTP endpoints for URLs something other than the app's own code requests (webhooks, downloads, feeds); the app's pages call server functions. `src/start.js` runs every request through `base44RequestMiddleware`, so their `server.handlers` receive the same `context.getBase44()` (`({ request, params, context }) => …`).
- **Server-only code** lives in `*.server.js` files (TanStack refuses to bundle them for the browser).
- **Auth** is resolved client-side after hydration (`useAuth()`); the server is anonymous on a document request, so give per-user pages `ssr: false`.
- **Sign-in and gated pages** are not wired in the starter: `src/components/auth/` holds the pages (login, register, password reset, MCP consent) and a login gate for `src/routes/_authed/`, to add when the app needs them. See **Adding Authentication** in `AGENTS.md`.
- **AI**: TanStack AI is installed and runs on the Base44 AI gateway, with no API key and usage billed to the app's AI credits. `gatewayModel(context.getBase44())` in `src/lib/ai.server.js` builds the adapter; `AGENTS.md` has a streaming chat example (a server function plus `useChat`).
- **Caching**: the platform caches only what a route opts into via `headers()` (`Cache-Control: public, s-maxage=…`). Everything else is served fresh.
