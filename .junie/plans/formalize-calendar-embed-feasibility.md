---
sessionId: session-261222-124249-nghg
---

# Requirements

### Goal
Authenticate each visitor’s selected mailbox and calendar during initial setup, retain their visitor-scoped connections, renew access silently, and ask them to reconnect only when the provider confirms authorization has been lost.

### Scope
- Keep mailbox and calendar authorization independent and visitor-scoped. Preserve Gmail/Outlook OAuth and IMAP mailbox support, Google/Outlook calendar support, and the existing optional `skip` calendar choice.
- When the user saves a supported Google or Outlook calendar choice in Setup, automatically start calendar OAuth if that provider is not already connected. Do not start OAuth again for a healthy existing connection; allow an explicit retry after cancellation or failure.
- Preserve the current initial mailbox connection flow. Token renewal must occur server-side without another consent screen when refresh credentials remain valid.
- Offer a reconnect action only for a confirmed lost/revoked link. Show a retryable service error for network/provider outages, not a reconnect prompt. Treat missing newly required contact consent as a one-time permission update, not as a recurring reconnect.
- Do not require Base44 app-user sign-in or replace the custom OAuth implementation with Base44 connectors.

### Acceptance criteria
- First-time Setup persists the selected calendar provider, starts its consent flow once, and returns to a useful Setup state after success, cancellation, or error; the optional skip choice never starts calendar OAuth.
- A healthy saved mailbox or calendar remains connected across app reloads. Expired access tokens are refreshed and saved transparently, retaining the current refresh token if the provider does not rotate it.
- Invalid/revoked refresh credentials or a confirmed provider authentication failure produce a reconnect-required state and a provider-specific reconnect action. Temporary network, rate-limit, and server failures preserve the connection and provide retry feedback instead.
- Healthy Calendar UI does not permanently show “Reconnect.” Mailbox Setup does not lose the entire page because one provider account’s credential check failed.
- Existing calendar connections missing the already-required contacts scopes are offered a one-time permission update; after that consent, routine launches do not ask again.
- The app never claims OAuth can guarantee permanent access: users may need to reconnect if they revoke access or the provider invalidates their refresh credentials.

# Technical Design

### Current implementation
- `src/routes/_site/setup.jsx` loads visitor Setup state and renders `CalendarProviderChoice`. `src/components/setup/CalendarProviderChoice.jsx` currently saves only the selection; it does not start calendar authorization. Mailbox OAuth is started from `src/components/setup/MailboxOptions.jsx`.
- Mail tokens are stored in `MailOAuthToken` and refreshed through `src/lib/oauth-refresh.js` and `src/lib/oauth-tokens.server.js`; IMAP credentials are stored separately. `src/lib/mail-core.server.js` turns OAuth failures into source entries, but `getSetupState` subsequently reads folders from each source and can fail wholesale when a source has no usable connection.
- Calendar OAuth start/callback routes use a short-lived state cookie, save visitor-scoped tokens in `CalendarOAuthToken`, and currently always return to `/calendar`. `calendarAccessToken` refreshes expired tokens, but reports all refresh failures as reasons to reconnect. `getCalendarState` checks token-record presence only, and `CalendarPage` always renders a reconnect link for a connected calendar.
- `src/lib/visitor.server.js` scopes mailbox and calendar records to the current visitor. Google calendar consent already includes Contacts and Microsoft consent includes `Contacts.ReadWrite`; previously connected calendars may have older grants.

### Key decisions and data flow
- Preserve the current custom OAuth and visitor identity. After Setup saves a supported provider, start consent only when that selected provider lacks a usable connection; an existing healthy connection and `skip` bypass the OAuth redirect. A cancelled or failed attempt returns to Setup with a visible retry action and must not automatically loop.
- Let the calendar OAuth flow accept only a fixed internal continuation (`setup` for first-run consent or `calendar` for Calendar-initiated consent). Bind that choice to the existing short-lived CSRF state, validate it on callback, and never accept an arbitrary return URL.
- Use a shared connection-health contract for mailbox and calendar flows: `not_connected`, `connected`, `reconnect_required`, `permissions_required`, or `temporarily_unavailable`. Refresh expired access tokens silently and persist refreshed tokens. Try a bounded refresh/retry for provider 401 responses; classify invalid refresh credentials or a persistent auth rejection as lost access. Do not convert transient network, 429, or 5xx errors into reconnect state.
- Check the saved calendar grant against the required calendar/contact scopes. Existing grants missing contacts access get a one-time permission-update path; successful update is stored so it does not recur. Keep the account’s original refresh token when a refresh response omits rotation.
- Render a reconnect CTA only for `reconnect_required`; use normal connect for `not_connected`, a one-time permission update for `permissions_required`, and retry messaging for `temporarily_unavailable`. Keep healthy connected accounts free of routine reconnect prompts.

