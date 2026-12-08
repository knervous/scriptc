// @known-defect(native-any): a value seen as another type is copied, so a push through number[] seen as (number | string)[] is lost
// @known-defect-expect: stdout: length 1
// @native-any-only: the production recipe's lane
const numbers: number[] = [1];
const mixed: (number | string)[] = numbers;
mixed.push(2);
console.log("length", numbers.length);
export {};
