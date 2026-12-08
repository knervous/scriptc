const id = (x) => x; const t = (n, f) => { try { console.log(n, f()); } catch (e) { console.log(n, "threw " + e.message); } };
t("String", () => id(String)(7)); t("Number", () => id(Number)("8") + 1); t("Boolean", () => id(Boolean)("x")); t("typeof", () => typeof id(String)); t("map", () => [1, 2].map(id(String)).join());
t("parseInt", () => id(parseInt)("12px")); t("local", () => { const s = id(String); return s(3); }); t("pushed", () => { const a = []; a.push(String); return a[0](3); });
t("same", () => id(String) === String); t("filter", () => [0, 1, ""].filter(Boolean).length); t("Symbol", () => typeof id(Symbol)("a")); t("Object", () => typeof id(Object)({}));
t("Array", () => id(Array)(3).length); t("newArray", () => new (id(Array))(3).length);
t("Math", () => id(Math.max)(1, 4)); t("json", () => id(JSON.stringify)({ a: 1 })); t("isArray", () => id(Array.isArray)([]));
