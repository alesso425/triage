// `Response.redirect()` hands back a response whose headers are frozen, so the
// runtime cannot append the cookies a handler set — the request then fails with
// "Can't modify immutable headers". A plain Response keeps its headers mutable.
export function redirectResponse(location, status = 303) {
  return new Response(null, {
    status,
    headers: { Location: String(location) },
  });
}