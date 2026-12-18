import { useEffect, useState } from "react";
import { ExternalLink, ImageOff } from "lucide-react";
import { Image } from "@/components/ui/image";
import { cn } from "@/lib/utils";

function Thumb({ src }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <span className="flex h-full w-full items-center justify-center bg-secondary">
        <ImageOff className="h-4 w-4 text-muted-foreground" strokeWidth={1.5} />
      </span>
    );
  }

  return (
    <Image
      src={src}
      alt=""
      className="h-full w-full object-cover"
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

export default function MessageImages({ images = [], onOpen }) {
  const [externalImagesAllowed, setExternalImagesAllowed] = useState(false);

  useEffect(() => setExternalImagesAllowed(false), [images]);

  return (
    <section>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">Images</h3>
        {images.length ? (
          <span className="font-mono text-[10px] text-muted-foreground">{images.length}</span>
        ) : null}
      </div>

      {images.length === 0 ? (
        <p className="mt-2 text-[12px] text-muted-foreground">
          No banner or ad images in this email.
        </p>
      ) : (
        <>
          {!externalImagesAllowed ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 px-3.5 py-3">
              <p className="text-[12px] leading-relaxed text-muted-foreground">
                Images come from external websites and can reveal that you opened this email.
              </p>
              <button
                type="button"
                onClick={() => setExternalImagesAllowed(true)}
                className="rounded-full border border-border px-3 py-1.5 text-[11px] text-foreground transition-colors hover:border-foreground/30"
              >
                Load images
              </button>
            </div>
          ) : null}
          <ul className="mt-3 divide-y divide-border/60 border-y border-border/60">
          {images.map((image) => {
            const clickable = Boolean(image.href);
            return (
              <li key={image.src}>
                <button
                  type="button"
                  disabled={!clickable}
                  onClick={() => onOpen(image.href)}
                  className={cn(
                    "flex w-full items-center gap-3 py-2.5 text-left transition-colors duration-200",
                    clickable ? "hover:bg-card" : "cursor-default"
                  )}
                >
                  <span className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-border/70 bg-secondary">
                    {externalImagesAllowed ? (
                      <Thumb src={image.src} />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center bg-secondary">
                        <ImageOff className="h-4 w-4 text-muted-foreground" strokeWidth={1.5} />
                      </span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] text-foreground/90">
                      {image.label}
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                      {image.host ? <span className="truncate">{image.host}</span> : <span>No link</span>}
                      {image.size ? <span className="font-mono">{image.size}</span> : null}
                      {clickable ? (
                        <span className="inline-flex items-center gap-1">
                          Opens after confirming
                          <ExternalLink className="h-2.5 w-2.5" strokeWidth={2} />
                        </span>
                      ) : null}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
          </ul>
        </>
      )}
    </section>
  );
}