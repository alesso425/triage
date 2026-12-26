const GOOGLE_PEOPLE_API = "https://people.googleapis.com/v1";
const MICROSOFT_GRAPH_API = "https://graph.microsoft.com/v1.0";
const MICROSOFT_GRAPH_ORIGIN = "https://graph.microsoft.com";
const GOOGLE_DEFAULT_GROUP = "contactGroups/myContacts";
const GOOGLE_WRITABLE_SYSTEM_GROUPS = new Set([GOOGLE_DEFAULT_GROUP, "contactGroups/starred"]);
const GRAPH_CONTACT_FIELDS = "id,displayName,givenName,surname,emailAddresses,parentFolderId";

async function requestJson(fetcher, url, accessToken, options = {}) {
  let response;
  try {
    response = await fetcher(url, {
      ...options,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {}),
      },
    });
  } catch {
    throw new Error("The contact provider could not be reached. Try again.");
  }

  if (!response.ok) {
    throw Object.assign(new Error(`Contact request failed (${response.status}).`), {
      status: response.status,
    });
  }
  if (response.status === 204) return null;

  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("The contact provider returned an invalid response.");
  }
}

function safeGraphNextLink(value) {
  const url = new URL(value);
  if (url.origin !== MICROSOFT_GRAPH_ORIGIN || !url.pathname.startsWith("/v1.0/")) {
    throw new Error("The contact provider returned an invalid page link.");
  }
  return url.toString();
}

function collectGooglePages(nextPageToken, pageTokens, url) {
  if (!nextPageToken) return false;
  if (pageTokens.has(nextPageToken)) throw new Error("The contact provider returned an invalid page token.");
  pageTokens.add(nextPageToken);
  url.searchParams.set("pageToken", nextPageToken);
  return true;
}

function uniqueContacts(contacts) {
  const byEmail = new Map();
  for (const contact of contacts) {
    const key = contact.email.toLowerCase();
    const current = byEmail.get(key);
    if (!current) {
      byEmail.set(key, contact);
      continue;
    }
    current.groupIds = [...new Set([...current.groupIds, ...contact.groupIds])];
    if (!current.name && contact.name) current.name = contact.name;
  }
  return [...byEmail.values()];
}

function normalizeGoogleGroup(group) {
  const id = String(group.resourceName || "");
  if (!id.startsWith("contactGroups/")) return null;
  const isDefault = id === GOOGLE_DEFAULT_GROUP;
  const canCreate = group.groupType === "USER_CONTACT_GROUP" || GOOGLE_WRITABLE_SYSTEM_GROUPS.has(id);
  const name = isDefault
    ? "Contacts"
    : id === "contactGroups/starred"
      ? "Starred"
      : group.formattedName || group.name || "Contact group";
  return { id, name, canCreate, isDefault };
}

async function listGoogleContactGroups(accessToken, fetcher) {
  const groups = [];
  const pageTokens = new Set();
  let nextPageToken = "";
  let pageCount = 0;
  do {
    if (pageCount >= 100) throw new Error("The contact list is too large to load completely.");
    pageCount += 1;
    const url = new URL(`${GOOGLE_PEOPLE_API}/contactGroups`);
    url.searchParams.set("pageSize", "1000");
    url.searchParams.set("groupFields", "resourceName,name,formattedName,groupType,memberCount");
    if (nextPageToken) url.searchParams.set("pageToken", nextPageToken);
    const data = await requestJson(fetcher, url, accessToken);
    groups.push(...(data?.contactGroups || []).map(normalizeGoogleGroup).filter(Boolean));
    nextPageToken = data?.nextPageToken || "";
    if (nextPageToken && !collectGooglePages(nextPageToken, pageTokens, url)) break;
  } while (nextPageToken);

  if (!groups.some((group) => group.id === GOOGLE_DEFAULT_GROUP)) {
    groups.unshift({ id: GOOGLE_DEFAULT_GROUP, name: "Contacts", canCreate: true, isDefault: true });
  }
  return groups;
}

function googleMemberships(person) {
  return [...new Set((person.memberships || [])
    .map((membership) => membership.contactGroupMembership?.contactGroupResourceName
      || membership.contactGroupMembership?.contactGroupId
      || "")
    .filter((name) => name.startsWith("contactGroups/")))];
}

