import { connectionStatusFromError } from "./connection-health.js";

function savedFoldersFor(source, folders) {
  return folders
    .filter((folder) => (folder.source || "outlook") === source)
    .map((folder) => ({
      id: folder.external_id || folder.id,
      name: folder.name,
      count: 0,
    }));
}

export async function buildMailboxSetupAccounts({
  sources,
  folders,
  suggestedFolders = [],
  fetchProviderFolders,
}) {
  const accounts = [];
  for (const entry of sources) {
    const saved = folders.filter((folder) => (folder.source || "outlook") === entry.source);
    let existing = savedFoldersFor(entry.source, folders);
    let error = entry.error || "";
    let connectionStatus = entry.connectionStatus
      || (error ? connectionStatusFromError(new Error(error)) : "connected");

    if (!error) {
      try {
        existing = await fetchProviderFolders(entry);
        connectionStatus = "connected";
      } catch (problem) {
        error = problem?.message || `${entry.label} folders could not be loaded.`;
        connectionStatus = connectionStatusFromError(problem);
      }
    }

    const existingNames = new Set(existing.map((item) => String(item.name || "").toLowerCase()));
    accounts.push({
      source: entry.source,
      label: entry.label,
      email: entry.account?.email || "",
      host: entry.host || "",
      username: entry.username || entry.account?.email || "",
      existing,
      chosen: saved.map((folder) => folder.name),
      suggestions: suggestedFolders.filter((name) => !existingNames.has(name.toLowerCase())),
      connectionStatus,
      error,
    });
  }
  return accounts;
}