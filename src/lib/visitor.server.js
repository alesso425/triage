import { getCookie } from "@tanstack/react-start/server";

const COOKIE = "fi_visitor";

// Records that belong to one visitor's mailboxes. Every read, create and
// delete on these is narrowed to the visitor who owns them.
const SCOPED = new Set([
  "MailMessage",
  "MailFolder",
  "FolderRule",
  "MailTrash",
  "MailBackfill",
  "MailAccount",
  "MailOAuthToken",
  "TriageSetup",
]);

export function readVisitorId() {
  return getCookie(COOKIE) || "";
}

function withVisitor(query, visitorId) {
  const base = query && typeof query === "object" ? query : {};
  return Object.keys(base).length
    ? { $and: [base, { visitor_id: visitorId }] }
    : { visitor_id: visitorId };
}

function scopedEntity(entity, visitorId) {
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
    get: (id) => entity.get(id),
    update: (id, data) => entity.update(id, data),
    bulkUpdate: (rows) => entity.bulkUpdate(rows),
    updateMany: (query, patch) => entity.updateMany(withVisitor(query, visitorId), patch),
    delete: (id) => entity.delete(id),
    deleteMany: (query) => entity.deleteMany(withVisitor(query, visitorId)),
  };
}

// A Base44 client whose entity access only ever sees the visitor's own records,
// so the mail code below needs no knowledge of visitors at all.
export function visitorClient(base44, visitorId = readVisitorId()) {
  const cache = new Map();

  const scopeEntities = (entities) =>
    new Proxy(entities, {
      get(target, prop) {
        if (typeof prop !== "string" || !SCOPED.has(prop)) return target[prop];
        if (!cache.has(prop)) cache.set(prop, scopedEntity(target[prop], visitorId));
        return cache.get(prop);
      },
    });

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