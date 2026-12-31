const SECTIONS = [
  {
    number: "1",
    title: "Information We Access",
    blocks: [
      {
        type: "p",
        text: "Triage accesses information from email accounts that users voluntarily connect to the application. Depending on the features used, this may include:",
      },
      {
        type: "ul",
        items: [
          "Email addresses",
          "Message subjects and contents",
          "Sender and recipient information",
          "Mailbox folders",
          "Email organization settings",
          "Information necessary to execute sorting rules",
        ],
      },
      {
        type: "p",
        text: "This information is accessed to provide Triage’s email management functionality.",
      },
    ],
  },
  {
    number: "2",
    title: "How We Use Email Information",
    blocks: [
      { type: "p", text: "Triage uses authorized mailbox access to:" },
      {
        type: "ul",
        items: [
          "Display messages from connected email accounts.",
          "Create and manage mailbox folders.",
          "Organize messages according to user-defined rules.",
          "Execute supported mailbox operations.",
          "Provide a unified interface for managing connected accounts.",
        ],
      },
      {
        type: "p",
        text: "To summarize and sort incoming mail, Triage sends a limited set of message fields to the AI service provided through Base44: the sender’s name and address, the subject, the received date, and roughly the first 320 characters of the message preview. Message bodies are not sent for sorting.",
      },
      {
        type: "p",
        text: "The AI service returns a short summary, an importance level, whether a reply appears to be needed, a brief reason, and a suggested folder. Triage stores that result with the message record and files the message using your folders and rules. Rules you create yourself take precedence over the AI suggestion.",
      },
      {
        type: "p",
        text: "When you ask Triage to suggest a calendar event from an email, the subject, sender, recipients, received time and body of that one message are sent to the same AI service for that request. Nothing is sent unless you start the request.",
      },
      {
        type: "p",
        text: "Triage does not use your email to build advertising profiles and does not sell it. The AI processing described above is carried out by the AI service Base44 provides for this app.",
      },
    ],
  },
  {
    number: "3",
    title: "Email Storage",
    blocks: [
      {
        type: "p",
        text: "Triage stores a record for each message it reads: sender, subject, a short preview, received date, the AI summary and sorting result, the folder it was filed into, and read and reply flags. Message bodies are retrieved from your provider when you open a message and are not stored as part of that record.",
      },
      {
        type: "p",
        text: "The email messages themselves remain with your provider, subject to the actions you authorize Triage to perform.",
      },
      {
        type: "p",
        text: "These records stay while the mailbox is connected to Triage and are deleted from Triage when you disconnect that mailbox.",
      },
      {
        type: "p",
        text: "Drafts you write and save in Triage, including any attachments you add, are stored until you send or delete them.",
      },
    ],
  },
  {
    number: "4",
    title: "Authentication and Credentials",
    blocks: [
      {
        type: "p",
        text: "Triage supports OAuth authorization for Gmail and Microsoft Outlook. Other supported IMAP email providers may require users to supply mailbox credentials.",
      },
      {
        type: "p",
        text: "OAuth access and refresh tokens are stored on the server in Triage’s database, linked to the browser session that connected the mailbox. Tokens are never sent to the browser and are never shared with another visitor’s workspace.",
      },
      {
        type: "p",
        text: "IMAP passwords are stored on the server in the same database and are read only by the server when it connects to your mail server. They are not returned to the browser.",
      },
      {
        type: "p",
        text: "Disconnecting a mailbox deletes its stored tokens or password from Triage.",
      },
    ],
  },
  {
    number: "5",
    title: "Mailbox Organization",
    blocks: [
      {
        type: "p",
        text: "Triage allows users to create folders, manage existing folders, and configure supported organizational rules. These changes are applied through connected email providers.",
      },
      {
        type: "p",
        text: "Triage does not keep a separate copy of your mailbox. It keeps the message records described in section 3 so the app can show and sort your mail, and deletes them when you disconnect the mailbox.",
      },
    ],
  },
  {
    number: "6",
    title: "Diagnostic Information",
    blocks: [
      {
        type: "p",
        text: "Triage may retain technical diagnostic logs to identify application errors, troubleshoot failures, and improve reliability.",
      },
      {
        type: "p",
        text: "An error report can include the error message and a technical stack trace, with the values of the app’s configured secrets removed. Email message content is not included. These reports are handled by the hosting platform, and Triage does not set a separate retention period for them.",
      },
    ],
  },
  {
    number: "7",
    title: "Disconnecting Email Accounts",
    blocks: [
      {
        type: "p",
        text: "You can disconnect a connected email account at any time. Disconnecting deletes that mailbox’s stored messages, folders, rules and deleted-mail records from Triage, along with its stored tokens or password.",
      },
      {
        type: "p",
        text: "Disconnecting an account does not delete email messages stored with your original email provider, and folders Triage created there remain until you remove them. You may also contact Triage to request deletion of any information retained by the application.",
      },
    ],
  },
  {
    number: "8",
    title: "Third-Party Services",
    blocks: [
      {
        type: "p",
        text: "Triage relies on external email providers to deliver its functionality, including Gmail, Outlook, and supported IMAP services. The application is currently hosted using Base44.",
      },
      {
        type: "p",
        text: "Triage runs on Base44, which provides hosting, the database, the AI processing described in section 2, and error reporting for the app. Google, Microsoft and your IMAP provider process the mail data Triage requests under their own terms. Each of these providers processes information according to its own privacy policy.",
      },
    ],
  },
  {
    number: "9",
    title: "Children’s Privacy",
    blocks: [
      {
        type: "p",
        text: "Triage is intended for adults and is offered to users aged 18 or older.",
      },
      {
        type: "p",
        text: "Triage does not currently verify a user’s age. If you believe a child has connected a mailbox to Triage, contact us and we will remove the associated data.",
      },
    ],
  },
  {
    number: "10",
    title: "Privacy Requests",
    blocks: [
      { type: "p", text: "Users may contact Triage regarding:" },
      {
        type: "ul",
        items: [
          "Privacy questions",
          "Data deletion requests",
          "Concerns about information handling",
          "Requests for clarification about application functionality",
        ],
      },
      { type: "contact" },
    ],
  },
  {
    number: "11",
    title: "Changes to This Policy",
    blocks: [
      {
        type: "p",
        text: "Triage may update this Privacy Policy as its functionality and information-handling practices evolve. Changes will be reflected in the published policy, including an updated effective date.",
      },
      {
        type: "p",
        text: "Material changes affecting how connected email information is used will be communicated to users as appropriate.",
      },
    ],
  },
];