function normalizeGooglePerson(person) {
  const names = person.names || [];
  const name = names.find((entry) => entry.metadata?.primary)?.displayName
    || names[0]?.displayName
    || "";
  const groupIds = googleMemberships(person);
  return (person.emailAddresses || [])
    .map((entry) => String(entry.value || "").trim().toLowerCase())
    .filter(Boolean)
    .map((email) => ({ id: person.resourceName || email, name, email, groupIds }));
}

async function listGoogleContacts(accessToken, groupId, fetcher) {
  const contacts = [];
  const pageTokens = new Set();
  let nextPageToken = "";
  let pageCount = 0;
  do {
    if (pageCount >= 100) throw new Error("The contact list is too large to load completely.");
    pageCount += 1;
    const url = new URL(`${GOOGLE_PEOPLE_API}/people/me/connections`);
    url.searchParams.set("pageSize", "1000");
    url.searchParams.set("personFields", "names,emailAddresses,memberships");
    if (nextPageToken) url.searchParams.set("pageToken", nextPageToken);
    const data = await requestJson(fetcher, url, accessToken);
    contacts.push(...(data?.connections || []).flatMap(normalizeGooglePerson));
    nextPageToken = data?.nextPageToken || "";
    if (nextPageToken && !collectGooglePages(nextPageToken, pageTokens, url)) break;
  } while (nextPageToken);

  return uniqueContacts(contacts).filter((contact) => !groupId || contact.groupIds.includes(groupId));
}

async function listGraphPages(url, accessToken, fetcher) {
  const items = [];
  const seenLinks = new Set();
  let nextUrl = url;
  for (let page = 0; nextUrl; page += 1) {
    if (page >= 100) throw new Error("The contact list is too large to load completely.");
    const data = await requestJson(fetcher, nextUrl, accessToken);
    items.push(...(data?.value || []));
    const link = data?.["@odata.nextLink"];
    if (!link) break;
    nextUrl = safeGraphNextLink(link);
    if (seenLinks.has(nextUrl)) throw new Error("The contact provider returned an invalid page link.");
    seenLinks.add(nextUrl);
  }
  return items;
}

async function listGraphContactFolders(accessToken, fetcher) {
  const url = new URL(`${MICROSOFT_GRAPH_API}/me/contactFolders`);
  url.searchParams.set("$select", "id,displayName,parentFolderId");
  url.searchParams.set("$top", "100");
  const folders = await listGraphPages(url, accessToken, fetcher);
  return folders
    .filter((folder) => folder.id)
    .map((folder) => ({
      id: String(folder.id),
      name: String(folder.displayName || "Contact folder"),
      canCreate: true,
      isDefault: false,
    }));
}

async function listGraphContactGroups(accessToken, fetcher) {
  return [
    { id: "default", name: "Contacts", canCreate: true, isDefault: true },
    ...await listGraphContactFolders(accessToken, fetcher),
  ];
}

function graphContactPath(groupId) {
  return groupId && groupId !== "default"
    ? `/me/contactFolders/${encodeURIComponent(groupId)}/contacts`
    : "/me/contacts";
}

function normalizeGraphContact(contact, groupId) {
  const name = contact.displayName
    || [contact.givenName, contact.surname].filter(Boolean).join(" ")
    || "";
  return (contact.emailAddresses || [])
    .map((entry) => String(entry.address || "").trim().toLowerCase())
    .filter(Boolean)
    .map((email) => ({
      id: String(contact.id || email),
      name,
      email,
      groupIds: [groupId || "default"],
    }));
}

async function listGraphContactsInGroup(accessToken, groupId, fetcher) {
  const url = new URL(`${MICROSOFT_GRAPH_API}${graphContactPath(groupId)}`);
  url.searchParams.set("$select", GRAPH_CONTACT_FIELDS);
  url.searchParams.set("$top", "100");
  const contacts = await listGraphPages(url, accessToken, fetcher);
  return contacts.flatMap((contact) => normalizeGraphContact(contact, groupId));
}

