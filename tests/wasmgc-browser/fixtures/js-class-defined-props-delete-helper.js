// Deleting properties a class's constructor defines: a configurable one goes (and a prototype member of the same name
// shows through), a non-configurable one refuses (a TypeError in strict code, false from Reflect.deleteProperty).
export class Shelf {
  constructor() {
    Object.defineProperties(this, {
      tag: { enumerable: true, configurable: true, value: "own tag" },
      code: { enumerable: true, value: "own code" },
    });
  }
}
Object.defineProperty(Shelf.prototype, "tag", { configurable: true, value: "prototype tag" });
function del(o, k) { try { return `${delete o[k]}`; } catch (e) { return e instanceof TypeError ? "TypeError" : "other"; } }
export function run() {
  const s = new Shelf(), t = new Shelf(), out = [];
  out.push(`before ${s.tag} ${s.code} ${Object.keys(s).join(",")}`);
  out.push(`delete tag ${del(s, "tag")} ${s.tag} ${Object.hasOwn(s, "tag")} ${Object.keys(s).join(",")}`);
  out.push(`delete code ${del(s, "code")} ${s.code} ${Object.hasOwn(s, "code")}`);
  out.push(`reflect ${Reflect.deleteProperty(t, "code")} ${Reflect.deleteProperty(t, "tag")} ${t.tag} ${t.code}`);
  out.push(`again ${del(s, "tag")} ${s.tag}`);
  return out.join("\n");
}
