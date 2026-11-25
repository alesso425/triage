import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export default function RulePromptDialog({ prompt, busy, onClose, onCreate }) {
  return (
    <Dialog
      open={!!prompt}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl font-normal leading-tight">
            Make this automatic?
          </DialogTitle>
          <DialogDescription className="text-sm leading-relaxed text-muted-foreground">
            {prompt
              ? `A new rule will file future mail from ${prompt.sender} into ${prompt.folder} as it arrives.`
              : ""}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Not now
          </Button>
          <Button onClick={onCreate} disabled={busy}>
            {busy ? "Saving…" : "Create rule"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}