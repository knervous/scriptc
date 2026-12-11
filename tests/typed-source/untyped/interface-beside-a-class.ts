// An interface and an abstract class of the same name, which only holds functions about it.
interface Edit { range: { start: number; end: number }; text: string; eol?: number }
abstract class Edit {
  static size(edit: Edit): number { return edit.range.end - edit.range.start; }
  static make(start: number, text: string): Edit { return { range: { start, end: start + text.length }, text }; }
}
const edits: Edit[] = [Edit.make(2, "abc"), { range: { start: 0, end: 1 }, text: "x", eol: 1 }];
const [{ range }] = edits as [Edit, Edit];
range.end++;
for (const { range, text, eol } of edits) console.log(range.start, range.end, text, typeof eol === "number" ? eol : "none");
console.log(edits.map(Edit.size).join(), edits[0]!.range === range);
