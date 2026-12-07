/**
 * Dates and times as Indian users read them ("en-IN"). Instants are shown in
 * India time; a calendar date (a Report date) is shown as is.
 */

const date = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

const dateTime = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});

const calendarDate = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** An instant's date in India time: "5 Jan 2027". */
export function formatDate(iso: string): string {
  return date.format(new Date(iso));
}

/** An instant in India time: "7 Dec 2026, 10:00 am". */
export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso));
}

/** A calendar date ("2026-02-14") as a time: UTC midnight, so no time zone shifts the day. */
export function reportDateTime(day: string): number {
  return Date.parse(`${day}T00:00:00Z`);
}

/** A calendar date, no time zone shift: "2026-02-14" -> "14 Feb 2026". */
export function formatReportDate(day: string): string {
  return calendarDate.format(reportDateTime(day));
}

const calendarMonth = new Intl.DateTimeFormat("en-IN", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** A calendar date's month, for chart axes: "2026-02-14" -> "Feb 2026". */
export function formatReportMonth(day: string): string {
  return calendarMonth.format(reportDateTime(day));
}
