const LOCAL_SUFFIXES = new Set([
  "example",
  "home",
  "internal",
  "invalid",
  "lan",
  "local",
  "localhost",
  "test",
]);

export function normalizeImapConnectionTarget(hostValue, portValue) {
  const host = typeof hostValue === "string" ? hostValue.trim().toLowerCase() : "";
  const labels = host.split(".");
  const validHostname =
    host.length <= 253 &&
    labels.length >= 2 &&
    labels.every((label) =>
      label.length >= 1 &&
      label.length <= 63 &&
      /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label)
    ) &&
    /^[a-z]{2,63}$/.test(labels[labels.length - 1]);

  if (
    !validHostname ||
    LOCAL_SUFFIXES.has(labels[labels.length - 1]) ||
    (labels[labels.length - 2] === "home" && labels[labels.length - 1] === "arpa")
  ) {
    throw new Error("Enter a public IMAP hostname, not a local name or IP address.");
  }

  if (Number(portValue) !== 993) {
    throw new Error("Only secure IMAP port 993 is supported.");
  }

  return { host, port: 993 };
}