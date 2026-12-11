// A Date held by a module variable (untyped from the start): its setters change that Date, whether it is read again
// through the variable, handed to a function or kept in an object, and getters see the new time.
const due = new Date(Date.UTC(2024, 0, 31, 12, 30, 15, 250));
const steps = [due.setUTCFullYear(1999), due.setUTCMonth(1), due.setUTCDate(15), due.setUTCHours(23, 59), due.setUTCMilliseconds(999)];
console.log(steps.join(" "), due.toISOString(), due.getUTCFullYear(), due.getTime());
const holder = { when: due };
function nextDay(date) { date.setUTCDate(date.getUTCDate() + 1); return date.getUTCDate(); }
console.log(nextDay(due), holder.when.toISOString(), holder.when === due);
let later = new Date(0);
later.setTime(86400000 * 2);
later.setUTCHours(5);
console.log(later.toISOString(), later.setTime(8.64e15 + 1), later.getTime(), String(later));