const CONTACT_EMAIL = "alesso422525@gmail.com";

function Block({ block }) {
  if (block.type === "p") {
    return (
      <p className="mt-3 text-[14px] leading-[1.75] text-muted-foreground">{block.text}</p>
    );
  }
  if (block.type === "ul") {
    return (
      <ul className="mt-3 space-y-1.5 pl-4">
        {block.items.map((item) => (
          <li
            key={item}
            className="list-disc text-[14px] leading-[1.7] text-muted-foreground marker:text-border"
          >
            {item}
          </li>
        ))}
      </ul>
    );
  }
  return (
    <p className="mt-3 text-[14px] leading-[1.75] text-muted-foreground">
      Contact:{" "}
      <a
        href={`mailto:${CONTACT_EMAIL}`}
        className="text-foreground underline underline-offset-2"
      >
        {CONTACT_EMAIL}
      </a>
    </p>
  );
}

export default function PrivacyPolicyContent() {
  return (
    <article className="mx-auto max-w-2xl">
      <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
        Triage Privacy Policy
      </p>
      <h1 className="mt-3 font-display text-[40px] leading-[1.03] tracking-tight md:text-[52px]">
        Privacy Policy
      </h1>

      <dl className="mt-6 grid gap-x-8 gap-y-2 border-y border-border/60 py-4 text-[12px] sm:grid-cols-3">
        <div>
          <dt className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Version
          </dt>
          <dd className="mt-1">1.1</dd>
        </div>
        <div>
          <dt className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Status
          </dt>
          <dd className="mt-1">Current</dd>
        </div>
        <div>
          <dt className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Effective date
          </dt>
          <dd className="mt-1">Upon publication</dd>
        </div>
      </dl>

      <p className="mt-6 text-[14px] leading-[1.75] text-muted-foreground">
        Triage respects the privacy of its users and is committed to minimizing unnecessary
        collection and retention of personal information.
      </p>
      <p className="mt-3 text-[14px] leading-[1.75] text-muted-foreground">
        This Privacy Policy explains how Triage accesses, processes, and handles information when
        users connect their email accounts.
      </p>

      <div className="mt-10 space-y-10">
        {SECTIONS.map((section) => (
          <section key={section.number}>
            <div className="flex items-baseline gap-3">
              <span className="font-mono text-[11px] text-muted-foreground">
                {section.number}
              </span>
              <h2 className="font-display text-[24px] leading-tight tracking-tight">
                {section.title}
              </h2>
            </div>
            {section.blocks.map((block, index) => (
              <Block key={`${section.number}-${index}`} block={block} />
            ))}
          </section>
        ))}
      </div>
    </article>
  );
}