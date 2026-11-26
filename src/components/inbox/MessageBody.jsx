import { useEffect, useRef } from "react";

// The email body, rendered from the already-sanitized HTML. Every link inside it
// is intercepted so it goes through the same confirm-before-opening step.
export default function MessageBody({ html, text, onLink }) {
  const ref = useRef(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;

    const handleClick = (event) => {
      const anchor = event.target.closest?.("a[href]");
      if (!anchor) return;
      event.preventDefault();
      const href = anchor.getAttribute("href");
      if (href && /^https?:\/\//i.test(href)) onLink(href);
    };

    node.addEventListener("click", handleClick);
    return () => node.removeEventListener("click", handleClick);
  }, [onLink, html]);

  if (!html && !text) {
    return (
      <p className="rounded-xl border border-dashed border-border/70 px-4 py-6 text-center text-[12px] text-muted-foreground">
        The message body isn’t available for this email.
      </p>
    );
  }

  if (!html) {
    return (
      <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-foreground/85">
        {text}
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <div
        ref={ref}
        className="mail-body text-[13.5px] leading-relaxed text-foreground/85"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}