async function listGraphContacts(accessToken, groupId, fetcher) {
  if (groupId) return uniqueContacts(await listGraphContactsInGroup(accessToken, groupId, fetcher));
  const groups = await listGraphContactGroups(accessToken, fetcher);
  const contacts = [];
  for (const group of groups) {
    contacts.push(...await listGraphContactsInGroup(accessToken, group.id, fetcher));
  }
  return uniqueContacts(contacts);
}

function requireProvider(provider) {
  if (provider !== "google" && provider !== "outlook") {
    throw new Error("Unsupported calendar contact provider.");
  }
}

export async function listProviderContactGroups(provider, accessToken, fetcher = fetch) {
  requireProvider(provider);
  if (provider === "google") return listGoogleContactGroups(accessToken, fetcher);
  return listGraphContactGroups(accessToken, fetcher);
}

export async function listProviderContacts(provider, accessToken, groupId = "", fetcher = fetch) {
  requireProvider(provider);
  if (provider === "google") return listGoogleContacts(accessToken, groupId, fetcher);
  return listGraphContacts(accessToken, groupId, fetcher);
}

function splitName(value) {
  const parts = String(value || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return {};
  return {
    givenName: parts.shift(),
    ...(parts.length ? { familyName: parts.join(" ") } : {}),
  };
}

function googleResourcePath(resourceName, resourceType) {
  const parts = String(resourceName || "").split("/");
  if (parts.length !== 2 || parts[0] !== resourceType || !parts[1]) {
    throw new Error("Choose a valid provider contact group.");
  }
  return parts.map(encodeURIComponent).join("/");
}

async function createGoogleContact(accessToken, contact, fetcher) {
  const url = new URL(`${GOOGLE_PEOPLE_API}/people:createContact`);
  url.searchParams.set("personFields", "names,emailAddresses,memberships");
  const name = splitName(contact.name);
  const created = await requestJson(fetcher, url, accessToken, {
    method: "POST",
    body: JSON.stringify({
      ...(name.givenName ? { names: [name] } : {}),
      emailAddresses: [{ value: contact.email }],
    }),
  });
  if (!created?.resourceName) throw new Error("Google did not return the created contact.");

  const groupIds = contact.groupId ? [contact.groupId] : [];
  if (contact.groupId && contact.groupId !== GOOGLE_DEFAULT_GROUP) {
    const groupPath = googleResourcePath(contact.groupId, "contactGroups");
    const personPath = googleResourcePath(created.resourceName, "people");
    const membership = await requestJson(fetcher, `${GOOGLE_PEOPLE_API}/${groupPath}/members:modify`, accessToken, {
      method: "POST",
      body: JSON.stringify({ resourceNamesToAdd: [personPath] }),
    });
    if (membership?.notFoundResourceNames?.length) {
      throw new Error("The contact was created, but Google could not add it to the selected group.");
    }
  }

  return {
    id: created.resourceName,
    name: created.names?.[0]?.displayName || contact.name || "",
    email: contact.email.toLowerCase(),
    groupIds,
  };
}

async function createGraphContact(accessToken, contact, fetcher) {
  const name = splitName(contact.name);
  const displayName = String(contact.name || "").trim();
  const graphName = {
    ...(name.givenName ? { givenName: name.givenName } : {}),
    ...(name.familyName ? { surname: name.familyName } : {}),
  };
  const url = `${MICROSOFT_GRAPH_API}${graphContactPath(contact.groupId)}`;
  const created = await requestJson(fetcher, url, accessToken, {
    method: "POST",
    body: JSON.stringify({
      ...(displayName ? { displayName, ...graphName } : {}),
      emailAddresses: [{ address: contact.email, ...(displayName ? { name: displayName } : {}) }],
    }),
  });
  if (!created?.id) throw new Error("Outlook did not return the created contact.");
  return {
    id: String(created.id),
    name: created.displayName || displayName,
    email: contact.email.toLowerCase(),
    groupIds: [contact.groupId || "default"],
  };
}

export async function createProviderContact(provider, accessToken, contact, fetcher = fetch) {
  requireProvider(provider);
  if (!contact?.email) throw new Error("Enter a valid contact email address.");
  return provider === "google"
    ? createGoogleContact(accessToken, contact, fetcher)
    : createGraphContact(accessToken, contact, fetcher);
}