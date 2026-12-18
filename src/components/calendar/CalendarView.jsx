import CalendarAgendaView from "@/components/calendar/CalendarAgendaView";
import CalendarMonthView from "@/components/calendar/CalendarMonthView";
import CalendarScheduleView from "@/components/calendar/CalendarScheduleView";

export default function CalendarView(props) {
  if (props.view === "month") return <CalendarMonthView {...props} />;
  if (props.view === "agenda") return <CalendarAgendaView {...props} />;
  return <CalendarScheduleView {...props} />;
}