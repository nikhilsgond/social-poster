// Lenient date input (Postel's law) and one consistent display format.

const pad = (value: number) => String(value).padStart(2, "0");
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

export function toIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function todayIso(now = new Date()): string {
  return toIsoDate(now);
}

function build(year: number, month: number, day: number): string | null {
  if (year < 100) year += 2000;
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return toIsoDate(date);
}

/**
 * Parse what people type into a YYYY-MM-DD string, or null.
 * Accepts: 2026-12-07, 2026/12/7, 7/12/2026 or 12/7/2026 (order from `dayFirst`),
 * 7 Dec 2026, Dec 7 2026, 7 December, today, tomorrow, yesterday, +3 / -2 (days from today).
 */
export function parseDateInput(input: string, options: { now?: Date; dayFirst?: boolean } = {}): string | null {
  const now = options.now ?? new Date();
  const dayFirst = options.dayFirst ?? true;
  const text = input.trim().toLowerCase().replace(/,/g, " ").replace(/\s+/g, " ");
  if (!text) return null;
  const offset = (days: number) => toIsoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));
  if (text === "today") return offset(0);
  if (text === "tomorrow") return offset(1);
  if (text === "yesterday") return offset(-1);
  let match = /^([+-])\s?(\d{1,3})$/.exec(text);
  if (match) return offset((match[1] === "-" ? -1 : 1) * Number(match[2]));

  match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(text);
  if (match) return build(Number(match[1]), Number(match[2]), Number(match[3]));

  match = /^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2,4}))?$/.exec(text);
  if (match) {
    const first = Number(match[1]);
    const second = Number(match[2]);
    const year = match[3] ? Number(match[3]) : now.getFullYear();
    // An impossible month means the other order was intended.
    const [day, month] = dayFirst ? (second > 12 ? [second, first] : [first, second]) : (first > 12 ? [first, second] : [second, first]);
    return build(year, month, day);
  }

  const monthIndex = (word: string) => MONTHS.findIndex((name) => word.startsWith(name));
  match = /^(\d{1,2})(?:st|nd|rd|th)? ([a-z]+)(?: (\d{2,4}))?$/.exec(text);
  if (match && monthIndex(match[2]) >= 0) return build(match[3] ? Number(match[3]) : now.getFullYear(), monthIndex(match[2]) + 1, Number(match[1]));
  match = /^([a-z]+) (\d{1,2})(?:st|nd|rd|th)?(?: (\d{2,4}))?$/.exec(text);
  if (match && monthIndex(match[1]) >= 0) return build(match[3] ? Number(match[3]) : now.getFullYear(), monthIndex(match[1]) + 1, Number(match[2]));
  return null;
}

/** Whether the user's locale writes the day before the month (en-IN, en-GB: yes; en-US: no). */
export function localeIsDayFirst(locale?: string): boolean {
  const parts = new Intl.DateTimeFormat(locale, { day: "numeric", month: "numeric" }).formatToParts(new Date(2026, 11, 7));
  return parts.findIndex((part) => part.type === "day") < parts.findIndex((part) => part.type === "month");
}

export function isoToLocalDate(iso: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
}

/** "7 Dec 2026" (or "7 Dec" when `short`). Invalid input is returned unchanged. */
export function formatDate(iso: string | null | undefined, options: { short?: boolean; weekday?: boolean } = {}): string {
  if (!iso) return "—";
  const date = isoToLocalDate(iso.slice(0, 10));
  if (!date) return iso;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: options.short ? undefined : "numeric", weekday: options.weekday ? "short" : undefined });
}

/** "13:45" from "13:45:00". */
export function formatTime(time: string | null | undefined): string {
  if (!time) return "—";
  return /^\d{1,2}:\d{2}/.test(time) ? time.slice(0, 5) : time;
}

/** "7 Dec 2026, 13:45" in the viewer's time zone. */
export function formatDateTime(timestamp: string | null | undefined): string {
  if (!timestamp) return "—";
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
}

/** "3h ago", "5d ago", then a date. Accepts ISO timestamps. */
export function relativeTime(timestamp: string | null | undefined, now = Date.now()): string {
  if (!timestamp) return "—";
  const time = Date.parse(timestamp);
  if (Number.isNaN(time)) return "—";
  const diff = now - time;
  const minute = 60000, hour = 3600000, day = 86400000;
  if (diff < minute) return "just now";
  if (diff < hour) return `${Math.floor(diff / minute)}m ago`;
  if (diff < day) return `${Math.floor(diff / hour)}h ago`;
  if (diff < day * 30) return `${Math.floor(diff / day)}d ago`;
  return formatDateTime(timestamp).split(",")[0];
}

export function timeZoneName(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}
