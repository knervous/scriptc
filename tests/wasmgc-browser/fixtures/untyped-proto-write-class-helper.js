class Shape { name() { return "shape"; } }
class Square extends Shape { name() { return "square"; } }
const give = (o, p) => { o.__proto__ = p; return o; };
export function run() {
  const s = give(give(new Square(), 5), Square.prototype);
  console.log(s.name(), s instanceof Shape, Object.keys(s).length);
  console.log(give({}, { from: "above" }).from);
  try { give(s, { name() { return "other"; } }); console.log("other", s.name(), s instanceof Shape); }
  catch (e) { console.log("other", e.name, e.message); }
}
