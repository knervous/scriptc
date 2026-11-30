// Reads of names a class's instances lack, at warm sites, then an instance gets the name as an own property and loses
// it again, and page code writes the class's prototype through its page facade (an assignment, a definition and a
// delete).
let made = 0;
export class Part { constructor() { Object.defineProperty(this, "uid", { value: ++made, enumerable: true }); } }
export class Piece extends Part {}
const show = (v) => (v === undefined ? "-" : String(v));
function ns(list, rounds) { let s = ""; for (let r = 0; r < rounds; r++) for (let i = 0; i < list.length; i++) { const v = list[i].n; if (r === rounds - 1) s += show(v) + " "; } return s.trim(); }
function hs(list, rounds) { let s = ""; for (let r = 0; r < rounds; r++) for (let i = 0; i < list.length; i++) { const v = list[i].h; if (r === rounds - 1) s += show(v) + " "; } return s.trim(); }
function marks(list, rounds) { let s = ""; for (let r = 0; r < rounds; r++) for (let i = 0; i < list.length; i++) { const v = list[i].mark; if (r === rounds - 1) s += show(v) + " "; } return s.trim(); }
export function run(page) {
  const a = new Part(), b = new Piece(), c = new Piece();
  const list = [a, b, c, { n: "plain", h: "plain", mark: "plain" }];
  const out = [];
  const all = (label, rounds) => out.push(`${label}: ${ns(list, rounds)} | ${hs(list, rounds)} | ${marks(list, rounds)}`);
  all("warm", 60);
  b.mark = "own";
  all("own added", 3);
  delete b.mark;
  all("own deleted", 3);
  c.mark = undefined;
  all("own undefined", 3);
  page.mutate(Piece.prototype);
  all("page assigns", 3);
  page.define(Part.prototype);
  all("page defines", 3);
  page.deleteKey(Piece.prototype, "n");
  all("page deletes", 3);
  return out.join("\n");
}
