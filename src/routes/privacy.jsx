import { createFileRoute, Link } from "@tanstack/react-router";
import AppFooter from "@/components/layout/AppFooter";
import PrivacyPolicyContent from "@/components/privacy/PrivacyPolicyContent";

// Public on purpose: outside the mailbox-gated _site layout, so the policy can
// be read before an account is ever connected.
export const Route = createFileRoute("/privacy")({
  component: PrivacyPage,
  head: () => ({
    meta: [
      { title: "Privacy Policy — Triage" },
      {
        name: "description",
        content:
          "How Triage accesses, processes and handles information from the email accounts you connect.",
      },
    ],
  }),
});

function PrivacyPage() {
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-[1480px] flex-col">
      <header className="flex items-baseline justify-between px-5 py-8 md:px-12 lg:px-16">
        <Link to="/" className="font-display text-[26px] leading-none tracking-tight">
          Triage<span className="text-[#B4512F]">.</span>
        </Link>
        <Link
          to="/"
          className="text-[11px] text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-foreground"
        >
          Back to Triage
        </Link>
      </header>

      <main className="flex-1 px-5 pb-20 md:px-12 lg:px-16">
        <PrivacyPolicyContent />
      </main>

      <AppFooter />
    </div>
  );
}