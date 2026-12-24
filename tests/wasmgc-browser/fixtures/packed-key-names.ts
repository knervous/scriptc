// Property names that only the table of keys has as strings, kept there as one packed constant and split at the start: every
// one is found by a key made at run time, comes back from Object.keys, for-in and JSON in order and in full, and names that
// are not in the program are none of them. Beside them names that cannot be packed or look like something else: array
// indexes and near ones, the empty name, line feeds, letters past Latin-1, lone surrogates, U+DFFF first, NUL.
// @hits(native,native-any): ^\$atoms\.seed\.line$
const trees: any[] = [
  { ash0LeafOfTheOldestTree: 0, ash1: 1, ash2: 2, ash3: 3, ash4: 4, ash5LeafOfTheOldestTree: 5, ash6: 6, ash7: 7, ash8: 8, ash9: 9, ash10LeafOfTheOldestTree: 10, ash11: 11, ash12: 12, ash13: 13 },
  { birch0LeafOfTheOldestTree: 100, birch1: 101, birch2: 102, birch3: 103, birch4: 104, birch5LeafOfTheOldestTree: 105, birch6: 106, birch7: 107, birch8: 108, birch9: 109, birch10LeafOfTheOldestTree: 110, birch11: 111, birch12: 112, birch13: 113 },
  { cedar0LeafOfTheOldestTree: 200, cedar1: 201, cedar2: 202, cedar3: 203, cedar4: 204, cedar5LeafOfTheOldestTree: 205, cedar6: 206, cedar7: 207, cedar8: 208, cedar9: 209, cedar10LeafOfTheOldestTree: 210, cedar11: 211, cedar12: 212, cedar13: 213 },
  { dogwood0LeafOfTheOldestTree: 300, dogwood1: 301, dogwood2: 302, dogwood3: 303, dogwood4: 304, dogwood5LeafOfTheOldestTree: 305, dogwood6: 306, dogwood7: 307, dogwood8: 308, dogwood9: 309, dogwood10LeafOfTheOldestTree: 310, dogwood11: 311, dogwood12: 312, dogwood13: 313 },
  { elm0LeafOfTheOldestTree: 400, elm1: 401, elm2: 402, elm3: 403, elm4: 404, elm5LeafOfTheOldestTree: 405, elm6: 406, elm7: 407, elm8: 408, elm9: 409, elm10LeafOfTheOldestTree: 410, elm11: 411, elm12: 412, elm13: 413 },
  { fir0LeafOfTheOldestTree: 500, fir1: 501, fir2: 502, fir3: 503, fir4: 504, fir5LeafOfTheOldestTree: 505, fir6: 506, fir7: 507, fir8: 508, fir9: 509, fir10LeafOfTheOldestTree: 510, fir11: 511, fir12: 512, fir13: 513 },
  { ginkgo0LeafOfTheOldestTree: 600, ginkgo1: 601, ginkgo2: 602, ginkgo3: 603, ginkgo4: 604, ginkgo5LeafOfTheOldestTree: 605, ginkgo6: 606, ginkgo7: 607, ginkgo8: 608, ginkgo9: 609, ginkgo10LeafOfTheOldestTree: 610, ginkgo11: 611, ginkgo12: 612, ginkgo13: 613 },
  { hazel0LeafOfTheOldestTree: 700, hazel1: 701, hazel2: 702, hazel3: 703, hazel4: 704, hazel5LeafOfTheOldestTree: 705, hazel6: 706, hazel7: 707, hazel8: 708, hazel9: 709, hazel10LeafOfTheOldestTree: 710, hazel11: 711, hazel12: 712, hazel13: 713 },
];
const names = ["ash", "birch", "cedar", "dogwood", "elm", "fir", "ginkgo", "hazel"];
let sum = 0, missed = 0, strays = 0;
for (let g = 0; g < names.length; g++) for (let i = 0; i < 14; i++) {
  const key = names[g]! + i + (i % 5 === 0 ? "LeafOfThe" + "OldestTree" : "");
  if (key in trees[g]) sum += trees[g][key]; else missed++;
  if ((key + "s") in trees[g] || trees[g][key.slice(1)] !== undefined || trees[(g + 1) % 8][key] !== undefined) strays++;
}
console.log(sum, missed, strays);
console.log(Object.keys(trees[2]).join(" "));
let walked = ""; for (const k in trees[5]) walked += k.length + ":" + trees[5][k] + " ";
console.log(walked);
console.log(JSON.stringify(trees[7]));
const round: any = JSON.parse(JSON.stringify(trees[1])); console.log(round["birch" + 13], round["birch" + 10 + "LeafOfThe" + "OldestTree"], Object.keys(round).length);

const odd: any = { "0": "zero", "7": "seven", "00": "no index", "4294967294": "last index", "4294967295": "past it", "-1": "minus", "1.5": "half", "": "empty",
  "line\nfeed": "lf", "naïve": "latin", "日本": "wide", "\u{1F600}": "pair", "\ud800lone": "lone", "\udfff1": "mark", "nul\0in": "nul", "a b": "space" };
for (const k of ["0", "0" + "0", "42949" + "67294", "42949" + "67295", "-" + "1", "1" + ".5", "" + "", "line" + "\nfeed", "na" + "ïve", "日" + "本", "\u{1F600}" + "", "\ud800" + "lone", "\udfff" + "1", "nul" + "\0in", "nul", "a" + " b", "line", "feed"])
  console.log(JSON.stringify(k), odd[k] ?? "none");
console.log(Object.keys(odd).length, Object.keys(odd).slice(0, 4).join());
const list: any = [10, 20, 30]; console.log(list["1"], list["elm" + 3], Object.keys(list).join());
// The table grows past the names it starts with.
const grown: any = {}; for (let i = 0; i < 1500; i++) grown["fresh" + i] = i;
let total = 0; for (let i = 0; i < 1500; i++) total += grown["fresh" + i];
console.log(total, Object.keys(grown).length, trees[0]["ash" + 1], trees[6].ginkgo5LeafOfTheOldestTree);
