import { createFileRoute } from "@tanstack/react-router";
import CalendarPage from "@/components/calendar/CalendarPage";

const CALENDAR_ERRORS = [
  "expired",
  "cancelled",
  "invalid_response",
  "not_configured",
  "provider",
  "no_calendars",
  "authorization_failed",
];

export const Route = createFileRoute("/_site/calendar")({
  ssr: false,
  validateSearch: (search) => ({
    connected: search.calendar_connected === "1",
    error: CALENDAR_ERRORS.includes(search.calendar_error) ? search.calendar_error : "",
  }),
  head: () => ({ meta: [{ title: "Calendar — Triage" }] }),
  component: CalendarRoute,
});

function CalendarRoute() {
  return <CalendarPage search={Route.useSearch()} />;
}