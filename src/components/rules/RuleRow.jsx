import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export default function RuleRow({
  rule,
  layout = "list",
  installing = false,
  nativeRulesSupported,
  onToggle,
  onDelete,
  onInstall,
}) {
  const nativeState =
    rule.native_rule_ids?.length && rule.enabled
      ? "Native rule active"
      : rule.native_managed
        ? "Native rule disabled"
        : nativeRulesSupported
          ? "Triage-only legacy rule"
          : "Triage-only rule — this IMAP server has no standard native-rules API";

  return (
    <li
      className={cn(
        "flex items-center gap-4",
        layout === "grid" ? "rounded-2xl border border-border/60 bg-card p-4" : "py-3.5"
      )}
    >
      <button
        type="button"
        onClick={() => onToggle(rule)}
        aria-pressed={rule.enabled}
        aria-label={`${rule.enabled ? "Disable" : "Enable"} rule for “${rule.match_value}”`}
        className={cn(
          "relative h-5 w-9 shrink-0 rounded-full transition-colors duration-200",
          rule.enabled ? "bg-[#3F5B4A]" : "bg-border"
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 h-4 w-4 rounded-full bg-card shadow-sm transition-transform duration-200",
            rule.enabled ? "translate-x-4" : "translate-x-0.5"
          )}
        />
      </button>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px]">When a message mentions “{rule.match_value}”</p>
        <p className="mt-0.5 text-[11px] text-muted-foreground">{rule.matched_count || 0} filed</p>
        <p className="mt-0.5 text-[10px] text-muted-foreground">{nativeState}</p>
      </div>
      {!rule.native_managed && nativeRulesSupported ? (
        <button
          type="button"
          onClick={() => onInstall(rule)}
          disabled={installing}
          className="shrink-0 rounded-full border border-border/70 px-2.5 py-1.5 text-[10px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground disabled:opacity-50"
        >
          {installing ? "Installing" : "Install native"}
        </button>
      ) : null}
      <button
        type="button"
        onClick={() => onDelete(rule)}
        aria-label={`Delete rule for “${rule.match_value}”`}
        className="rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
      >
        <X className="h-3.5 w-3.5" strokeWidth={2} />
      </button>
    </li>
  );
}