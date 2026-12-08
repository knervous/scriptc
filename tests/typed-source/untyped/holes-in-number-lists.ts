// A number[] with missing elements: loops see undefined, as in JavaScript.
class K { list: number[] = [1]; names: string[] = ["a"]; }
const grown = (): number[] => { const l = [1]; l.length = 3; return l; };
const k = new K();
k.list.length = 3;
let t = 0, seen = "";
for (const n of k.list) t += n;
console.log(String(t), String(k.list[3] + 1));
t = 0;
for (const n of grown()) if (n > 0) t++;
for (const n of grown()) { const m = n + 1; seen += String(m) + " "; }
console.log(t, seen);
for (let n of new Array<number>(2)) { n -= 1; seen += String(n); }
k.list[5] = 4;
for (let i = 0; i < k.list.length; i++) { const n = k.list[i]; seen += n === undefined ? "-" : "+"; }
k.names.length = 2;
for (const n of k.names) seen += n;
console.log(seen);
let last = "";
for (let i = 0; i < 2; i++) { let n = k.names[i + 3]; n += "!"; last += n; let m = k.list[i + 9]; m++; m -= 1; last += String(m); }
console.log(last);
