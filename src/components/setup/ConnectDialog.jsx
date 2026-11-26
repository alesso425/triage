import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const LABELS = { gmail: "Gmail", outlook: "Outlook" };

export default function ConnectDialog({ prompt, onClose }) {
  const label = prompt ? LABELS[prompt.source] || prompt.source : "";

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
            Connect {label}
          </DialogTitle>
          <DialogDescription className="text-sm leading-relaxed text-muted-foreground">
            {label} is linked through your Base44 account, not from inside this page. Ask in your
            Base44 chat to connect {label}, approve the provider screen, then reload this page.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button onClick={onClose}>Got it</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}