// `new Date(...)` in browser JavaScript: no argument, milliseconds, a string, year/month/day parts and a copy; the
// result is the page's own Date.
export function run(out) {
  const zero = new Date(0);
  const iso = new Date("2020-01-02T03:04:05.006Z");
  const parts = new Date(2020, 0, 2, 3, 4, 5);
  const copy = new Date(iso);
  const now = new Date();
  out(`${zero.getTime()} ${iso.toISOString()} ${parts.getFullYear()}-${parts.getMonth()}-${parts.getDate()} ${parts.getHours()}:${parts.getMinutes()}`);
  out(`${copy.getTime() === iso.getTime()} ${copy !== iso} ${now instanceof Date} ${zero instanceof Date} ${Number.isNaN(new Date("nope").getTime())}`);
}
