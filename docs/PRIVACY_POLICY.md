# Triage Privacy Policy

**Version:** 1.1
**Status:** Current
**Effective date:** Upon publication
**Published at:** `/privacy`

Triage respects the privacy of its users and is committed to minimizing unnecessary collection
and retention of personal information.

This Privacy Policy explains how Triage accesses, processes, and handles information when users
connect their email accounts.

## 1. Information We Access

Triage accesses information from email accounts that users voluntarily connect to the application.
Depending on the features used, this may include:

- Email addresses
- Message subjects and contents
- Sender and recipient information
- Mailbox folders
- Email organization settings
- Information necessary to execute sorting rules

This information is accessed to provide Triage's email management functionality.

## 2. How We Use Email Information

Triage uses authorized mailbox access to:

- Display messages from connected email accounts.
- Create and manage mailbox folders.
- Organize messages according to user-defined rules.
- Execute supported mailbox operations.
- Provide a unified interface for managing connected accounts.

To summarize and sort incoming mail, Triage sends a limited set of message fields to the AI
service provided through Base44: the sender's name and address, the subject, the received date,
and roughly the first 320 characters of the message preview. Message bodies are not sent for
sorting.

The AI service returns a short summary, an importance level, whether a reply appears to be needed,
a brief reason, and a suggested folder. Triage stores that result with the message record and
files the message using your folders and rules. Rules you create yourself take precedence over the
AI suggestion.

When you ask Triage to suggest a calendar event from an email, the subject, sender, recipients,
received time and body of that one message are sent to the same AI service for that request.
Nothing is sent unless you start the request.

Triage does not use your email to build advertising profiles and does not sell it. The AI
processing described above is carried out by the AI service Base44 provides for this app.

## 3. Email Storage

Triage stores a record for each message it reads: sender, subject, a short preview, received date,
the AI summary and sorting result, the folder it was filed into, and read and reply flags. Message
bodies are retrieved from your provider when you open a message and are not stored as part of that
record.

The email messages themselves remain with your provider, subject to the actions you authorize
Triage to perform.

These records stay while the mailbox is connected to Triage and are deleted from Triage when you
disconnect that mailbox.

Drafts you write and save in Triage, including any attachments you add, are stored until you send
or delete them.

## 4. Authentication and Credentials

Triage supports OAuth authorization for Gmail and Microsoft Outlook. Other supported IMAP email
providers may require users to supply mailbox credentials.

OAuth access and refresh tokens are stored on the server in Triage's database, linked to the
browser session that connected the mailbox. Tokens are never sent to the browser and are never
shared with another visitor's workspace.

IMAP passwords are stored on the server in the same database and are read only by the server when
it connects to your mail server. They are not returned to the browser.

Disconnecting a mailbox deletes its stored tokens or password from Triage.

## 5. Mailbox Organization

Triage allows users to create folders, manage existing folders, and configure supported
organizational rules. These changes are applied through connected email providers.

Triage does not keep a separate copy of your mailbox. It keeps the message records described in
section 3 so the app can show and sort your mail, and deletes them when you disconnect the
mailbox.

## 6. Diagnostic Information

Triage may retain technical diagnostic logs to identify application errors, troubleshoot failures,
and improve reliability.

An error report can include the error message and a technical stack trace, with the values of the
app's configured secrets removed. Email message content is not included. These reports are handled
by the hosting platform, and Triage does not set a separate retention period for them.

## 7. Disconnecting Email Accounts

You can disconnect a connected email account at any time. Disconnecting deletes that mailbox's
stored messages, folders, rules and deleted-mail records from Triage, along with its stored tokens
or password.

Disconnecting an account does not delete email messages stored with your original email provider,
and folders Triage created there remain until you remove them. You may also contact Triage to
request deletion of any information retained by the application.

## 8. Third-Party Services

Triage relies on external email providers to deliver its functionality, including Gmail, Outlook,
and supported IMAP services. The application is currently hosted using Base44.

Triage runs on Base44, which provides hosting, the database, the AI processing described in
section 2, and error reporting for the app. Google, Microsoft and your IMAP provider process the
mail data Triage requests under their own terms. Each of these providers processes information
according to its own privacy policy.

## 9. Children's Privacy

Triage is intended for adults and is offered to users aged 18 or older.

Triage does not currently verify a user's age. If you believe a child has connected a mailbox to
Triage, contact us and we will remove the associated data.

## 10. Privacy Requests

Users may contact Triage regarding:

- Privacy questions
- Data deletion requests
- Concerns about information handling
- Requests for clarification about application functionality

Contact: alesso422525@gmail.com

## 11. Changes to This Policy

Triage may update this Privacy Policy as its functionality and information-handling practices
evolve. Changes will be reflected in the published policy, including an updated effective date.

Material changes affecting how connected email information is used will be communicated to users
as appropriate.
