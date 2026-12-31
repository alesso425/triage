import { Link } from "@tanstack/react-router";

export default function AppFooter() {
  return (
    <footer className="border-t border-border/70 px-5 py-6 md:px-12 lg:px-16">
      <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-muted-foreground">
        <span>Triage · Email, organised</span>
        <Link
          to="/privacy"
          className="underline decoration-border underline-offset-4 transition-colors hover:text-foreground"
        >
          Privacy Policy
        </Link>
      </div>
    </footer>
  );
}