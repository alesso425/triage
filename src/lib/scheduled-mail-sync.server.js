import { visitorClientForStoredId } from "@/lib/visitor.server";
import { runSync } from "@/lib/mail-core.server";
import { runForEachVisitor } from "@/lib/scheduled-visitors";

function pageItems(page) {
  return page?.items ?? (Array.isArray(page) ? page : []);
}

async function completeSetups(base44) {
  const setups = [];
  const pageSize = 500;
  for (let skip = 0; ; skip += pageSize) {
    const page = await base44.asServiceRole.entities.TriageSetup.filter(
      { setup_complete: true },
      "-created_date",
      pageSize,
      skip
    );
    const items = pageItems(page);
    setups.push(...items);
    if (items.length < pageSize) return setups;
  }
}

export async function runScheduledMailboxSync(base44, pushSubject, appOrigin) {
  const setups = await completeSetups(base44);
  return runForEachVisitor(setups, (setup) =>
    runSync(visitorClientForStoredId(base44, setup.visitor_id), pushSubject, undefined, appOrigin)
  );
}
