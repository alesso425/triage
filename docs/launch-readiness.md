# Triage — Launch Readiness

Two kinds of work are listed: **Owner** (only you can do it, in Google, Microsoft, or your
mail provider) and **App** (done in the code, listed so you know what changed and what to test).

---

## 1. Sorting correctness (old and new mail)

### What the app now guarantees

| Behavior | Where | State |
| --- | --- | --- |
| New mail imported without duplicates (dedupe on provider message id) | `finishSync` | Verified by existing tests |
| An enabled user rule wins over the AI's folder suggestion | `applyAutomation` | Verified |
| When two rules match, the newest rule wins — deterministic, not query order | `orderRulesForPrecedence` | **Fixed at launch**, new test |
| Only folders you selected are valid destinations; anything else raises a visible, retryable error | `applyAutomation` | Verified |
| Historical walk resumes exactly where it stopped, per mailbox | `runBackfill` | **Fixed at launch** |
| A failed move is stored on the message and retried next sync | `automation_error` | Verified |
| IMAP historical walk uses descending UIDs (no gap possible) | `imapInboxPageOn` | Verified |

### What changed for launch

1. **Gmail and Outlook history now walk with the provider's own page marker**
   (`nextPageToken` / `@odata.nextLink`) instead of only a timestamp. A timestamp cursor
   silently skipped messages that shared the boundary second. The timestamp is still stored
   beside the marker and is used automatically if the provider expires the marker, so a
   long-paused backfill never restarts from the top.
2. **The Outlook page marker is only followed when it points at `graph.microsoft.com`**, so a
   stored cursor can never send a visitor's token anywhere else.
3. **Rule precedence is deterministic**: rules are ordered newest-first before matching, which
   is the order the Rules page shows. The Rules page now says so.
4. **`tests/oauth-identity.test.js` was failing to even load** (module alias); it passes now,
   along with the whole suite: **135 tests, 135 passing**.

### Coverage of "entire mailbox" — read this before sign-off

The backfill reads **every message in the inbox, oldest included**, for Gmail, Outlook and
IMAP. It deliberately does **not** re-triage:

- mail already in Sent, Drafts, Trash, Spam/Junk, and
- mail you archived yourself before connecting Triage.

That is intentional: re-sorting your Sent folder or moving mail you already put away would be
destructive. If you want your existing archive (Gmail "All Mail" outside the inbox) sorted into
Triage folders too, that is a separate, larger feature — say so and it becomes the next build.

### Owner verification pass (30 minutes, one mailbox at a time)

Do this with a real account before announcing launch:

1. Connect a mailbox, choose 3 folders in Setup Triage.
2. Send yourself 3 test emails from another account, one of them containing a rule keyword.
3. Press **Sync**. Confirm: the keyword message went to its rule's folder, the other two were
   classified and filed, nothing was duplicated, and the dashboard counts moved.
4. Add a rule that matches one of the already-filed messages, then press **Re-run automation**
   (Automation page). Confirm the newest rule wins and the message lands in the new folder.
5. Press **Backfill older mail** four or five times. Confirm the read count climbs, the same
   messages are never re-imported, and the button eventually says "All caught up".
6. Delete a filed message, then restore it from Trash. Confirm it comes back to the inbox.
7. Repeat 1–6 for Outlook, then for an IMAP mailbox (no native rules on IMAP — that is expected).

---

## 2. Google (Gmail + Google Calendar)

### Current Google Cloud labels

Google renamed the "OAuth consent screen" area. Everything now lives under **Google Auth
Platform** in the Cloud console:

- **Branding** — app name, support email, logo, home page, privacy policy, terms.
- **Audience** — User type (Internal / External) and, for External in Testing, **Test users**.
- **Data Access** — the scopes your app requests.
- **Clients** — where you create the OAuth client ID and secret.

### What Triage requests

Mailbox (`/api/oauth/gmail/*`):

- `openid`, `email` — non-sensitive
- `https://www.googleapis.com/auth/gmail.modify` — **restricted**
- `https://www.googleapis.com/auth/gmail.send` — **sensitive**
- `https://www.googleapis.com/auth/gmail.settings.basic` — **restricted** (needed to create
  Gmail filters, which is how Triage installs rules natively)

Calendar (`/api/calendar/oauth/google/*`): `calendar.events`, `calendar.calendarlist.readonly`,
`auth/contacts` — sensitive or restricted; Google labels each one on the Data Access page.

### Owner steps

**Step 1 — a project that can be External.**
Your current project is stuck on the Internal user type, which only accepts accounts inside one
Google Workspace organization. Internal cannot be changed to External without an organization.
So: sign in to the Cloud console with a **personal Google account** (not a Workspace account),
create a **new project**, and confirm **Google Auth Platform → Audience → User type** offers
**External**. If External is selectable, the project is right.

**Step 2 — branding.** Google Auth Platform → **Branding** → fill App name (`Triage`), User
support email, Developer contact email. Add the app's published home page and a privacy policy
URL. Google checks these during verification, so use real pages.

**Step 3 — audience.** **Audience** → User type **External** → publishing status **Testing**
while you test, then **Publish app** when you are ready to submit for verification.
In Testing, add the exact Google address you will sign in with under **Test users**
(up to 100, and refresh tokens expire after 7 days while the app stays in Testing — see
"Launch gate" below).

**Step 4 — data access.** **Data Access → Add or remove scopes → Manually add scopes**, paste
the five mailbox scopes above (and the three calendar scopes if you want the calendar), then
**Update → Save**.

