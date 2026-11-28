/** Fechas "locales de gimnasio" como cadenas YYYY-MM-DD, sin depender de la zona del servidor. */
export function localParts(d: Date, tz: string) {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false, weekday: "short",
  });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday!);
  const hour = Number(p.hour) % 24;
  return { day: `${p.year}-${p.month}-${p.day}`, weekday: wd, minutes: hour * 60 + Number(p.minute) };
}
export const localDay = (d: Date, tz: string) => localParts(d, tz).day;
export function addDays(day: string, n: number): string {
  const [y, m, dd] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10);
}
export const diffDays = (a: string, b: string) =>
  Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
export const weekdayOf = (day: string) => new Date(day + "T00:00:00Z").getUTCDay();
/** Lunes de la semana de `day`. */
export const weekStart = (day: string) => addDays(day, -((weekdayOf(day) + 6) % 7));
export const hhmmToMin = (t: string) => { const [h, m] = t.split(":").map(Number); return (h ?? 0) * 60 + (m ?? 0); };
