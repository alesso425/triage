import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { connectImapMailbox } from "@/lib/server-fns";

const PRESETS = [
  {
    id: "yahoo",
    label: "Yahoo",
    host: "imap.mail.yahoo.com",
    note: "Yahoo needs an app password from Account Security.",
  },
  {
    id: "aol",
    label: "AOL",
    host: "imap.aol.com",
    note: "AOL needs an app password from Account Security.",
  },
  {
    id: "custom",
    label: "Other IMAP",
    host: "",
    note: "Use your provider’s IMAP host on port 993 with SSL/TLS.",
  },
];

const EMPTY = { email: "", password: "", host: "", label: "" };

export default function ImapConnectDialog({ open, preset = "yahoo", repairAccount = null, onClose, onConnected }) {
  const [choice, setChoice] = useState(preset);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setChoice(repairAccount ? "custom" : preset);
    setForm(repairAccount ? {
      email: repairAccount.email || "",
      password: "",
      host: repairAccount.host || "",
      label: repairAccount.label || "",
    } : EMPTY);
    setError("");
  }, [open, preset, repairAccount]);

  const active = PRESETS.find((item) => item.id === choice) || PRESETS[0];
  const custom = choice === "custom";
  const host = custom ? form.host.trim() : active.host;

  const field = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const submit = async () => {
    setError("");
    if (!form.email.trim() || !form.password || !host) {
      setError("Add your address, password and mail server.");
      return;
    }
    setBusy(true);
    try {
      const result = await connectImapMailbox({
        data: {
          label: custom ? form.label.trim() || host : active.label,
          email: form.email.trim(),
          host,
          port: 993,
          username: repairAccount?.username || form.email.trim(),
          password: form.password,
          ...(repairAccount ? { source: repairAccount.source } : {}),
        },
      });
      await onConnected(result);
    } catch (err) {
      setError(err?.message || "Couldn’t connect that mailbox.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
    >
      <DialogContent className="max-w-lg rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl font-normal leading-tight">
            {repairAccount ? `Reconnect ${repairAccount.label || "IMAP mailbox"}` : "Connect an IMAP mailbox"}
          </DialogTitle>
          <DialogDescription className="text-sm leading-relaxed text-muted-foreground">
            {repairAccount
              ? "Re-enter the password for this mailbox. Its account and saved folders will stay in place. The password is stored server-side and never sent back to the browser."
              : "Triage signs in, reads the inbox and files mail into the folders you choose. The password is stored server-side and never sent back to the browser."}
          </DialogDescription>
        </DialogHeader>

        {!repairAccount ? (
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setChoice(item.id)}
                className={cn(
                  "rounded-full border px-3.5 py-1.5 text-[12px] transition-colors",
                  choice === item.id
                    ? "border-foreground bg-foreground text-background"
                    : "border-border text-muted-foreground hover:border-foreground/30 hover:text-foreground"
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="sm:col-span-2">
            <span className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
              Email address
            </span>
            <Input
              value={form.email}
              onChange={field("email")}
              disabled={Boolean(repairAccount)}
              placeholder="you@example.com"
              autoComplete="username"
              className="mt-1.5 h-10 rounded-xl"
            />
          </label>

          <label className="sm:col-span-2">
            <span className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
              Password
            </span>
            <Input
              type="password"
              value={form.password}
              onChange={field("password")}
              placeholder="Password or app password"
              autoComplete="current-password"
              className="mt-1.5 h-10 rounded-xl"
            />
          </label>

          {custom ? (
            <>
              <label>
                <span className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                  IMAP host
                </span>
                <Input
                  value={form.host}
                  onChange={field("host")}
                  disabled={Boolean(repairAccount)}
                  placeholder="imap.example.com"
                  className="mt-1.5 h-10 rounded-xl"
                />
              </label>
              <div>
                <span className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                  Secure IMAP port
                </span>
                <p className="mt-1.5 flex h-10 items-center rounded-xl border border-input px-3 text-sm text-muted-foreground">
                  993
                </p>
              </div>
              <label className="sm:col-span-2">
                <span className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                  Name in the switcher
                </span>
                <Input
                  value={form.label}
                  onChange={field("label")}
                  disabled={Boolean(repairAccount)}
                  placeholder="Work mail"
                  className="mt-1.5 h-10 rounded-xl"
                />
              </label>
            </>
          ) : null}
        </div>

        <p className="text-[12px] leading-relaxed text-muted-foreground">{active.note}</p>
        {error ? <p className="text-[12px] leading-relaxed text-destructive">{error}</p> : null}

        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy}>
            {busy ? "Signing in…" : repairAccount ? "Reconnect mailbox" : "Connect mailbox"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}