// Records that belong to one visitor's mailboxes. Every read, create and
// delete on these is narrowed to the visitor who owns them.
const SCOPED = new Set([
  "MailMessage",
  "MailFolder",
  "FolderRule",
  "MailTrash",
  "MailDraft",
  "MailBackfill",
  "MailAccount",
  "MailAttachment",
  "MailCredential",
  "MailOAuthToken",
  "CalendarOAuthToken",
  "TriageSetup",
  "PushSubscription",
  "MailWebhookSubscription",
  "UnsubscribeSuggestion",
]);


function withVisitor(query, visitorId) {
  const base = query && typeof query === "object" ? query : {};
  return Object.keys(base).length
    ? { $and: [base, { visitor_id: visitorId }] }
    : { visitor_id: visitorId };
}

function scopedEntity(entity, visitorId) {
  const get = async (id) => {
    const result = await entity.filter(withVisitor({ id }, visitorId), { limit: 1 });
    const record = Array.isArray(result) ? result[0] : result?.items?.[0];
    if (!record) throw Object.assign(new Error("Not found"), { status: 404 });
    return record;
  };
  const safePatch = (data) => {
    if (JSON.stringify(data).includes("visitor_id")) throw new Error("Cannot change ownership");
    return data;
  };
  const update = async (id, data) => {
    safePatch(data);
    const result = await entity.updateMany({ id, visitor_id: visitorId }, { $set: data });
    if (result.updated !== 1) throw Object.assign(new Error("Not found"), { status: 404 });
    return get(id);
  };
  return {
    filter: (query, ...rest) => entity.filter(withVisitor(query, visitorId), ...rest),
    count: (query) => entity.count(withVisitor(query, visitorId)),
    aggregate: (params = {}) =>
      entity.aggregate({ ...params, query: withVisitor(params.query, visitorId) }),
    list: (sortOrOptions, ...rest) => {
      if (sortOrOptions && typeof sortOrOptions === "object") {
        return entity.filter({ visitor_id: visitorId }, sortOrOptions);
      }
      return entity.filter({ visitor_id: visitorId }, sortOrOptions, ...rest);
    },
    create: (data) => entity.create({ ...data, visitor_id: visitorId }),
    bulkCreate: (rows) => entity.bulkCreate(rows.map((row) => ({ ...row, visitor_id: visitorId }))),
    get,
    update,
    bulkUpdate: (rows) => Promise.all(rows.map(({ id, ...data }) => update(id, data))),
    updateMany: (query, patch) => entity.updateMany(withVisitor(query, visitorId), safePatch(patch)),
    delete: async (id) => {
      const result = await entity.deleteMany({ id, visitor_id: visitorId });
      if (result.deleted !== 1) throw Object.assign(new Error("Not found"), { status: 404 });
      return result;
    },
    deleteMany: (query) => entity.deleteMany(withVisitor(query, visitorId)),
  };
}

// A Base44 client whose entity access only ever sees the visitor's own records,
// so the mail code below needs no knowledge of visitors at all.
export function visitorClientForStoredId(base44, visitorId) {
  if (typeof visitorId !== "string" || !/^user:[A-Za-z0-9:_-]{1,200}$/.test(visitorId)) {
    throw new Error("A valid stored visitor identity is required.");
  }
  const scopeEntities = (entities) => {
    const cache = new Map();
    return new Proxy(entities, {
      get(target, prop) {
        if (typeof prop !== "string" || !SCOPED.has(prop)) return target[prop];
        if (!cache.has(prop)) cache.set(prop, scopedEntity(target[prop], visitorId));
        return cache.get(prop);
      },
    });
  };

  const scopeClient = (client) =>
    new Proxy(client, {
      get(target, prop) {
        if (prop === "entities") return scopeEntities(target.entities);
        const value = target[prop];
        if (prop === "asServiceRole" && value) return scopeClient(value);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });

  return scopeClient(base44);
}

export function visitorClient(base44) {
  if (!base44.authenticatedOwnerId) throw new Error("Authenticated owner required");
  return visitorClientForStoredId(base44, `user:${base44.authenticatedOwnerId}`);
}