// @known-defect(native-any): a value seen as another type is copied, so a write to an element of an array seen with a narrower element type is lost
// @known-defect-expect: stdout: 1 2
// @native-any-only: the production recipe's lane
const wide = [{ x: 1, y: 2 }];
const narrow: { x: number }[] = wide;
narrow[0]!.x = 4;
console.log(wide[0]!.x, wide[0]!.y);
export {};
