import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const LABELS = { gmail: "Gmail", outlook: "Outlook", aol: "AOL", yahoo: "Yahoo", imap: "Other IMAP" };
const HOSTS = {
  aol: "imap.aol.com:993",
  yahoo: "imap.mail.yahoo.com:993",
  imap: "your provider’s IMAP host",
};

export default function ConnectDialog({ prompt, onClose }) {
  const label = prompt ? LABELS[prompt.source] || prompt.source : "";
  const approval = prompt?.kind === "approval";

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
            {approval ? `Connect ${label}` : `${label} needs IMAP`}
          </DialogTitle>
          <DialogDescription className="text-sm leading-relaxed text-muted-foreground">
            {approval
              ? `${label} is linked through your Base44 account, not from inside this page. Ask in your Base44 chat to connect ${label}, approve the provider screen, then reload this page.`
              : `Triage reads Gmail and Outlook today. A ${label} mailbox (${HOSTS[prompt?.source] || ""} with an app password) can be added once IMAP support arrives.`}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button onClick={onClose}>Got it</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}