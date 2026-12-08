// @ts-nocheck
// A method called on a value of several kinds, where only some of the kinds have it.
const rows = [[1, "None", [3, 4]], [0, "Hyper", [5]]];
for (const [flag, name, list] of rows) console.log(flag.toFixed(1), name.toLowerCase(), name.slice(1), list.join("+"));
const cell = rows[0][1];
console.log(cell.toUpperCase(), cell.length, cell.toString());
try { rows[0][0].toLowerCase(); } catch (e) { console.log(e.constructor.name, e.message); }
