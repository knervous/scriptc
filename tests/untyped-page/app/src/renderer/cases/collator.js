// @ts-nocheck
// Intl.Collator and localeCompare with locales and options: the operating system's ICU, against Chrome's.
const id = (x) => x;
const words = id(["zebra", "Zebra", "apple", "Apple", "äpfel", "Äpfel", "apfel", "Apfel", "öl", "Ol", "oz", "über", "uber", "Uber", "ß", "ss", "SS", "st", "résumé", "resume", "Resume", "résume", "côte", "coté", "cote", "côté"]);
const files = id(["file10", "file2", "File2", "file02", "file1", "file", "file-1", "file_1", "file 1", "1", "10", "9", "a1b10", "a1b9", "", "x.10.2", "x.9.11"]);
const scripts = id(["日本", "中国", "あ", "ア", "한국", "Привет", "привет", "Ёлка", "ель", "ωμέγα", "Άλφα", "שלום", "مرحبا", "กา", "ไก่", "z", "Z", "é", "😀", "👍", "€", "$", "½", "ﬁ", "fi", "İ", "ı", "i", "I", "Ångström", "Zürich", "ñandú", "nz", "Łódź", "Lz", "ǆ", "​q", "q", "é"]);
function show(label, list, locales, options) {
  const collator = new Intl.Collator(locales, options);
  const sorted = list.slice().sort(collator.compare);
  const ties = sorted.filter((w, i) => i > 0 && collator.compare(sorted[i - 1], w) === 0).join(",");
  console.log(label, sorted.map((w) => JSON.stringify(w)).join(" "), "ties:", ties);
}
const kinds = [undefined, { numeric: true }, { numeric: true, sensitivity: "base" }, { sensitivity: "accent" }, { sensitivity: "case" }, { sensitivity: "variant" }, { caseFirst: "upper" }, { caseFirst: "lower" }, { ignorePunctuation: true }];
kinds.forEach((options, i) => { show("words " + i, words, undefined, options); show("files " + i, files, undefined, options); });
show("scripts", scripts);
for (const locale of ["de", "de-DE", "de-u-co-phonebk", "de-AT", "sv", "da", "es", "fr", "fr-CA", "lt", "cs", "tr", "ja", "zh", "ru", "en-u-kn", "en-u-kf-upper", ["xx", "de"], "th"]) {
  show("words " + locale, words, locale);
  show("scripts " + locale, scripts, locale);
}
show("search", words, "de", { usage: "search", sensitivity: "base" });
for (const [locales, options] of id([[], ["de"], ["de-DE", { numeric: true, sensitivity: "base" }], ["en-u-kn-true"], ["en-GB", { caseFirst: "upper", ignorePunctuation: true }], ["sv", { usage: "search" }], ["th"], [["de-CH", "en"]], ["de-u-co-phonebk-kn", { numeric: false }], ["en-u-kf-upper-kn-false"]])) {
  const o = new Intl.Collator(locales, options).resolvedOptions();
  console.log("resolved", o.locale, o.usage, o.sensitivity, o.ignorePunctuation, o.collation, o.numeric, o.caseFirst);
}
const wrong = (f) => { try { return String(f()); } catch (e) { return e.name + (e instanceof RangeError); } };
console.log("refused", wrong(() => new Intl.Collator("not a locale")), wrong(() => new Intl.Collator("en", { sensitivity: "most" })), wrong(() => new Intl.Collator("en", { usage: "find" })), wrong(() => new Intl.Collator("")));
const { compare } = new Intl.Collator();
console.log("bound", compare("a", "b"), compare("b", "a"), compare("a", "a"), compare(2, "10"), compare(undefined, "undefined"), typeof Intl.Collator, typeof compare);
console.log("toSorted", id(["b", "ä", "a"]).toSorted(compare).join(), wrong(() => id(["b", "a"]).sort({})));
console.log("called", Intl.Collator("de").compare("a", "ä"));
console.log("localeCompare", words.slice().sort((a, b) => a.localeCompare(b)).join(" "));
console.log("scripts", scripts.slice().sort((a, b) => a.localeCompare(b)).join(" "));
console.log("with options", files.slice().sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).join(" "), words.slice().sort((a, b) => a.localeCompare(b, "sv")).join(" "), id("a").localeCompare("Á", "de", { sensitivity: "base" }), wrong(() => id("a").localeCompare("b", "not a locale")));
const city = "Zürich";
console.log("typed", city.localeCompare("zurich", "de", { sensitivity: "base" }), city.localeCompare("Zurich", "de"), city.localeCompare("Zwick", undefined, undefined));
const many = []; for (let i = 0; i < 2000; i++) many.push("wört " + ((i * 7919) % 2000));
console.log("many", many.sort((a, b) => a.localeCompare(b, "de", { numeric: true })).every((w, i) => w === "wört " + i));
