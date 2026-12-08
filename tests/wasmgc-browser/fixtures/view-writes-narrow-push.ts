// @known-defect(native-any): a value seen as another type is copied, so a push through an array seen with a narrower element type is lost
// @known-defect-expect: stdout: length 1
// @native-any-only: the production recipe's lane
const wide = [{ x: 1, y: 2 }];
const narrow: { x: number }[] = wide;
narrow.push({ x: 0 });
console.log("length", wide.length);
export {};
