import { Link } from "@tanstack/react-router";

export default function SetupPrompt({ accounts }) {
  return (
    <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border/70 bg-card px-6 py-5">
      <div>
        <p className="text-sm font-medium">
          {accounts.join(" and ")} {accounts.length > 1 ? "have" : "has"} no folders yet
        </p>
        <p className="mt-1 text-[13px] text-muted-foreground">
          Choose which folders Triage may file mail into there.
        </p>
      </div>
      <Link
        to="/setup"
        className="inline-flex h-10 items-center justify-center rounded-full bg-foreground px-4 text-xs text-background transition-opacity hover:opacity-85"
      >
        Choose folders
      </Link>
    </div>
  );
}