const RePathPart = /(\w+)(\])?(\[|\.)?/g;
class Node { constructor(id) { this.id = id; this.seq = []; this.map = {}; } }
function add(container, u) { container.seq.push(u); container.map[u.id] = u; }
export function parse(activeInfo, container) {
  const path = activeInfo.kind, pathLength = path.length;
  RePathPart.lastIndex = 0;
  while (true) {
    const match = RePathPart.exec(path), matchEnd = RePathPart.lastIndex;
    let id = match[1];
    const idIsIndex = match[2] === "]", subscript = match[3];
    if (idIsIndex) id = id | 0;
    if (subscript === undefined || subscript === "[" && matchEnd + 2 === pathLength) { add(container, new Node(id)); break; }
    const map = container.map;
    let next = map[id];
    if (next === undefined) { next = new Node(id); add(container, next); }
    container = next;
  }
}
export function run(a, b, c) { const root = new Node("root"); parse(a, root); parse(b, root); parse(c, root); return JSON.stringify(root); }
const Group = /(a)(b)?(c)?/;
/** An unmatched group reads undefined, also where the checker types the match's elements as strings. */
export function groups(path) {
  const m = Group.exec(path);
  const b = m[2], c = m[3];
  return `${b === undefined} ${c === undefined} ${typeof b} ${b === "b"} ${String(c)}`;
}
