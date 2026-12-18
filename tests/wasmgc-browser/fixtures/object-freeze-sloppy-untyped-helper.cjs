// Sloppy-mode CommonJS: writes, additions and deletes that a frozen object refuses are ignored (no TypeError), whether the
// object is a plain one or a function.
const tally = { hits: 1 };
tally.extra = "e";
Object.freeze(tally);

function attempt(label, write, read) {
  try {
    write();
    return label + " ignored " + read();
  } catch (error) {
    return label + " threw " + error.name;
  }
}

exports.report = function () {
  const lines = [];
  lines.push(attempt("change", () => { tally.hits = 2; }, () => tally.hits));
  lines.push(attempt("expando", () => { tally.extra = "changed"; }, () => tally.extra));
  lines.push(attempt("add", () => { tally.later = 1; }, () => String(tally.later)));
  lines.push(attempt("keyed", () => { tally["hits"] = 3; }, () => tally.hits));
  lines.push(attempt("delete", () => { delete tally.extra; }, () => tally.extra));
  const named = function named() {};
  named.tag = "t";
  Object.freeze(named);
  lines.push(attempt("function", () => { named.tag = "u"; }, () => named.tag));
  lines.push(JSON.stringify(tally) + " " + Object.isFrozen(tally));
  return lines;
};
