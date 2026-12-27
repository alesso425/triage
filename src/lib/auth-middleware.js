import { createClientFromRequest } from "@base44/sdk";
import { createMiddleware } from "@tanstack/react-start";
import {
  getCookie,
  getRequest,
  setCookie,
  setResponseStatus,
} from "@tanstack/react-start/server";
import {
  VISITOR_COOKIE,
  VISITOR_COOKIE_OPTIONS,
  VISITOR_UUID_PATTERN,
} from "@/lib/visitor-cookie";
import { loadVisitorSecret } from "@/lib/visitor-token.server";
import { signVisitorToken, verifyVisitorToken } from "@/lib/visitor-token";

function withLocalBase44Headers(request) {
  const appId = import.meta.env.DEV ? import.meta.env.VITE_BASE44_APP_ID : null;
  const apiUrl = import.meta.env.DEV ? import.meta.env.VITE_BASE44_APP_BASE_URL : null;
  if (!appId || !apiUrl) return request;

  const headers = new Headers(request.headers);
  headers.set("Base44-App-Id", appId);
  headers.set("Base44-Api-Url", apiUrl);
  return new Request(request, { headers });
}

// Only a token this server signed, and that hasn't expired, names a workspace.
// Anything else starts a fresh one instead of being trusted as another visitor.
async function getVisitorId(getBase44) {
  const secret = await loadVisitorSecret(getBase44());
  const existing = getCookie(VISITOR_COOKIE);

  if (secret) {
    const verified = existing ? await verifyVisitorToken(existing, secret) : null;
    if (verified) return verified;

    const visitorId = crypto.randomUUID();
    setCookie(VISITOR_COOKIE, await signVisitorToken(visitorId, secret), VISITOR_COOKIE_OPTIONS);
    return visitorId;
  }

  // If the signing key can't be stored, keep the old unsigned identity so mail
  // still works rather than handing out a new workspace on every request.
  if (existing && VISITOR_UUID_PATTERN.test(existing)) return existing;
  const visitorId = crypto.randomUUID();
  setCookie(VISITOR_COOKIE, visitorId, VISITOR_COOKIE_OPTIONS);
  return visitorId;
}

// The platform headers are only needed if a handler calls Base44, so the client
// stays lazy. A random HttpOnly cookie gives each browser an isolated workspace.
const withGetBase44 = async (next, request = getRequest()) => {
  let visitorId = "";
  let client;
  const getBase44 = () => {
    if (client) return client;
    const base44 = createClientFromRequest(withLocalBase44Headers(request));
    client = new Proxy(base44, {
      get(target, prop) {
        if (prop === "authenticatedOwnerId") return `anonymous:${visitorId}`;
        const value = target[prop];
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    return client;
  };

  // The proxy reads `visitorId` when it is used, so resolving it here is safe.
  visitorId = await getVisitorId(getBase44);
  return next({ context: { getBase44, visitorId } });
};

// Server functions carry the visitor cookie so records are scoped to this browser.
export const authMiddleware = createMiddleware({ type: "function" }).server(({ next }) =>
  withGetBase44(next),
);

// Applied to every request by src/start.js, so a server route handler
// (`server.handlers`) receives the same `context.getBase44()` as a server function.
export const base44RequestMiddleware = createMiddleware({ type: "request" }).server(({ next, request }) =>
  withGetBase44(next, request),
);

// Only an auth rejection means "not signed in"; outages and rate limits propagate as themselves.
const currentUser = (context) =>
  context
    .getBase44()
    .auth.me()
    .catch((error) => {
      if (error?.status === 401 || error?.status === 403) return null;
      throw error;
    });

// Neither middleware authenticates anyone. Add this to a server function that
// needs a signed-in caller; it rejects anonymous callers and sets `context.user`:
//   createServerFn().middleware([requireUser]).handler(({ context }) => context.user.id)
export const requireUser = createMiddleware({ type: "function" }).server(async ({ next, context }) => {
  const user = await currentUser(context);
  if (!user?.id || typeof user.id !== "string") {
    setResponseStatus(401);
    throw Object.assign(new Error("Unauthorized"), { status: 401, code: "UNAUTHORIZED" });
  }
  const client = context.getBase44();
  return next({ context: { user, getBase44: () => new Proxy(client, {
    get(target, prop) {
      if (prop === "authenticatedOwnerId") return user.id;
      const value = target[prop];
      return typeof value === "function" ? value.bind(target) : value;
    },
  }) } });
});

// The same for a server route: `server: { middleware: [requireUserRoute], handlers }` answers
// anonymous callers with 401 and sets `context.user`. Only on src/routes/api/* files: a route's
// middleware also runs for every route under it, and page navigations carry no token.
export const requireUserRoute = createMiddleware({ type: "request" }).server(async ({ next, context }) => {
  const user = await currentUser(context);
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  return next({ context: { user } });
});