export async function runForEachVisitor(setups, runVisitor) {
  const results = [];
  const failures = [];

  for (const setup of setups) {
    const visitorId = setup.visitor_id;
    if (!visitorId) {
      failures.push({ visitor_id: "", error: "Mailbox setup has no visitor identity." });
      continue;
    }

    try {
      const result = await runVisitor(setup);
      results.push({ visitor_id: visitorId, ...result });
      for (const error of result.errors || []) {
        failures.push({ visitor_id: visitorId, ...error });
      }
    } catch (error) {
      failures.push({
        visitor_id: visitorId,
        error: error?.message || "Scheduled mailbox sync failed.",
      });
    }
  }

  return { results, failures };
}
