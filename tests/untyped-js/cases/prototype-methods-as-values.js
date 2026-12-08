const id = (x) => x; const t = (n, f) => { try { console.log(n, f()); } catch (e) { console.log(n, "threw " + e.message); } };
const un = (f) => (self, ...args) => Reflect.apply(f, self, args);
t("lower", () => un(String.prototype.toLowerCase)("AB")); t("str", () => un(String.prototype.toString)("AB")); t("match", () => un(String.prototype.match)("ab", /b/)[0]); t("replace", () => un(String.prototype.replace)("ab", /b/g, "c"));
t("index", () => un(String.prototype.indexOf)("ab", "b")); t("trim", () => un(String.prototype.trim)(" ab ")); t("num", () => un(Number.prototype.toString)(5)); t("bool", () => un(Boolean.prototype.toString)(true));
t("big", () => un(BigInt.prototype.toString)(5n)); t("sym", () => un(Symbol.prototype.toString)(Symbol("a"))); t("own", () => un(Object.prototype.hasOwnProperty)({ a: 1 }, "a")); t("tag", () => un(Object.prototype.toString)([]));
t("test", () => un(RegExp.prototype.test)(/a/, "a")); t("each", () => { let n = 0; un(Array.prototype.forEach)([1, 2], (x) => { n += x; }); return n; }); t("push", () => { const a = [1]; un(Array.prototype.push)(a, 2); return a.join(); });
t("pop", () => un(Array.prototype.pop)([1, 2])); t("last", () => un(Array.prototype.lastIndexOf)([1, 2, 1], 1)); t("splice", () => { const a = [1, 2, 3]; un(Array.prototype.splice)(a, 1, 1); return a.join(); });
t("call", () => String.prototype.trim.call(" x ")); t("slice", () => Array.prototype.slice.call([1, 2, 3], 1).join()); t("concat", () => Array.prototype.concat.apply([], [[1], [2]]).join());
