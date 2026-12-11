// A Date's setters change the Date itself (date-fns's time zone offset builds a UTC date, then sets its year), each
// answering the new time value; one past the valid range leaves NaN, and setTime clips its argument.
const d = new Date(Date.UTC(2024, 0, 31, 12, 30, 15, 250));
const steps = [
  d.setUTCFullYear(1999),
  d.setUTCMonth(1),
  d.setUTCDate(15),
  d.setUTCHours(23, 59),
  d.setUTCMinutes(5, 6, 7),
  d.setUTCSeconds(30),
  d.setUTCMilliseconds(999),
  d.setUTCFullYear(2000, 11, 31),
];
console.log("date-setters", steps.join(" "), d.toISOString());
const shifted = new Date(Date.UTC(2020, 5, 1));
shifted.setUTCFullYear(shifted.getUTCFullYear() + 1);
console.log("date-setters year", shifted.getUTCFullYear(), shifted.getTime());
const t = new Date(0);
console.log("date-setters time", t.setTime(8.64e15 + 1), t.setTime(1234.9), t.getTime(), new Date(5).setUTCDate(NaN));
