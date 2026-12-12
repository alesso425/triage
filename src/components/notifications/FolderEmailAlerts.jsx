import { useCallback, useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { cn } from "@/lib/utils";
import { getMailNotificationSettings, setFolderEmailAlerts, setRuleEmailAlerts } from "@/lib/server-fns";

function AlertToggle({ enabled, disabled, label, onClick }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "relative h-5 w-9 shrink-0 rounded-full transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-40",
        enabled ? "bg-[#3F5B4A]" : "bg-border"
      )}
    >
      <span
        className={cn(
          "absolute top-0.5 h-4 w-4 rounded-full bg-card shadow-sm transition-transform duration-200",
          enabled ? "translate-x-4" : "translate-x-0.5"
        )}
      />
    </button>
  );
}

export default function FolderEmailAlerts() {
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const data = await getMailNotificationSettings();
    setAccounts(data.accounts || []);
  }, []);

  useEffect(() => {
    load()
      .catch((problem) => setError(problem?.message || "Couldn’t load folder alert settings."))
      .finally(() => setLoading(false));
  }, [load]);

  const change = async ({ account, folder, rule, enabled }) => {
    const key = `${rule?.id || folder.id}`;
    setBusy(key);
    setError("");
    setAccounts((previous) =>
      previous.map((item) =>
        item.source !== account.source
          ? item
          : {
              ...item,
              folders: item.folders.map((current) =>
                current.id !== folder.id
                  ? current
                  : {
                      ...current,
                      notify_enabled: rule ? current.notify_enabled : enabled,
                      rules: current.rules.map((currentRule) =>
                        currentRule.id === rule?.id
                          ? { ...currentRule, notify_enabled: enabled }
                          : currentRule
                      ),
                    }
              ),
            }
      )
    );
    try {
      if (rule) await setRuleEmailAlerts({ data: { id: rule.id, enabled } });
      else await setFolderEmailAlerts({ data: { id: folder.id, enabled } });
    } catch (problem) {
      setError(problem?.message || "Couldn’t save this email alert setting.");
      try {
        await load();
      } catch {
        setError((message) => `${message} The saved settings could not be refreshed.`);
      }
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="mt-5 rounded-2xl border border-border/70 bg-card px-5 py-5 md:px-6">
      <div className="flex items-start gap-3">
        <Bell className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" strokeWidth={1.75} />
        <div>
          <h3 className="text-sm font-medium">Important email alerts</h3>
          <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-muted-foreground">
            Choose a whole folder or individual active rules. Folder alerts include every message
            filed there; rule alerts apply only to messages filed by that rule. A message gets one
            alert even if both are enabled. Alerts are checked during the ten-minute sync and need
            push notifications enabled on the receiving device.
          </p>
        </div>
      </div>

      {error ? (
        <p role="alert" className="mt-3 text-xs leading-relaxed text-destructive">
          {error}
        </p>
      ) : null}
      {loading ? (
        <p className="mt-4 text-xs text-muted-foreground">Loading folders…</p>
      ) : accounts.length === 0 ? (
        <p className="mt-4 text-xs text-muted-foreground">Connect a mailbox to choose email alerts.</p>
      ) : (
        <div className="mt-4 divide-y divide-border/60">
          {accounts.map((account) => (
            <section key={account.source} className="py-4 first:pt-0 last:pb-0">
              <h4 className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                {account.label}
                {account.email ? <span className="ml-1 font-normal normal-case tracking-normal">· {account.email}</span> : null}
              </h4>
              {account.folders.length === 0 ? (
                <p className="mt-2 text-xs text-muted-foreground">No filing folders selected.</p>
              ) : (
                <div className="mt-2 space-y-3">
                  {account.folders.map((folder) => (
                    <div key={folder.id} className="rounded-xl border border-border/60 px-3.5 py-3">
                      <div className="flex items-center justify-between gap-4">
                        <span className="min-w-0 truncate text-[13px] font-medium">{folder.name}</span>
                        <AlertToggle
                          enabled={folder.notify_enabled}
                          disabled={busy !== ""}
                          label={`Alert for every email filed in ${folder.name}`}
                          onClick={() =>
                            change({
                              account,
                              folder,
                              enabled: !folder.notify_enabled,
                            })
                          }
                        />
                      </div>
                      {folder.rules.length ? (
                        <ul className="mt-2 space-y-2 border-l border-border/70 pl-3">
                          {folder.rules.map((rule) => (
                            <li key={rule.id} className="flex items-center justify-between gap-4">
                              <span className="min-w-0 text-[11px] leading-relaxed text-muted-foreground">
                                When a message mentions “{rule.match_value}”
                                {!rule.enabled ? " · rule is off" : ""}
                              </span>
                              <AlertToggle
                                enabled={rule.notify_enabled}
                                disabled={!rule.enabled || busy !== ""}
                                label={`Alert for the ${rule.match_value} rule in ${folder.name}`}
                                onClick={() =>
                                  change({
                                    account,
                                    folder,
                                    rule,
                                    enabled: !rule.notify_enabled,
                                  })
                                }
                              />
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
