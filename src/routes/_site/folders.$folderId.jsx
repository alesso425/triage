import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import { receivedLabel } from "@/lib/format-date";
import ListLayoutToggle from "@/components/layout/ListLayoutToggle";
import useListLayout from "@/hooks/use-list-layout";
import { getFolderInbox } from "@/lib/server-fns";

export const Route = createFileRoute("/_site/folders/$folderId")({
  component: FolderInboxPage,
  head: () => ({ meta: [{ title: "Folder — Triage" }] }),
});

function FolderInboxPage() {
  const { folderId } = Route.useParams();
  const [layout, setLayout] = useListLayout("folder-messages");
  const [state, setState] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    getFolderInbox({ data: { id: folderId } })
      .then(setState)
      .finally(() => setLoading(false));
  }, [folderId]);

  if (loading) {
    return <p className="text-sm text-muted-foreground">Opening folder…</p>;
  }

  if (!state) {
    return (
      <div>
        <p className="text-sm text-muted-foreground">That folder no longer exists.</p>
        <Link to="/folders" className="mt-3 inline-block text-[12px] underline underline-offset-4">
          Back to folders
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl">
      <Link
        to="/folders"
        className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2} />
        All folders
      </Link>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-display text-[42px] leading-none tracking-tight md:text-[52px]">
          {state.folder.name}
        </h1>
        <div className="flex items-center gap-3">
          <span className="font-mono text-[11px] text-muted-foreground">
            {state.total} {state.total === 1 ? "message" : "messages"}
          </span>
          {state.items.length > 0 ? (
            <ListLayoutToggle layout={layout} onChange={setLayout} label="Folder messages" />
          ) : null}
        </div>
      </div>

      <ul
        className={cn(
          "mt-8",
          layout === "grid"
            ? "grid gap-3 sm:grid-cols-2"
            : "divide-y divide-border/60 border-y border-border/60"
        )}
      >
        {state.items.map((mail) => (
          <li
            key={mail.id}
            className={cn(
              layout === "grid"
                ? "rounded-2xl border border-border/60 bg-card p-4"
                : "py-4"
            )}
          >
            <div className="flex items-baseline gap-3">
              <p className="truncate text-sm font-medium">{mail.from_name}</p>
              <span className="ml-auto shrink-0 font-mono text-[11px] text-muted-foreground">
                {receivedLabel(mail.received_at)}
              </span>
            </div>
            <p className="mt-0.5 truncate text-sm text-foreground/85">{mail.subject}</p>
            <p className="mt-1 truncate text-[13px] text-muted-foreground">
              {mail.summary || mail.preview}
            </p>
            {mail.web_link ? (
              <a
                href={mail.web_link}
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
              >
                Open in Gmail
                <ExternalLink className="h-3 w-3" strokeWidth={2} />
              </a>
            ) : null}
          </li>
        ))}
        {state.items.length === 0 ? (
          <li className="py-16 text-center text-sm text-muted-foreground">
            Nothing in this folder yet.
          </li>
        ) : null}
      </ul>
    </div>
  );
}