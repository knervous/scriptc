// Reads of a key no compiled object has, warmed along plain-object chains, a class instance's bag and an object made
// with no prototype, then the page's Object.prototype gains the key and loses it again.
const show = (v) => (v === undefined ? "-" : String(v));
function reads(list, rounds) { let s = ""; for (let r = 0; r < rounds; r++) for (let i = 0; i < list.length; i++) { const v = list[i].glint; if (r === rounds - 1) s += show(v) + " "; } return s.trim(); }
export class Lamp { constructor() { Object.defineProperty(this, "serial", { value: 1 }); } }
export function run(page) {
  const base = { hue: 1 }, mid = Object.create(base);
  const bare = Object.create(null);
  const list = [{ a: 1 }, Object.create(mid), Object.create(base), new Lamp(), bare];
  const out = [];
  out.push(`warm: ${reads(list, 40)}`);
  page.set("glint", "page glint");
  out.push(`page adds: ${reads(list, 40)} | new ${show({}.glint)}`);
  page.del("glint");
  out.push(`page removes: ${reads(list, 40)}`);
  return out.join("\n");
}
