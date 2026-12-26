import assert from "node:assert/strict";
import test from "node:test";
import {
  createProviderContact,
  listProviderContactGroups,
  listProviderContacts,
} from "../src/lib/calendar-contact-api.server.js";

function response(data, status = 200) {
  return new Response(data === null ? null : JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("lists Google contact groups across pages and marks read-only system groups", async () => {
  let calls = 0;
  const groups = await listProviderContactGroups("google", "token", async (url, options) => {
    calls += 1;
    const requestUrl = new URL(url);
    assert.equal(options.headers.Authorization, "Bearer token");
    assert.equal(requestUrl.pathname, "/v1/contactGroups");
    assert.equal(requestUrl.searchParams.get("pageSize"), "1000");
    if (calls === 1) {
      assert.equal(requestUrl.searchParams.has("pageToken"), false);
      return response({
        contactGroups: [
          { resourceName: "contactGroups/team", formattedName: "Team", groupType: "USER_CONTACT_GROUP" },
          { resourceName: "contactGroups/myContacts", name: "myContacts", groupType: "SYSTEM_CONTACT_GROUP" },
          { resourceName: "contactGroups/friends", name: "Friends", groupType: "SYSTEM_CONTACT_GROUP" },
        ],
        nextPageToken: "group-page-2",
      });
    }
    assert.equal(requestUrl.searchParams.get("pageToken"), "group-page-2");
    return response({ contactGroups: [
      { resourceName: "contactGroups/starred", name: "starred", groupType: "SYSTEM_CONTACT_GROUP" },
    ] });
  });

  assert.deepEqual(groups, [
    { id: "contactGroups/team", name: "Team", canCreate: true, isDefault: false },
    { id: "contactGroups/myContacts", name: "Contacts", canCreate: true, isDefault: true },
    { id: "contactGroups/friends", name: "Friends", canCreate: false, isDefault: false },
    { id: "contactGroups/starred", name: "Starred", canCreate: true, isDefault: false },
  ]);
  assert.equal(calls, 2);
});

test("lists Google contacts across pages and filters by selected group membership", async () => {
  let calls = 0;
  const contacts = await listProviderContacts("google", "token", "contactGroups/team", async (url) => {
    calls += 1;
    const requestUrl = new URL(url);
    assert.equal(requestUrl.pathname, "/v1/people/me/connections");
    assert.equal(requestUrl.searchParams.get("personFields"), "names,emailAddresses,memberships");
    if (calls === 1) {
      return response({
        connections: [{
          resourceName: "people/other",
          names: [{ displayName: "Other Person" }],
          emailAddresses: [{ value: "other@example.com" }],
          memberships: [{ contactGroupMembership: { contactGroupResourceName: "contactGroups/other" } }],
        }],
        nextPageToken: "contacts-page-2",
      });
    }
    assert.equal(requestUrl.searchParams.get("pageToken"), "contacts-page-2");
    return response({
      connections: [{
        resourceName: "people/team",
        names: [{ displayName: "Team Person" }],
        emailAddresses: [{ value: "team@example.com" }, { value: "team.alt@example.com" }],
        memberships: [{ contactGroupMembership: { contactGroupResourceName: "contactGroups/team" } }],
      }],
    });
  });

  assert.deepEqual(contacts, [
    { id: "people/team", name: "Team Person", email: "team@example.com", groupIds: ["contactGroups/team"] },
    { id: "people/team", name: "Team Person", email: "team.alt@example.com", groupIds: ["contactGroups/team"] },
  ]);
  assert.equal(calls, 2);
});

test("creates a Google contact and adds it to the selected writable group", async () => {
  const requests = [];
  const contact = await createProviderContact("google", "token", {
    email: "new@example.com",
    name: "New Person",
    groupId: "contactGroups/team",
  }, async (url, options) => {
    requests.push({ url: new URL(url), options });
    if (requests.length === 1) {
      return response({
        resourceName: "people/new-person",
        names: [{ displayName: "New Person" }],
        emailAddresses: [{ value: "new@example.com" }],
      });
    }
    return response({ notFoundResourceNames: [] });
  });

  assert.equal(requests[0].url.pathname, "/v1/people:createContact");
  assert.equal(requests[0].options.method, "POST");
  assert.deepEqual(JSON.parse(requests[0].options.body), {
    names: [{ givenName: "New", familyName: "Person" }],
    emailAddresses: [{ value: "new@example.com" }],
  });
  assert.equal(requests[1].url.pathname, "/v1/contactGroups/team/members:modify");
  assert.deepEqual(JSON.parse(requests[1].options.body), {
    resourceNamesToAdd: ["people/new-person"],
  });
  assert.deepEqual(contact, {
    id: "people/new-person",
    name: "New Person",
    email: "new@example.com",
    groupIds: ["contactGroups/team"],
  });
});

test("reports when Google creates a contact but cannot assign the selected group", async () => {
  let calls = 0;
  await assert.rejects(
    createProviderContact("google", "token", {
      email: "new@example.com",
      name: "New Person",
      groupId: "contactGroups/team",
    }, async () => {
      calls += 1;
      return calls === 1
        ? response({ resourceName: "people/new-person", emailAddresses: [{ value: "new@example.com" }] })
        : response({ notFoundResourceNames: ["people/new-person"] });
    }),
    /contact was created, but Google could not add it to the selected group/i
  );
  assert.equal(calls, 2);
});

test("lists Outlook contact folders and their contacts with Graph pagination", async () => {
  let folderCalls = 0;
  const groups = await listProviderContactGroups("outlook", "token", async (url) => {
    folderCalls += 1;
    const requestUrl = new URL(url);
    assert.equal(requestUrl.pathname, "/v1.0/me/contactFolders");
    if (folderCalls === 1) {
      return response({
        value: [{ id: "folder-one", displayName: "Work" }],
        "@odata.nextLink": "https://graph.microsoft.com/v1.0/me/contactFolders?$skiptoken=folders-2",
      });
    }
    return response({ value: [{ id: "folder-two", displayName: "Family" }] });
  });

  assert.deepEqual(groups, [
    { id: "default", name: "Contacts", canCreate: true, isDefault: true },
    { id: "folder-one", name: "Work", canCreate: true, isDefault: false },
    { id: "folder-two", name: "Family", canCreate: true, isDefault: false },
  ]);
  assert.equal(folderCalls, 2);

  let contactCalls = 0;
  const contactUrls = [];
  const contacts = await listProviderContacts("outlook", "token", "folder-one", async (url) => {
    contactCalls += 1;
    const requestUrl = new URL(url);
    contactUrls.push(requestUrl);
    if (contactCalls === 1) {
      return response({
        value: [{
          id: "graph-contact-1",
          displayName: "Work Contact",
          emailAddresses: [{ address: "work@example.com" }],
        }],
        "@odata.nextLink": "https://graph.microsoft.com/v1.0/me/contactFolders/folder-one/contacts?$skiptoken=contacts-2",
      });
    }
    return response({ value: [{
      id: "graph-contact-2",
      displayName: "Second Work Contact",
      emailAddresses: [{ address: "second@example.com" }],
    }] });
  });

  assert.deepEqual(contacts, [
    { id: "graph-contact-1", name: "Work Contact", email: "work@example.com", groupIds: ["folder-one"] },
    { id: "graph-contact-2", name: "Second Work Contact", email: "second@example.com", groupIds: ["folder-one"] },
  ]);
  assert.equal(contactCalls, 2);
  assert.ok(contactUrls.every((url) => url.pathname === "/v1.0/me/contactFolders/folder-one/contacts"));
  assert.equal(contactUrls[0].searchParams.get("$select"), "id,displayName,givenName,surname,emailAddresses,parentFolderId");
});

test("rejects an untrusted Graph pagination URL", async () => {
  await assert.rejects(
    listProviderContactGroups("outlook", "token", async () => response({
      value: [],
      "@odata.nextLink": "https://attacker.example/v1.0/me/contactFolders",
    })),
    /invalid page link/i
  );
});

test("creates an Outlook contact in the selected contact folder", async () => {
  let request;
  const contact = await createProviderContact("outlook", "token", {
    email: "new@example.com",
    name: "New Person",
    groupId: "folder-one",
  }, async (url, options) => {
    request = { url: new URL(url), options };
    return response({
      id: "graph-contact-new",
      displayName: "New Person",
      givenName: "New",
      surname: "Person",
      emailAddresses: [{ address: "new@example.com", name: "New Person" }],
    });
  });

  assert.equal(request.url.pathname, "/v1.0/me/contactFolders/folder-one/contacts");
  assert.equal(request.options.method, "POST");
  assert.deepEqual(JSON.parse(request.options.body), {
    displayName: "New Person",
    givenName: "New",
    surname: "Person",
    emailAddresses: [{ address: "new@example.com", name: "New Person" }],
  });
  assert.deepEqual(contact, {
    id: "graph-contact-new",
    name: "New Person",
    email: "new@example.com",
    groupIds: ["folder-one"],
  });
});