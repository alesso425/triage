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
        text: "Triage’s current sorting functionality uses a rule-based algorithm. Future AI-assisted functionality will be addressed through updated privacy disclosures before its introduction.",
      },
    ],
  },
  {
    number: "3",
    title: "Email Storage",
    blocks: [
      {
        type: "p",
        text: "Triage is designed not to maintain separate, permanent copies of users’ email messages. Messages are retrieved from connected email providers for display and processing.",
      },
      {
        type: "p",
        text: "Email messages remain stored with their respective providers, subject to the actions users authorize Triage to perform.",
      },
      {
        type: "p",
        text: "Temporary processing, caching, and authentication-related storage will be documented according to the application’s verified implementation.",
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
        text: "Authentication information is used to establish and maintain authorized connections to email services.",
      },
      {
        type: "p",
        text: "The specific storage, protection, and deletion practices for credentials and authentication tokens will be confirmed before this policy is published.",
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
        text: "Triage does not maintain a separate permanent repository of users’ email messages.",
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
        text: "Diagnostic logging is intended to contain technical information rather than email message content or authentication credentials. The precise information captured and its retention period will be verified before publication.",
      },
    ],
  },
  {
    number: "7",
    title: "Disconnecting Email Accounts",
    blocks: [
      {
        type: "p",
        text: "Users may disconnect their connected email accounts from Triage. Disconnecting removes the corresponding mailbox information from the Triage interface.",
      },
      {
        type: "p",
        text: "Disconnecting an account does not automatically delete email messages stored with the original email provider. Users may also contact Triage to request deletion of any information retained by the application.",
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
        text: "These services may process information according to their respective privacy policies. Triage’s own data processing and any additional service-provider disclosures will be reviewed before publication.",
      },
    ],
  },
  {
    number: "9",
    title: "Children’s Privacy",
    blocks: [
      {
        type: "p",
        text: "Triage is intended primarily for adults. Triage is intended for users aged 18 or older.",
      },
      {
        type: "p",
        text: "This age requirement should be reflected in the application’s actual access and eligibility rules before publication.",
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
          <dd className="mt-1">1.0</dd>
        </div>
        <div>
          <dt className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Status
          </dt>
          <dd className="mt-1">Draft for technical verification</dd>
        </div>
        <div>
          <dt className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Effective date
          </dt>
          <dd className="mt-1">To be assigned upon publication</dd>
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