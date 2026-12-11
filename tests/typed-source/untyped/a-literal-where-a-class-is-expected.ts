// `edits.push({ start, end })` into a list of a class whose only method is toString: every object has one.
export {};
class Edit {
  constructor(public readonly start: number, public readonly end: number, public readonly text?: string) { }
  toString(): string { return `${this.start}-${this.end}`; }
}
const edits: Edit[] = [new Edit(1, 2)];
function push(start: number, end: number): void { edits.push({ start, end }); }
push(3, 4);
edits.push({ end: 8, text: "t", start: 7 });
edits.push(new Edit(5, 6));
console.log(edits.map((edit) => `${edit.start} ${edit.end} ${edit.text}`).join(", "), edits.length, String(edits[3]));
