// @ts-nocheck
// return(v) on a generator whose body returns nothing: the result carries v, called directly, through an untyped
// value, and by a computed key; a finally block runs first, and a closed generator answers return(v) the same way.
function* count(n) { try { for (let i = 0; i < n; i++) yield i; } finally { log.push("closed"); } }
const log = [];
const direct = count(3); direct.next();
console.log(JSON.stringify(direct.return(9)), JSON.stringify(direct.next()), log.join());
const holder = JSON.parse("{}");
holder.gen = count(3);
const held = holder.gen; held.next();
console.log(JSON.stringify(held.return("text")), JSON.stringify(held.return(5)));
const k = "return", keyed = count(2); keyed.next();
console.log(JSON.stringify(keyed[k]({ label: 1 })), log.length);
