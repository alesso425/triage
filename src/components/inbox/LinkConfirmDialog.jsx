import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export default function LinkConfirmDialog({ href, onClose }) {
  const open = Boolean(href);

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <AlertDialogContent className="max-w-md border-border/70">
        <AlertDialogHeader>
          <AlertDialogTitle className="font-display text-xl font-normal tracking-tight">
            Leave Triage?
          </AlertDialogTitle>
          <AlertDialogDescription className="text-[13px] leading-relaxed">
            This opens a website outside the app.
            <span className="mt-2 block break-all rounded-lg border border-border/70 bg-card px-3 py-2 font-mono text-[11px] text-foreground/80">
              {href}
            </span>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="rounded-full">Stay here</AlertDialogCancel>
          <AlertDialogAction
            className="rounded-full"
            onClick={() => {
              if (href) window.open(href, "_blank", "noopener,noreferrer");
              onClose();
            }}
          >
            Open website
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}