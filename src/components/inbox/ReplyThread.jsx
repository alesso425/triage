import { Loader2 } from "lucide-react";
import { simplifiedThread } from "@/lib/mail-text";

function when(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

// The original message, shortened: enough to remember what is being answered.
export default function ReplyThread({ detail, mail, loading }) {
  const from = detail?.from_name || mail?.from_name || mail?.from_email || "Unknown sender";
  const date = when(detail?.date || mail?.received_at);
  const subject = detail?.subject || mail?.subject || "";
  const thread = detail
    ? simplifiedThread(detail, 700)
    : { text: mail?.preview || "", truncated: false };

  return (
    <div className="rounded-xl border border-border/70 bg-secondary/60 px-4 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="truncate text-[12px] text-foreground/85">
          {from}
          {date ? <span className="text-muted-foreground"> · {date}</span> : null}
        </p>
        <span className="shrink-0 text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          Original
        </span>
      </div>
      {subject ? (
        <p className="mt-1 truncate text-[12px] text-muted-foreground">{subject}</p>
      ) : null}
      {loading ? (
        <p className="mt-2 flex items-center gap-2 text-[12px] text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />
          Loading the thread…
        </p>
      ) : (
        <p className="mt-2 max-h-28 overflow-y-auto whitespace-pre-wrap text-[12px] leading-relaxed text-foreground/70">
          {thread.text || "The original message isn’t available."}
          {thread.truncated ? "…" : ""}
        </p>
      )}
    </div>
  );
}