### Architecture diagram
```mermaid
graph LR
 S[Setup save] -->|new calendar| C[Calendar OAuth]
 S --> M[Mailbox OAuth]
 C --> T[Visitor token store]
 T --> R[Silent refresh]
 R --> A[Provider APIs]
 A -->|lost authorization| X[Reconnect action]
 A -->|temporary failure| E[Retry feedback]
 A --> U[Calendar and inbox]
```

### File Structure
- Update first-run behavior and connection actions in `src/routes/_site/setup.jsx`, `src/components/setup/CalendarProviderChoice.jsx`, and `src/components/setup/MailboxOptions.jsx`.
- Update state reporting and OAuth error classification in `src/lib/server-fns.js`, `src/lib/server-fns.mailbox.server.js`, `src/lib/server-fns.calendar.server.js`, `src/lib/mail-core.server.js`, `src/lib/oauth-refresh.js`, `src/lib/oauth-tokens.server.js`, and `src/lib/calendar-oauth.server.js`.
- Support safe first-run callback continuation in `src/routes/api/calendar/oauth.$provider.start.js` and `src/routes/api/calendar/oauth.$provider.callback.js`; classify provider API authentication failures in `src/lib/calendar-api.server.js` and the existing mailbox provider adapters as needed.
- Render state-specific actions in `src/components/calendar/CalendarPage.jsx` and `src/components/calendar/useCalendarData.js`; document OAuth renewal and provider-revocation limits in `README.md`.
- Add focused tests for refresh/status classification and callback continuation, and extend `tests/calendar-api.test.js`, `tests/calendar-oauth-config.test.js`, and relevant mailbox tests.

### Risks and mitigations
- OAuth providers can revoke refresh tokens, enforce session policies, or require new consent scopes; promise silent renewal only while authorization remains valid and make the recovery reason explicit.
- A temporary provider outage must not cause users to overwrite valid credentials with a redundant consent flow; preserve connection state and expose retry feedback for non-auth failures.
- OAuth callbacks are public routes. Keep state validation, short-lived HttpOnly/Secure/SameSite cookies, and allowlisted local continuation destinations; never expose or log tokens.

# Testing

### Validation approach
- Add unit tests around the pure refresh/status logic with mocked provider responses: valid token, expired token refreshed, rotated and non-rotated refresh token, invalid grant, persistent 401, network failure, 429, and 5xx.
- Test initial Setup choice behavior for supported provider, already-connected provider, `skip`, OAuth cancellation, callback success, callback error, and rejection of an unapproved continuation destination.
- Test that mailbox Setup preserves healthy accounts and renders a reconnect-required status for only the account with confirmed auth loss; transient provider errors remain retryable and do not erase account configuration.
- Run the focused Node tests and `npm run lint`; inspect the first-run and Calendar component states to confirm no routine reconnect link or OAuth redirect loop remains.

# Delivery Steps

### ✓ Step 1: Start first-time calendar consent from Setup
Saving a new supported calendar choice stores the preference and begins provider consent once, while preserving the optional skip choice and the separate mailbox flow.

- Update `CalendarProviderChoice.jsx` and `setup.jsx` so a saved Google/Outlook choice starts consent only if that selected account is not already connected.
- Add a visible retry action after consent is cancelled or fails; do not auto-loop on Setup render and do not start OAuth for `skip`.
- Add an allowlisted Setup-versus-Calendar callback continuation to the calendar OAuth start and callback routes, bound to the short-lived OAuth state.
- Cover success, cancellation, failure, already-connected, skip, and invalid callback continuation cases.

### ✓ Step 2: Make token renewal silent and distinguish lost authorization
Expired access tokens renew server-side, while only invalid credentials or persistent provider authentication rejection become reconnect-required.

- Refine `oauth-refresh.js`, `oauth-tokens.server.js`, and `calendar-oauth.server.js` to retain tokens, rotate them safely, and return stable auth-lost versus temporary-failure classifications.
- Update calendar and mailbox provider API handling to retry a confirmed access-token 401 once after refresh, without treating network, throttling, or server failures as disconnection.
- Detect an existing calendar grant that lacks required contacts scopes and expose a one-time permission-update state.
- Add mocked unit tests for refresh success, invalid grant, persistent 401, transient failures, and required-scope migration.

### ✓ Step 3: Show reconnect only when account links are lost
Setup and Calendar present connect, reconnect, permission-update, and retry actions according to verified connection health rather than token-record presence alone.

- Extend `getSetupState` and calendar state reporting so one failed mailbox does not prevent Setup from loading other accounts and their folder settings.
- Update `MailboxOptions`, `CalendarPage`, and `useCalendarData` to remove routine reconnect prompts, expose reconnect only for confirmed loss, and retain retry feedback for temporary failures.
- Verify healthy connections survive page reloads without a new OAuth redirect and lost links surface the correct provider reconnect action.
- Run focused mailbox/calendar tests and `npm run lint`.