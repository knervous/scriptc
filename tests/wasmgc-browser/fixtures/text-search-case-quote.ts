// Searching, case mapping and quoting of texts: long ones, short ones, and the positions and characters where they are easy to get wrong.
const lines: string[] = []; for (let i = 0; i < 120; i++) lines.push(`  let value_${i} = mix(color_${i % 7}.rgb, "q\\${i}", ${i}.5);\t`); const long = lines.join("\n");
const parts = ["", "a", "A", "z", "Z", "@", "[", "`", "{", "\u00df", "\u0130", "\u00e9", "\u03a3", "ab", "aB", "AB", "\u0391\u03a3", "\u0391\u03a3 b", "Stra\u00dfe", "\ud83d\ude00", "\ud83d", "\ude00x", "x\ud83dy", "\ufb01", "I\u0307"];
console.log(parts.map((p) => p.toUpperCase().length).join(), parts.map((p) => p.toLowerCase().length).join());
console.log(parts.map((p) => [...p.toLowerCase()].map((c) => c.codePointAt(0)!.toString(16)).join(".")).join(" "));
console.log(parts.map((p) => [...p.toUpperCase()].map((c) => c.codePointAt(0)!.toString(16)).join(".")).join(" "));
const name = "uShadoLightDirection"; console.log(name.charAt(0).toUpperCase() + name.slice(1), name.toUpperCase(), name.toLowerCase(), "already lower".toLowerCase(), long.toUpperCase().length, long.toLowerCase() === long);

const at = [0, 1, -1, 5, 1.9, -0, NaN, Infinity, -Infinity, long.length, long.length - 1, 2 ** 31, -(2 ** 31), 4e9];
const words = ["value_119", "value_120", "", "l", "\t", "\n", "\"q\\7\"", long, long + "x", "\u00e9"];
for (const w of words) console.log(at.map((p) => long.indexOf(w, p)).join(), "/", at.map((p) => long.lastIndexOf(w, p)).join(), "/", at.map((p) => (long.includes(w, p) ? 1 : 0)).join(""));
console.log(long.indexOf("value_9"), long.lastIndexOf("value_9"), long.includes("value_9"), "".indexOf(""), "".lastIndexOf(""), "".indexOf("a"), "aaa".lastIndexOf("a"), "aaa".lastIndexOf("aa", 1), "aXbXc".split("X").join("-"), long.split("\n").length, long.split("value_").length, "abc".split("").join("."), "a--b--".split("--").length, "a--b--".split("--", 1).join());
console.log(long.replace("value_7 ", "V ").indexOf("V "), long.replaceAll("color_", "c").length, "x.y.z".replaceAll(".", "/"));
const wide = long + "\u4e2d\u6587" + long; console.log(wide.indexOf("\u6587"), wide.lastIndexOf("value_3 "), wide.indexOf("\u6588"), wide.split("\u4e2d").map((p) => p.length).join());

const texts = ["", "plain", "\"", "\\", "/", "\b\f\n\r\t", "\u0000\u0001\u001f\u007f\u0080", "\u2028\u2029", "\ud83d\ude00", "\ud83d", "\ude00", "a\ud83d\ud83d\ude00b", "\ude00\ud83d", "caf\u00e9 \u4e2d", long.slice(0, 200)];
for (const t of texts) console.log(JSON.stringify(t), JSON.stringify(t).length, JSON.parse(JSON.stringify(t)) === t);
interface Part { name: string; stage: string; code: string; tags: string[]; by: Record<string, string> }
const part: Part = { name: "a\"b", stage: "frag\u0007", code: long, tags: ["x", "\\", ""], by: { "k\"": "v\n", "\ud800": "\udfff" } };
const text = JSON.stringify(part), back = JSON.parse(text) as Part; console.log(text.length, back.code === long, back.name, back.tags.join(), JSON.stringify(back) === text, JSON.stringify([part.name, null, 5, true]), JSON.stringify({ code: part.stage }, null, 2));

const u: any = { s: long, t: "Mixed \u00c9" }; console.log(u.s.indexOf("value_50"), u.s.lastIndexOf("value_5"), u.s.includes("nothing"), u.t.toLowerCase(), u.t.toUpperCase(), u.s.split("\n").length, JSON.stringify(u).length, JSON.stringify(u.t));
