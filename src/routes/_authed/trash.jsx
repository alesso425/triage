import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import TrashRow from "@/components/trash/TrashRow";
import { getTrash, restoreTrashedMessage } from "@/lib/server-fns";

export const Route = createFileRoute("/_authed/trash")({
  component: TrashPage,
  head: () => ({ meta: [{ title: "Trash — Triage" }] }),
});

function TrashPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");

  const load = () => getTrash().then((result) => setItems(result.items ?? []));

  useEffect(() => {
    let active = true;
    load()
      .catch((err) => {
        if (active) setError(err?.message || "Trash couldn’t be read.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const restore = async (item) => {
    setBusyId(item.id);
    setError("");
    try {
      await restoreTrashedMessage({ data: { id: item.id } });
      await load();
    } catch (err) {
      setError(err?.message || "That message couldn’t be put back.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="font-display text-[42px] leading-none tracking-tight md:text-[52px]">
        Trash
      </h1>
      <p className="mt-3 text-sm text-muted-foreground">
        The last 15 messages you deleted, newest first. Put one back and it returns to your inbox,
        in Triage and in your mailbox.
      </p>

      {error ? (
        <p className="mt-6 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {loading ? (
        <p className="mt-16 text-center text-sm text-muted-foreground">Reading Trash…</p>
      ) : null}

      {!loading && items.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-border py-14 text-center">
          <p className="font-display text-2xl">Nothing in Trash.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Anything you delete lands here first, ready to be put back.
          </p>
        </div>
      ) : null}

      {items.length > 0 ? (
        <section className="mt-10">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-sm font-medium tracking-tight">Deleted messages</h2>
            <span className="font-mono text-[11px] text-muted-foreground">{items.length}</span>
          </div>
          <ul className="mt-3 border-t border-border/60">
            {items.map((item) => (
              <TrashRow
                key={item.id}
                item={item}
                busy={busyId === item.id}
                onRestore={restore}
              />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}