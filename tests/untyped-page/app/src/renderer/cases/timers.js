// A timer's number clears it, through the global function or the window's, whichever of them made it.
const ran = [];
const made = [() => setTimeout(() => ran.push("global"), 10), () => window.setTimeout(() => ran.push("window"), 10)];
for (const make of made) { clearTimeout(make()); window.clearTimeout(make()); }
const kept = [made[0](), made[1]()];
console.log("timers", typeof kept[0], typeof kept[1], kept[0] !== kept[1]);
let turns = 0;
const every = window.setInterval(() => { turns++; clearInterval(every); }, 2);
const again = setInterval(() => { turns++; window.clearInterval(again); }, 2);
clearTimeout(undefined); window.clearTimeout(null); clearTimeout(99999); window.clearTimeout(99999);
setTimeout(() => console.log("timers", ran.sort().join(), turns), 60);
