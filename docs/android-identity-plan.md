# Shared identity for web and Android

## Current state

Triage creates an anonymous workspace from the `__Host-triage-visitor` browser cookie. Mailboxes, rules, folders, and push subscriptions are scoped to that visitor ID. A different browser or Android installation therefore starts a different Triage workspace, even when it connects the same email account. Provider OAuth credentials are stored server-side; they are not an app-user identity.

## Target model

- Use the authenticated Base44 user ID as the stable Triage account owner. Do not use an email address as a primary key; addresses can change and a user can connect multiple providers.
- Give each browser/PWA/Android install a separate installation ID. Installations own push endpoints and device preferences, but never own mailbox data.
- Scope mailbox links, rules, folders, triage state, and sync history to the account owner. Store provider credentials server-side against the owner and provider account.
- Keep provider identity separate from Triage identity: a single Triage account can link multiple Gmail, Outlook, or IMAP mailboxes.

## Migration and sign-in

1. Add account authentication to the web app and persist the authenticated owner ID on Triage-owned records.
2. Provide an explicit “claim this workspace” flow. Require authentication in the same browser that holds the anonymous cookie; verify both identities server-side before migrating records.
3. If the account already has mailbox data, do not silently merge. Show the user the workspaces/mailboxes involved, deduplicate provider messages by provider account plus external message ID, and ask before resolving conflicting rules or folder selections.
4. Make the migration retryable and auditable. Move related records as one logical operation, then invalidate the anonymous workspace only after the account-scoped data is verified.
5. On Android, sign in through the system browser using Authorization Code + PKCE and a verified app/deep-link callback. Never embed Base44 service credentials or provider refresh tokens in the APK. Store any native session refresh material in Android Keystore.

## Device notifications

Create a device-installation record linked to the account owner, with platform, push-provider type, endpoint/token, enabled state, and last-seen time. Keep Web Push subscriptions and future FCM tokens as distinct provider types. Revoke a device independently without disconnecting the user or their mailboxes.

## Rollout order

1. Choose and implement the canonical Base44-authenticated account identity.
2. Add and test anonymous-workspace claiming and conflict handling on web.
3. Verify that mailbox links, native rules, and triage state appear on a second web browser.
4. Add Android sign-in and secure session storage.
5. Add FCM registration, per-device preferences, and notification revocation.

Do not begin Android mailbox sync until steps 1–3 are complete; otherwise the app will create a second, disconnected workspace on the phone.
