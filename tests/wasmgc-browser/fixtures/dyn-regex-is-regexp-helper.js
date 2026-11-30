// Untyped: String.prototype.includes/startsWith/endsWith refuse a regex (IsRegExp), and Symbol.match decides it:
// false makes a regex an ordinary argument, true makes any object a regex.
export function probe() {
  const out = [];
  const attempt = (what, f) => { try { out.push(what + " " + f()); } catch (e) { out.push(what + " " + (e instanceof TypeError ? "TypeError" : "other")); } };
  const re = /a/;
  attempt("includes regex", () => "a/a/".includes(re));
  const off = /a/;
  Object.defineProperty(off, Symbol.match, { value: false });
  attempt("includes match false", () => "x/a/".includes(off));
  attempt("startsWith match false", () => "/a/x".startsWith(off));
  const fake = { toString() { return "q"; } };
  Object.defineProperty(fake, Symbol.match, { value: true });
  attempt("endsWith object match true", () => "q".endsWith(fake));
  attempt("startsWith plain object", () => "[object Object]".startsWith({}));
  // An untyped receiver as well as an untyped search value.
  const search = (s, x) => s.includes(x);
  attempt("untyped includes regex", () => search("a/a/", re));
  attempt("untyped includes match false", () => search("x/a/", off));
  attempt("untyped includes object match true", () => search("q", fake));
  attempt("untyped includes string", () => search("abc", "b"));
  return out;
}
