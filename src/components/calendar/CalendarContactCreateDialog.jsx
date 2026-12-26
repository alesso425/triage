import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

export default function CalendarContactCreateDialog({ email, groupName, name, onNameChange, busy, error, reconnectUrl, authorizationLabel, onClose, onConfirm }) {
  return (
    <AlertDialog open={Boolean(email)} onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Create provider contact?</AlertDialogTitle>
          <AlertDialogDescription>
            Save {email} in {groupName || "the selected contact group"} for the connected calendar account?
          </AlertDialogDescription>
        </AlertDialogHeader>
        <label className="text-xs font-medium">Contact name (optional)
          <input value={name} onChange={(event) => onNameChange(event.target.value)} maxLength={200} className="mt-1.5 h-10 w-full rounded-xl border border-border/70 bg-background px-3 text-sm" />
        </label>
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        {error && reconnectUrl ? <a href={reconnectUrl} target="_blank" rel="noreferrer" className="text-xs underline">{authorizationLabel || "Reconnect calendar in a new tab"}</a> : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy} onClick={onClose}>Cancel</AlertDialogCancel>
          <Button type="button" disabled={busy} onClick={onConfirm}>{busy ? "Creating…" : "Create contact"}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}