**Step 5 — client.** **Clients → Create client → Application type: Web application**, name it
`Triage web`. Under **Authorized redirect URIs** add, for your published origin:

```
https://<your-published-host>/api/oauth/gmail/callback
https://<your-published-host>/api/calendar/oauth/google/callback
```

and the same two paths for your preview origin (the preview host is shown in the preview pane;
the app also prints the exact mailbox URI on Setup Triage when a mailbox is not connected).
**Create**, then copy the **Client ID** and **Client secret** — the secret is shown once.

**Step 6 — store them.** Set `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` in the
app's Secrets. The same pair powers the mailbox, the calendar, and workspace recovery, so you
only do this once.

**Step 7 — API.** In **APIs & Services → Library**, confirm **Gmail API** and **Google Calendar
API** are enabled for the new project.

### Launch gate: public Gmail requires Google verification

Anyone with a Gmail address means User type External plus Google's verification of your
sensitive and restricted scopes. Because Triage stores message data (subject, preview, summary)
on its servers, the restricted-scope rules also require an **annual CASA security assessment**
by a Google-empanelled assessor. Practically:

- **Testing status**: works today for up to 100 named test users; each user's refresh token dies
  after 7 days, so they must reconnect weekly. Fine for a pilot, not for launch.
- **Published + verified**: no user cap, no 7-day expiry, no unverified-app warning. This is what
  "anyone with Gmail" requires, and it includes the CASA assessment.

Until verification is granted, keep the app in Testing with test users and say so on the site.

---

## 3. Microsoft (Outlook mail + calendar)

### Owner steps (Microsoft Entra admin center — entra.microsoft.com)

1. **Entra ID → App registrations → New registration.** Name `Triage`.
2. **Supported account types**: choose **Any Entra ID Tenant + Personal Microsoft accounts** if
   you want personal outlook.com/hotmail/live accounts as well as work accounts. Choose
   **Multiple Entra ID tenants** for organizations only.
3. **Register**, then record the **Application (client) ID** from the Overview page.
4. **Authentication → Add a platform → Web**, and add these redirect URIs (both origins):
   ```
   https://<your-published-host>/api/oauth/outlook/callback
   https://<your-published-host>/api/calendar/oauth/outlook/callback
   ```
   Leave implicit grant unchecked; Triage uses the authorization code flow with a client secret.
5. **API permissions → Add a permission → Microsoft Graph → Delegated permissions**, add:
   `User.Read`, `Mail.Read`, `Mail.ReadWrite`, `Mail.Send`, `MailboxSettings.ReadWrite`,
   `Calendars.ReadWrite`, `Contacts.ReadWrite`, `offline_access`, `openid`, `email`.
   These are **delegated** permissions — the app acts as the signed-in user only. Do **not** add
   the Application versions: they grant org-wide mailbox access and require admin consent.
6. **Certificates & secrets → Client secrets → New client secret.** Set a lifetime (Microsoft
   caps it at 24 months and recommends under 12). Copy the **Value** immediately — it is never
   shown again. **Record the expiry date**; when it lapses, every Outlook sign-in breaks.
7. Set `MICROSOFT_OAUTH_CLIENT_ID` and `MICROSOFT_OAUTH_CLIENT_SECRET` in the app's Secrets.

### What to expect in production

- Delegated Graph mail permissions do not require admin consent, so personal accounts and most
  organizations can connect straight away.
- Some organizations disable user consent: those users see "Need admin approval". A tenant admin
  resolves it under **Enterprise applications → Consent and permissions**. You cannot fix that
  from the app.
- There is no Microsoft equivalent of Google's verification gate for these permissions, so
  Outlook can launch as soon as the redirect URIs and secret are in place.
- Rotate the secret before its expiry and keep the old one until the new one is saved here.

---

## 4. IMAP

Nothing to create — users supply host, port **993** (TLS only), username and password/app
password. The app resolves the hostname and refuses non-public addresses before connecting, and
IMAP has no native-rules API, so rules for IMAP mailboxes are applied by Triage itself during
sync and backfill rather than installed in the provider.

Checklist: Gmail users on IMAP need an App Password (2-Step Verification on); Outlook.com no
longer allows basic IMAP auth for many accounts — steer those users to the Outlook button.

---

## 5. Go-live sequence

1. Publish the app, then copy the published origin into both consoles' redirect URIs.
2. Set the four secrets (two Google, two Microsoft) in the app's Secrets.
3. Run the owner verification pass in section 1 on Gmail, Outlook and IMAP.
4. Submit the Google app for verification (and start the CASA assessment) — or stay in Testing
   with named test users and label the site accordingly.
5. Diarise the Microsoft secret expiry date and the annual Google re-verification.

---

## References

- Configure the OAuth consent screen — https://developers.google.com/workspace/guides/configure-oauth-consent
- Choose Gmail API scopes (sensitivity table) — https://developers.google.com/workspace/gmail/api/auth/scopes
- OAuth app state overview (Testing limits, 7-day refresh tokens, admin overrides) — https://developers.google.com/identity/protocols/oauth2/production-readiness/overview
- Restricted scope verification and security assessment — https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification
- Sensitive scope verification — https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification
- Manage OAuth clients (Web application, redirect URI rules) — https://support.google.com/cloud/answer/15549257
- Register an application in Microsoft Entra ID — https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app
- Add and manage application credentials (client secrets, 24-month cap) — https://learn.microsoft.com/en-us/entra/identity-platform/how-to-add-credentials
- Microsoft Graph permissions reference (delegated vs application, admin consent) — https://learn.microsoft.com/en-us/graph/permissions-reference
- Microsoft identity platform authorization code flow — https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow
