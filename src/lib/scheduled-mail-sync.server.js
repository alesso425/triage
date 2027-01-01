import { visitorClientForStoredId } from "@/lib/visitor.server";
import { runSync } from "@/lib/mail-core.server";
import { runForEachVisitor } from "@/lib/scheduled-visitors";

function pageItems(page) {
  return page?.items ?? (Array.isArray(page) ? page : []);
}

async function completeSetups(base44) {
  const setups = [];
  const pageSize = 500;
  let cursor;
  for (;;) {
    // A cursor carries on from the last record read, so the walk doesn't count
    // past every earlier setup again and a setup saved mid-walk isn't skipped.
    const page = await base44.asServiceRole.entities.TriageSetup.filter(
      { setup_complete: true },
      { sort: "-created_date", limit: pageSize, ...(cursor ? { cursor } : {}) }
    );
    const items = pageItems(page);
    setups.push(...items);
    if (!page?.has_more || !page?.next_cursor) return setups;
    cursor = page.next_cursor;
  }
}

export async function runScheduledMailboxSync(base44, pushSubject, appOrigin) {
  const setups = await completeSetups(base44);
  return runForEachVisitor(setups, (setup) =>
    runSync(visitorClientForStoredId(base44, setup.visitor_id), pushSubject, undefined, appOrigin)
  );
}