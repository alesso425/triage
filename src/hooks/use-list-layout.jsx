import { useCallback, useEffect, useState } from "react";

const PREFIX = "triage:list-layout:";

// Every list keeps its own choice, so switching the inbox to cards leaves Trash
// and the folder pages exactly as they were.
export default function useListLayout(id) {
  const [layout, setLayout] = useState("list");

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(PREFIX + id);
      setLayout(stored === "grid" ? "grid" : "list");
    } catch {
      setLayout("list");
    }
  }, [id]);

  const choose = useCallback(
    (next) => {
      setLayout(next);
      try {
        window.localStorage.setItem(PREFIX + id, next);
      } catch {
        // Blocked storage still leaves the choice working for this visit.
      }
    },
    [id]
  );

  return [layout, choose];
}