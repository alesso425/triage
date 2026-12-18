import { CALENDAR_PROVIDER_VALUES } from "./calendar-provider.js";

export async function saveCalendarProviderPreference(base44, provider) {
  if (!CALENDAR_PROVIDER_VALUES.includes(provider)) {
    throw new Error("Unsupported calendar provider.");
  }

  const result = await base44.asServiceRole.entities.TriageSetup.filter({}, { limit: 1 });
  const setup = Array.isArray(result) ? result[0] : result?.items?.[0];
  if (setup) {
    return base44.asServiceRole.entities.TriageSetup.update(setup.id, {
      calendar_provider: provider,
    });
  }

  return base44.asServiceRole.entities.TriageSetup.create({
    setup_complete: false,
    folder_count: 0,
    focused_source: "gmail",
    calendar_provider: provider,
  });
}