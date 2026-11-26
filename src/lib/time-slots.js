// The five-minute grid the scheduled runs check against, and the labels both
// time pickers show.

export function labelFor(value) {
  const [hour, minute] = String(value).split(":").map(Number);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return value;
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

export function timeSlots(startHour, endHour, endMinute = 55) {
  const slots = [];
  for (let minutes = startHour * 60; minutes <= endHour * 60 + endMinute; minutes += 5) {
    const hour = Math.floor(minutes / 60);
    const minute = minutes % 60;
    const value = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    slots.push({ value, label: labelFor(value) });
  }
  return slots;
}

// A saved time that isn't on the grid still shows as the chosen one.
export function optionsFor(slots, time) {
  return slots.some((slot) => slot.value === time)
    ? slots
    : [{ value: time, label: labelFor(time) }, ...slots];
}