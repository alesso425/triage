import { useRef } from "react";
import { Loader2, Paperclip, X } from "lucide-react";

export default function ReplyAttachments({ files, busy, onAttach, onRemove }) {
  const input = useRef(null);

  return (
    <div>
      <input
        ref={input}
        type="file"
        multiple
        className="hidden"
        onChange={(event) => {
          onAttach(event.target.files);
          event.target.value = "";
        }}
      />
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={busy || files.length >= 5}
        className="inline-flex items-center gap-1.5 rounded-full border border-border/80 px-3 py-1.5 text-[11px] text-muted-foreground transition-colors duration-200 hover:border-foreground/30 hover:text-foreground disabled:opacity-50"
      >
        {busy ? (
          <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />
        ) : (
          <Paperclip className="h-3 w-3" strokeWidth={2} />
        )}
        {busy ? "Attaching…" : "Attach files"}
      </button>

      {files.length ? (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {files.map((file) => (
            <li
              key={file.file_uri}
              className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-2.5 py-1 text-[11px] text-foreground/80"
            >
              <span className="max-w-[180px] truncate">{file.name}</span>
              <button
                type="button"
                onClick={() => onRemove(file.file_uri)}
                aria-label={`Remove ${file.name}`}
                className="text-muted-foreground transition-colors hover:text-foreground"
              >
                <X className="h-3 w-3" strokeWidth={2.25} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}