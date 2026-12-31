import { useEffect, useState } from "react";
import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import {
  LayoutDashboard,
  Inbox,
  Folder,
  SlidersHorizontal,
  Settings2,
  Trash2,
  CalendarDays,
} from "lucide-react";
import { cn } from "@/lib/utils";
import MailboxSwitcher from "@/components/layout/MailboxSwitcher";
import AppFooter from "@/components/layout/AppFooter";
import { getMailboxes } from "@/lib/server-fns";

const NAV = [
  { to: "/", label: "Today", icon: LayoutDashboard },
  { to: "/inbox", label: "Inbox", icon: Inbox },
  { to: "/calendar", label: "Calendar", icon: CalendarDays },
  { to: "/folders", label: "Folders", icon: Folder },
  { to: "/rules", label: "Rules", icon: SlidersHorizontal },
  { to: "/trash", label: "Trash", icon: Trash2 },
  { to: "/setup", label: "Settings", icon: Settings2 },
];

function NavItem({ item, active }) {
  const Icon = item.icon;
  return (
    <Link
      to={item.to}
      className={cn(
        "flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition-colors duration-200",
        active
          ? "bg-foreground text-background"
          : "text-muted-foreground hover:bg-secondary hover:text-foreground"
      )}
    >
      <Icon className="h-4 w-4" strokeWidth={1.75} />
      <span>{item.label}</span>
    </Link>
  );
}

export default function AppShell() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [mailboxes, setMailboxes] = useState({ accounts: [], focused: "" });

  useEffect(() => {
    const load = () =>
      getMailboxes()
        .then((state) => setMailboxes(state))
        .catch(() => setMailboxes({ accounts: [], focused: "" }));
    load();
    // Setup Triage reports every link and unlink, so the list stays current.
    window.addEventListener("mailboxes:changed", load);
    return () => window.removeEventListener("mailboxes:changed", load);
  }, []);

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-[1480px]">
      <aside className="sticky top-0 hidden h-screen w-[264px] shrink-0 flex-col border-r border-border/70 px-7 py-10 md:flex">
        <Link to="/" className="font-display text-[28px] leading-none tracking-tight">
          Triage<span className="text-[#B4512F]">.</span>
        </Link>
        <p className="mt-2 text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
          Email, organised
        </p>
        <nav className="mt-10 flex flex-col gap-1">
          {NAV.map((item) => (
            <NavItem key={item.to} item={item} active={pathname === item.to || (item.to !== "/" && pathname.startsWith(item.to + "/"))} />
          ))}
        </nav>
        <div className="mt-auto pt-8">
          <MailboxSwitcher accounts={mailboxes.accounts} />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-b border-border/70 px-5 pt-6 md:hidden">
          <div className="flex items-baseline justify-between">
            <span className="font-display text-2xl leading-none">
              Triage<span className="text-[#B4512F]">.</span>
            </span>
          </div>
          <MailboxSwitcher accounts={mailboxes.accounts} compact />
          <nav className="-mx-1 mt-4 flex gap-1 overflow-x-auto pb-2">
            {NAV.map((item) => (
              <NavItem key={item.to} item={item} active={pathname === item.to || (item.to !== "/" && pathname.startsWith(item.to + "/"))} />
            ))}
          </nav>
        </header>

        <main className="flex-1 px-5 py-8 md:px-12 md:py-12 lg:px-16">
          <Outlet />
        </main>

        <AppFooter />
      </div>
    </div>
  );
}