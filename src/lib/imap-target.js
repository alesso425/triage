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

function isPublicIpv4(first, second) {
  if (first === 0 || first === 10 || first === 127) return false;
  if (first === 169 && second === 254) return false;
  if (first === 172 && second >= 16 && second <= 31) return false;
  if (first === 192 && second === 168) return false;
  if (first === 192 && second === 0) return false;
  if (first === 100 && second >= 64 && second <= 127) return false;
  if (first === 198 && (second === 18 || second === 19)) return false;
  if (first >= 224) return false;
  return true;
}

// Whether an address the mailbox hostname resolves to is reachable on the
// public internet — never loopback, a private network, link-local, or a cloud
// metadata endpoint.
export function isPublicIpAddress(value) {
  const address = String(value || "").trim().replace(/^\[|\]$/g, "");
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(address);
  if (v4) {
    const [first, second, third, fourth] = v4.slice(1).map(Number);
    if ([first, second, third, fourth].some((part) => part > 255)) return false;
    return isPublicIpv4(first, second);
  }

  const v6 = address.toLowerCase();
  if (!v6.includes(":")) return false;

  const mapped = /^(?:0*:)*ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(v6);
  if (mapped) return isPublicIpAddress(mapped[1]);

  if (v6 === "::" || v6 === "::1") return false;
  const first = Number.parseInt(v6.split(":")[0] || "0", 16);
  if (!Number.isFinite(first)) return false;
  if ((first & 0xfe00) === 0xfc00) return false; // unique-local
  if ((first & 0xffc0) === 0xfe80) return false; // link-local
  if ((first & 0xff00) === 0xff00) return false; // multicast
  return true;
}

async function resolveAddresses(host) {
  const addresses = [];
  for (const type of ["A", "AAAA"]) {
    const response = await fetch(
      `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`,
      { headers: { accept: "application/dns-json" } }
    );
    if (!response.ok) throw new Error("DNS lookup failed.");
    const data = await response.json();
    for (const answer of data?.Answer ?? []) {
      if (answer.type === 1 || answer.type === 28) addresses.push(String(answer.data));
    }
  }
  return addresses;
}

// A public-looking hostname can still resolve to the app's own network, so the
// address behind it is checked before any connection is attempted. The address
// this returns is the one the socket must open, so the name cannot be pointed
// somewhere else between the check and the connection (DNS rebinding).
export async function resolvePublicAddress(host) {
  let addresses;
  try {
    addresses = await resolveAddresses(host);
  } catch {
    throw new Error("Couldn’t look up that mail server. Check the hostname and try again.");
  }
  if (!addresses.length) {
    throw new Error("That mail server has no public address. Check the hostname and try again.");
  }
  const address = addresses.find((candidate) => isPublicIpAddress(candidate));
  if (!address) {
    throw new Error("That mail server points to a private address, which Triage can’t connect to.");
  }
  return address;
}

export async function assertPublicImapHost(host) {
  await resolvePublicAddress(host);
}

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